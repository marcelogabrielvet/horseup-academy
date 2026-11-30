# HorseUp Academy — Plataforma de Aulas em Vídeo

Plataforma própria para a sua escola, com:

- **Área do aluno** no padrão das áreas de membros (estilo Greenn Club): curso em destaque com "Você parou em Módulo X · Aula Y" e botão **Continuar aula**, fileira "Continuar assistindo", fileiras de módulos por curso, página **Meus cursos**, busca de aulas e menu flutuante embaixo (Início · Cursos · Materiais · Conta).
- **Página da aula**: caminho (Início › Curso › Aula), botão Autoplay, Anterior / Marcar como concluída / Próxima aula, **comentários**, **material complementar da aula** (PDF, slides, planilhas… para baixar), lista de módulos com busca e porcentagem, e o vídeo volta do ponto onde o aluno parou.
- **Conta do aluno**: trocar nome e senha, ver as turmas e entrar em turma nova com código.
- **Área de membros**: arquivos exclusivos por turma (cada aluno só vê os materiais das turmas dele).
- **Painel admin**: logomarca, favicon, banner, cores, textos de boas-vindas, cursos/módulos/aulas com upload de vídeo, turmas com código de acesso, alunos e materiais.
- **Proteção dos vídeos**: arquivos privados, link temporário por aluno, botão de download desativado, clique direito bloqueado e marca d'água móvel com o e-mail do aluno.

Sem configurar nada, ela abre em **modo demonstração** (botões "Entrar como Admin / Aluno").

---

## Como funciona a hospedagem (importante)

| Parte | Onde fica | Custo |
|---|---|---|
| Código do site | **GitHub** (repositório) + **GitHub Pages** (site no ar) | Grátis |
| Login, banco de dados, arquivos e vídeos | **Supabase** | Grátis para começar |
| (Opcional, recomendado para muitos vídeos) | **Panda Video** ou **Bunny Stream** | Pago por uso |

**Por que os vídeos não ficam no GitHub?** O GitHub recusa arquivos acima de 100 MB, os repositórios do GitHub Pages ficam públicos (qualquer pessoa baixaria os vídeos) e os termos do GitHub não permitem usá-lo como servidor de vídeos. Por isso o GitHub guarda **o código**, e os vídeos ficam num armazenamento **privado**.

---

## Passo a passo para colocar no ar

### 1. Criar o banco no Supabase
1. Crie uma conta em https://supabase.com e clique em **New project**. Em **Region**, escolha **South America (São Paulo)** — é o que deixa a plataforma rápida para alunos no Brasil.
2. Abra **SQL Editor → New query**, cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Project Settings → API**, copie a **Project URL** e a chave **anon public**.
4. Em **Authentication → URL Configuration**, coloque em *Site URL* o endereço do seu site (passo 3).
5. (Opcional) Em **Authentication → Providers → Email**, desligue "Confirm email" se não quiser que o aluno confirme o e-mail.

### 2. Configurar
Abra `js/config.js` e preencha:
```js
SUPABASE_URL: "https://SEU-PROJETO.supabase.co",
SUPABASE_ANON_KEY: "sua-chave-anon-public",
```
A chave *anon* pode ficar pública: quem protege os dados são as regras de segurança criadas pelo `schema.sql`.

### 3. Publicar no GitHub
1. Crie um repositório no GitHub (ex.: `plataforma-aulas`) e envie todos os arquivos desta pasta (**Add file → Upload files**).
2. Vá em **Settings → Pages**, escolha *Branch: main* / *(root)* e salve.
3. Em 1–2 minutos o site estará em `https://SEU-USUARIO.github.io/plataforma-aulas/`.
4. (Opcional) Em **Settings → Pages → Custom domain** você usa um domínio próprio, ex.: `aulas.suaescola.com.br`.

### 4. Virar administrador(a)
1. Abra o site e clique em **Criar conta** com o seu e-mail.
2. No Supabase, SQL Editor, rode (com o seu e-mail):
   ```sql
   update public.profiles set role = 'admin' where email = 'seu@email.com';
   ```
3. Saia e entre de novo: aparecerá o **Painel admin**.

### 5. Usar
1. **Identidade visual**: logomarca, ícone da aba, banner, cores e textos.
2. **Cursos e aulas**: crie o curso → módulos → aulas (upload do vídeo ou link do Panda/Bunny/Vimeo). Em cada aula, no campo **Material complementar**, envie quantos arquivos quiser.
3. **Turmas**: crie a turma, marque os cursos liberados e clique em **Copiar convite** (texto pronto para WhatsApp).
4. **Materiais**: escolha a turma e envie PDFs, planilhas, etc.
5. O aluno acessa o link, cria a conta com o **código da turma** e já vê tudo o que foi liberado.

---

---

## Vídeos grátis no Cloudflare R2 (recomendado)

