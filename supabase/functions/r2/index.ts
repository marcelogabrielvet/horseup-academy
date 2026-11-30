// Função "r2" do Supabase: libera os vídeos guardados no Cloudflare R2.
// - play:   confere se o aluno tem acesso à aula e devolve o endereço do vídeo (válido por algumas horas)
// - upload: só admin; devolve o endereço para enviar um vídeo novo
// - delete: só admin; apaga vídeos do R2
//
// Segredos (Supabase > Edge Functions > Secrets):
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
import { createClient } from 'npm:@supabase/supabase-js@2';

// ---------------------------------------------------------------- assinatura SigV4
const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
async function hmac(key: string | ArrayBuffer, msg: string) {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(msg));
}
// RFC 3986 (o que a AWS exige)
const uriEncode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const encodeKey = (key: string) => key.split('/').map(uriEncode).join('/');

/**
 * Gera URL pré-assinada.
 * opts: { method, host, path (já codificado, começando com /), accessKeyId, secretAccessKey,
 *         region='auto', service='s3', expires=3600, date=new Date() }
 */
async function presign(opts: any) {
  const { method, host, path, accessKeyId, secretAccessKey, region = 'auto', service = 's3', expires = 3600 } = opts;
  const date = opts.date || new Date();
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/${service}/aws4_request`;
  const q = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': 'host',
  };
  const query = Object.keys(q).sort().map(k => `${uriEncode(k)}=${uriEncode(q[k])}`).join('&');
  const canonical = [method, path, query, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256(canonical)].join('\n');
  let k = await hmac('AWS4' + secretAccessKey, day);
  k = await hmac(k, region); k = await hmac(k, service); k = await hmac(k, 'aws4_request');
  const signature = hex(await hmac(k, toSign));
  return `https://${host}${path}?${query}&X-Amz-Signature=${signature}`;
}

// ---------------------------------------------------------------- função
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Segredo ${k} não configurado na função r2.`);
  return v;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth) return json({ error: 'Faça login.' }, 401);

    // cliente com o login do próprio usuário: as regras de segurança do banco valem aqui também
    const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return json({ error: 'Sessão expirada. Entre novamente.' }, 401);

    const account = env('R2_ACCOUNT_ID'), bucket = env('R2_BUCKET');
    const host = `${account}.r2.cloudflarestorage.com`;
    const sign = (method: string, key: string, expires: number) => presign({
      method, host, path: `/${bucket}/${encodeKey(key)}`, expires,
      accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
    });
    const body = await req.json().catch(() => ({}));
    const isAdmin = async () => (await sb.rpc('is_admin')).data === true;

    if (body.action === 'play') {
      // só encontra a aula se o aluno tiver acesso ao curso (regras do banco)
      const { data: lesson } = await sb.from('lessons').select('video_path').eq('id', body.lesson_id).maybeSingle();
      if (!lesson || !String(lesson.video_path || '').startsWith('r2:')) return json({ error: 'Sem acesso a esta aula.' }, 403);
      const seconds = Math.min(Math.max(Number(body.seconds) || 14400, 60), 43200);
      return json({ url: await sign('GET', lesson.video_path.slice(3), seconds) });
    }

    if (body.action === 'upload') {
      if (!(await isAdmin())) return json({ error: 'Apenas administradores.' }, 403);
      const ext = String(body.ext || 'mp4').replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'mp4';
      const folder = String(body.course_id || 'geral').replace(/[^a-z0-9-]/gi, '');
      const key = `${folder}/${crypto.randomUUID()}.${ext}`;
      return json({ url: await sign('PUT', key, 6 * 3600), path: 'r2:' + key });
    }

    if (body.action === 'delete') {
      if (!(await isAdmin())) return json({ error: 'Apenas administradores.' }, 403);
      const keys = (Array.isArray(body.paths) ? body.paths : []).filter((p: string) => String(p).startsWith('r2:')).map((p: string) => p.slice(3));
      for (const key of keys) await fetch(await sign('DELETE', key, 300), { method: 'DELETE' });
      return json({ deleted: keys.length });
    }

    return json({ error: 'Ação inválida.' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
