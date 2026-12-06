// Função "admin-users" do Supabase: cadastro de usuários feito pelo administrador.
//
// Ações:
//   first_access  (público)  e-mail + código de primeiro acesso + nova senha -> define a senha
//   create        (admin)    cria usuário (aluno ou admin), matricula nas turmas e envia o convite por e-mail
//                            (link "Criar minha senha"). Se o e-mail não puder ser enviado (sem SMTP próprio),
//                            devolve um código de primeiro acesso para o admin mandar por WhatsApp.
//   new_code      (admin)    gera um novo código de acesso (serve também para "esqueci minha senha")
//   delete        (admin)    exclui o usuário
//   bootstrap     (único)    cria o PRIMEIRO administrador; só funciona enquanto não houver nenhum admin
//
// Publicar com "Verify JWT" DESLIGADO: a própria função confere quem está chamando.
// Usa as variáveis automáticas do Supabase: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BOOTSTRAP_ADMIN_EMAIL = 'horseup.vet@gmail.com';
const CODE_DAYS = 14;
const SITE_URL = 'https://horseupacademy.pages.dev/';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const enc = new TextEncoder();
const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => {
  const r = crypto.getRandomValues(new Uint8Array(8));
  return [...r].map(b => ALPHA[b % ALPHA.length]).join('');
};
const cleanEmail = (e: unknown) => String(e || '').trim().toLowerCase();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({}));

    async function issueCode(userId: string) {
      const code = newCode();
      const expires = new Date(Date.now() + CODE_DAYS * 864e5).toISOString();
      const { error } = await admin.from('account_setup').upsert({ user_id: userId, code_hash: await sha256(userId + ':' + code), expires_at: expires, attempts: 0 });
      if (error) throw new Error(error.message);
      return { code, expires_at: expires };
    }

    async function createUser(email: string, full_name: string, role: string, classIds: string[], sendEmail = true) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('E-mail inválido.');
      const dup = (m: string) => /already|registered|exists/i.test(m);
      let id = '', emailed = false, emailError = '';
      if (sendEmail) {
        // convite por e-mail: a pessoa clica no link e cria a senha
        const inv = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name }, redirectTo: SITE_URL });
        if (inv.error) { if (dup(inv.error.message)) throw new Error('Já existe um usuário com esse e-mail.'); emailError = inv.error.message; }
        else { id = inv.data.user!.id; emailed = true; }
      }
      if (!id) {
        const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name } });
        if (error) throw new Error(dup(error.message) ? 'Já existe um usuário com esse e-mail.' : error.message);
        id = data.user!.id;
      }
      const { error: pe } = await admin.from('profiles').upsert({ id, email, full_name, role: role === 'admin' ? 'admin' : 'student', password_set: false });
      if (pe) throw new Error(pe.message);
      if (classIds.length) {
        const { error: ee } = await admin.from('enrollments').upsert(classIds.map(class_id => ({ class_id, user_id: id })), { onConflict: 'class_id,user_id', ignoreDuplicates: true });
        if (ee) throw new Error(ee.message);
      }
      // o código é sempre gerado: serve de reserva se o e-mail não chegar
      return { id, email, emailed, email_error: emailError, ...(await issueCode(id)) };
    }

    // ---------- público: primeiro acesso ----------
    if (body.action === 'first_access') {
      const email = cleanEmail(body.email), code = String(body.code || '').trim().toUpperCase(), password = String(body.password || '');
      if (password.length < 8) return json({ error: 'A senha precisa ter pelo menos 8 caracteres.' }, 400);
      const fail = () => json({ error: 'E-mail ou código de acesso incorreto, ou código vencido. Peça um novo código à HorseUp.' }, 400);
      const { data: p } = await admin.from('profiles').select('id').ilike('email', email).maybeSingle();
      if (!p) return fail();
      const { data: s } = await admin.from('account_setup').select('*').eq('user_id', p.id).maybeSingle();
      if (!s || new Date(s.expires_at) < new Date()) return fail();
      if (s.attempts >= 5) return json({ error: 'Muitas tentativas com esse código. Peça um novo código à HorseUp.' }, 429);
      if ((await sha256(p.id + ':' + code)) !== s.code_hash) {
        await admin.from('account_setup').update({ attempts: s.attempts + 1 }).eq('user_id', p.id);
        return fail();
      }
      const { error } = await admin.auth.admin.updateUserById(p.id, { password, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      await admin.from('account_setup').delete().eq('user_id', p.id);
      await admin.from('profiles').update({ password_set: true }).eq('id', p.id);
      return json({ ok: true });
    }

    // ---------- único: primeiro administrador ----------
    if (body.action === 'bootstrap') {
      const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin');
      if ((count ?? 0) > 0) return json({ error: 'Já existe administrador. Use o painel.' }, 403);
      const r = await createUser(BOOTSTRAP_ADMIN_EMAIL, String(body.full_name || 'HorseUp'), 'admin', [], false);
      return json(r);
    }

    // ---------- daqui para baixo: só administradores ----------
    const auth = req.headers.get('Authorization') || '';
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user) return json({ error: 'Sessão expirada. Entre novamente.' }, 401);
    const { data: me } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (me?.role !== 'admin') return json({ error: 'Apenas administradores.' }, 403);

    if (body.action === 'create') {
      const classIds = Array.isArray(body.class_ids) ? body.class_ids.map(String) : [];
      return json(await createUser(cleanEmail(body.email), String(body.full_name || '').trim(), String(body.role), classIds, body.send_email !== false));
    }
    if (body.action === 'new_code') {
      const id = String(body.user_id || '');
      const { data: p } = await admin.from('profiles').select('id, email, password_set').eq('id', id).maybeSingle();
      if (!p) return json({ error: 'Usuário não encontrado.' }, 404);
      // tenta reenviar por e-mail (convite ou "redefinir senha"); o código fica de reserva
      let emailed = false, emailError = '';
      const pub = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
      const r = p.password_set
        ? await pub.auth.resetPasswordForEmail(p.email, { redirectTo: SITE_URL })
        : await admin.auth.admin.inviteUserByEmail(p.email, { redirectTo: SITE_URL });
      if (r.error) emailError = r.error.message; else emailed = true;
      return json({ id, email: p.email, emailed, email_error: emailError, ...(await issueCode(id)) });
    }
    if (body.action === 'delete') {
      const id = String(body.user_id || '');
      if (id === user.id) return json({ error: 'Você não pode excluir a própria conta.' }, 400);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    return json({ error: 'Ação inválida.' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