Grátis até **10 GB guardados** (é o espaço ocupado, não quanto você sobe por mês). Acima disso, cerca de US$ 0,015 por GB por mês. **Assistir é sempre grátis.** Para o aluno nada muda: ele entra na plataforma e assiste.

### 1. Criar o espaço no Cloudflare
1. Crie uma conta em https://dash.cloudflare.com e abra **R2 Object Storage** (pode pedir um cartão, mesmo no plano gratuito).
2. Clique em **Create bucket**, dê um nome (ex.: `aulas`), em **Location** escolha **Eastern North America (ENAM)** (a mais próxima do Brasil) e crie. **Não** ative acesso público.
3. Ainda no R2, anote o **Account ID** (aparece na página inicial do R2).
4. Vá em **Manage API Tokens → Create API Token**, permissão **Object Read & Write**, só para o bucket `aulas`. Anote o **Access Key ID** e o **Secret Access Key** (o segredo só aparece uma vez).
5. Abra o bucket → **Settings → CORS Policy → Edit** e cole (troque pelo endereço do seu site):
   ```json
   [
     {
       "AllowedOrigins": ["https://SEU-USUARIO.github.io"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

### 2. Publicar a função "r2" no Supabase
**Jeito mais fácil (pelo navegador):**
1. Supabase → **Edge Functions → Deploy a new function → Via Editor**.
2. Nome: `r2`. Apague o exemplo e cole todo o conteúdo de `supabase/functions/r2/index.ts`. Clique em **Deploy**.
3. Em **Edge Functions → Secrets**, cadastre `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e `R2_BUCKET`.

**Ou pelo terminal** (precisa do Node.js instalado), dentro da pasta da plataforma:
```bash
npx supabase login
npx supabase link --project-ref SEU-PROJECT-REF      # está na URL do painel do Supabase
npx supabase secrets set R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=aulas
npx supabase functions deploy r2
```
Os segredos também podem ser cadastrados no painel: **Edge Functions → Secrets**.

### 3. Ligar na plataforma
Em `js/config.js`, troque para:
```js
VIDEO_STORAGE: "r2",
```
Pronto: os próximos vídeos enviados pelo painel vão para o R2. Os vídeos antigos continuam funcionando onde estão.

**Como a proteção funciona:** o vídeo fica privado no R2. Quando o aluno abre a aula, a função confere no banco se ele tem acesso àquele curso e só então libera o vídeo por algumas horas. Quem copiar o endereço do vídeo para fora da plataforma vê ele parar de funcionar.

---

## Limite de tamanho dos vídeos

- **Supabase grátis**: 1 GB no total e **50 MB por arquivo** — serve para testar e para aulas curtas/compactadas.
- **Supabase Pro (US$ 25/mês)**: 100 GB incluídos; o limite por arquivo pode ser aumentado em *Storage → Settings* (ex.: 2 GB).
- **Muitas horas de vídeo?** Use o **Panda Video** (brasileiro, com proteção DRM e bloqueio por domínio) ou o **Bunny Stream**. Na aula, escolha "Link de player" e cole o link *embed*. Ative a **restrição de domínio** no serviço para o vídeo só tocar no seu site.

Dica: exporte as aulas em MP4 (H.264) 720p — uma hora fica em torno de 300–500 MB.

## Sobre "não conseguir baixar"

O que a plataforma já faz:
- vídeos em armazenamento **privado** (sem link público);
- cada exibição gera um **link temporário** (padrão 4 h, ajuste em `config.js`) que só é criado para alunos com acesso ao curso;
- sem botão de download, sem "salvar vídeo como" no clique direito, sem picture-in-picture;
- **marca d'água** com o e-mail do aluno mudando de lugar (identifica quem vazou uma gravação de tela).

Nenhuma plataforma web consegue impedir 100% (sempre é possível gravar a tela). Para o nível máximo de proteção (DRM, que bloqueia até muitos gravadores de tela), use **Panda Video** com DRM ativo — já é suportado pelo campo "Link de player".

## Estrutura dos arquivos
```
index.html            página única da plataforma
css/style.css         visual (as cores vêm do painel)
js/config.js          sua configuração do Supabase
js/api.js             comunicação com o Supabase (e o modo demonstração)
js/app.js             telas do aluno, área de membros e painel admin
assets/               logo e ícone da HorseUp (trocáveis pelo painel)
supabase/schema.sql   banco de dados + regras de segurança
supabase/functions/r2 função que libera os vídeos do Cloudflare R2
```

## Perguntas rápidas
- **Aluno esqueceu a senha?** Botão "Esqueci minha senha" no login.
- **Tirar alguém de uma turma?** Painel → Alunos → clique no × da turma.
- **Fechar novas entradas numa turma?** Edite a turma e troque o código.
- **Ter outra pessoa como admin?** Painel → Alunos → "Tornar admin".
