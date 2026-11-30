// ============================================================
//  CONFIGURAÇÃO DA PLATAFORMA
//  Preencha com os dados do seu projeto Supabase
//  (Supabase > Project Settings > API).
//  Enquanto estiver vazio, a plataforma roda em MODO DEMONSTRAÇÃO
//  (dados de exemplo, nada é salvo).
// ============================================================
window.APP_CONFIG = {
  SUPABASE_URL: "https://nfkospcojjphromxytpm.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_lwtZ048mBKizDKTNlaw0nQ_QaYtA59a", // chave pública (publishable): a segurança está nas regras do banco

  // Onde guardar os vídeos enviados pelo painel:
  //   "supabase" -> Supabase Storage (simples, mas caro quando os alunos assistem muito)
  //   "r2"       -> Cloudflare R2 (grátis até 10 GB guardados, entrega sempre grátis)
  //                 Precisa da função "r2" publicada no Supabase (veja o README).
  VIDEO_STORAGE: "supabase",

  // Validade (em segundos) do link temporário de cada vídeo.
  VIDEO_LINK_SECONDS: 4 * 60 * 60,
};
