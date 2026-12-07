-- =====================================================================
--  PLATAFORMA DE AULAS — estrutura do banco + regras de segurança
--  Cole TUDO no Supabase > SQL Editor > New query > Run.
--  Pode rodar de novo sem problemas (é idempotente na maior parte).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- PERFIS (1 por usuário) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text default '',
  role text not null default 'student' check (role in ('admin','student')),
  created_at timestamptz default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- IDENTIDADE VISUAL ----------
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  platform_name text default 'HorseUp Academy',
  logo_url text default 'assets/logo-horseup.png',
  logo_tagline text default 'Academy',
  favicon_url text default 'assets/favicon.png',
  banner_url text default '',
  primary_color text default '#071739',
  accent_color text default '#f5a858',
  bg_color text default '#ffffff',
  welcome_title text default 'Bem-vindo(a) à sua jornada!',
  welcome_text text default 'Assista às aulas no seu ritmo e acesse os materiais exclusivos da sua turma.',
  support_contact text default '',
  watermark boolean default true,
  updated_at timestamptz default now()
);
alter table public.settings add column if not exists logo_tagline text default 'Academy';
insert into public.settings (id) values (1) on conflict do nothing;

-- ---------- CONTEÚDO ----------
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  cover_url text default '',
  position int default 0,
  published boolean default true,
  created_at timestamptz default now()
);

create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  position int default 0,
  created_at timestamptz default now()
);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  title text not null,
  description text default '',
  video_type text default 'upload' check (video_type in ('upload','embed')),
  video_path text default '',
  embed_url text default '',
  duration_min int,
  position int default 0,
  created_at timestamptz default now()
);

-- ---------- TURMAS ----------
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text default '',
  access_code text not null unique,
  created_at timestamptz default now()
);

create table if not exists public.class_courses (
  class_id uuid references public.classes(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  primary key (class_id, course_id)
);

create table if not exists public.enrollments (
  class_id uuid references public.classes(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (class_id, user_id)
);

-- ---------- ÁREA DE MEMBROS (arquivos por turma) ----------
create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  title text not null,
  description text default '',
  file_path text not null,
  file_name text default '',
  size_bytes bigint,
  created_at timestamptz default now()
);

-- ---------- PROGRESSO ----------
create table if not exists public.lesson_progress (
  user_id uuid references public.profiles(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  completed_at timestamptz default now(),
  primary key (user_id, lesson_id)
);

-- ---------- MATERIAL COMPLEMENTAR POR AULA ----------
create table if not exists public.lesson_files (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  title text not null,
  file_path text not null,
  file_name text default '',
  size_bytes bigint,
  created_at timestamptz default now()
);

-- ---------- ONDE O ALUNO PAROU ----------
create table if not exists public.last_watched (
  user_id uuid references public.profiles(id) on delete cascade,
  course_id uuid references public.courses(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  updated_at timestamptz default now(),
  primary key (user_id, course_id)
);

-- ---------- COMENTÁRIOS NAS AULAS ----------
create table if not exists public.lesson_comments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text default '',
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz default now()
);

-- ---------- FUNÇÕES DE ACESSO ----------
create or replace function public.in_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.enrollments where class_id = p_class and user_id = auth.uid());
$$;

create or replace function public.has_course_access(p_course uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.enrollments e
    join public.class_courses cc on cc.class_id = e.class_id
    join public.courses c on c.id = cc.course_id
    where e.user_id = auth.uid() and cc.course_id = p_course and c.published
  );
$$;

create or replace function public.lesson_access(p_lesson uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_course_access((select m.course_id from public.lessons l join public.modules m on m.id = l.module_id where l.id = p_lesson));
$$;

-- nome do autor do comentário vem sempre do perfil (não dá para falsificar)
create or replace function public.set_comment_author() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(nullif(full_name, ''), split_part(email, '@', 1)) into new.author_name from public.profiles where id = new.user_id;
  return new;
end $$;
drop trigger if exists comment_author on public.lesson_comments;
create trigger comment_author before insert on public.lesson_comments for each row execute function public.set_comment_author();

-- aluno altera o próprio nome (sem poder mudar o próprio perfil para admin)
create or replace function public.update_my_name(p_name text) returns void
language sql security definer set search_path = public as $$
  update public.profiles set full_name = left(trim(p_name), 120) where id = auth.uid();
$$;
grant execute on function public.update_my_name(text) to authenticated;

create or replace function public.safe_uuid(t text) returns uuid
language plpgsql immutable as $$
begin return t::uuid; exception when others then return null; end $$;

-- Aluno entra numa turma usando o código
create or replace function public.join_class(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into c from public.classes where lower(access_code) = lower(trim(p_code));
  if not found then raise exception 'invalid_code'; end if;
  insert into public.enrollments (class_id, user_id) values (c.id, auth.uid()) on conflict do nothing;
  return c.name;
end $$;
grant execute on function public.join_class(text) to authenticated;

-- ---------- REGRAS DE SEGURANÇA (RLS) ----------
alter table public.profiles        enable row level security;
alter table public.settings        enable row level security;
alter table public.courses         enable row level security;
alter table public.modules         enable row level security;
alter table public.lessons         enable row level security;
alter table public.classes         enable row level security;
alter table public.class_courses   enable row level security;
alter table public.enrollments     enable row level security;
alter table public.materials       enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.last_watched    enable row level security;
alter table public.lesson_files    enable row level security;
alter table public.lesson_comments enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

create policy "perfil: ver o próprio ou admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "perfil: admin altera" on public.profiles for update using (public.is_admin());

create policy "marca: todos veem" on public.settings for select using (true);
create policy "marca: admin altera" on public.settings for update using (public.is_admin());

create policy "cursos: ver com acesso" on public.courses for select using (public.has_course_access(id));
create policy "cursos: admin" on public.courses for all using (public.is_admin()) with check (public.is_admin());

create policy "modulos: ver com acesso" on public.modules for select using (public.has_course_access(course_id));
create policy "modulos: admin" on public.modules for all using (public.is_admin()) with check (public.is_admin());

create policy "aulas: ver com acesso" on public.lessons for select using (
  public.has_course_access((select m.course_id from public.modules m where m.id = module_id)));
create policy "aulas: admin" on public.lessons for all using (public.is_admin()) with check (public.is_admin());

create policy "turmas: ver as minhas" on public.classes for select using (public.is_admin() or public.in_class(id));
create policy "turmas: admin" on public.classes for all using (public.is_admin()) with check (public.is_admin());

create policy "turma-curso: ver" on public.class_courses for select using (public.is_admin() or public.in_class(class_id));
create policy "turma-curso: admin" on public.class_courses for all using (public.is_admin()) with check (public.is_admin());

create policy "matriculas: ver as minhas" on public.enrollments for select using (user_id = auth.uid() or public.is_admin());
create policy "matriculas: admin" on public.enrollments for all using (public.is_admin()) with check (public.is_admin());

create policy "materiais: ver da minha turma" on public.materials for select using (public.is_admin() or public.in_class(class_id));
create policy "materiais: admin" on public.materials for all using (public.is_admin()) with check (public.is_admin());

create policy "progresso: o próprio" on public.lesson_progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "material da aula: ver com acesso" on public.lesson_files for select using (public.lesson_access(lesson_id));
create policy "material da aula: admin" on public.lesson_files for all using (public.is_admin()) with check (public.is_admin());

create policy "onde parou: o próprio" on public.last_watched for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "comentários: ver com acesso" on public.lesson_comments for select using (public.lesson_access(lesson_id));
create policy "comentários: escrever com acesso" on public.lesson_comments for insert with check (user_id = auth.uid() and public.lesson_access(lesson_id));
create policy "comentários: apagar o próprio ou admin" on public.lesson_comments for delete using (user_id = auth.uid() or public.is_admin());

-- ---------- CADASTRO PELO ADMINISTRADOR (código de primeiro acesso; sem políticas = só o servidor acessa) ----------
alter table public.profiles add column if not exists password_set boolean default false;
create table if not exists public.account_setup (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int default 0,
  created_at timestamptz default now()
);
alter table public.account_setup enable row level security;
create or replace function public.mark_password_set() returns void
language sql security definer set search_path = public as $$
  update public.profiles set password_set = true where id = auth.uid();
  delete from public.account_setup where user_id = auth.uid();
  update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) - 'access_code' - 'access_code_expires' where id = auth.uid();
$$;
grant execute on function public.mark_password_set() to authenticated;

-- ---------- ARMAZENAMENTO DE ARQUIVOS ----------
-- videos    -> PRIVADO  (pasta = id do curso)   só quem tem acesso ao curso gera link temporário
-- lesson-files -> PRIVADO (pasta = id do curso)  material complementar das aulas
-- materials -> PRIVADO  (pasta = id da turma)   só alunos da turma
-- branding  -> PÚBLICO  (logo, favicon, banner, capas)
insert into storage.buckets (id, name, public) values
  ('videos', 'videos', false), ('lesson-files', 'lesson-files', false), ('materials', 'materials', false), ('branding', 'branding', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "videos: ler com acesso" on storage.objects;
drop policy if exists "materials: ler da turma" on storage.objects;
drop policy if exists "lesson-files: ler com acesso" on storage.objects;
drop policy if exists "branding: ler" on storage.objects;
drop policy if exists "admin: enviar" on storage.objects;
drop policy if exists "admin: alterar" on storage.objects;
drop policy if exists "admin: apagar" on storage.objects;

create policy "videos: ler com acesso" on storage.objects for select using (
  bucket_id = 'videos' and public.has_course_access(public.safe_uuid((storage.foldername(name))[1])));
create policy "lesson-files: ler com acesso" on storage.objects for select using (
  bucket_id = 'lesson-files' and public.has_course_access(public.safe_uuid((storage.foldername(name))[1])));
create policy "materials: ler da turma" on storage.objects for select using (
  bucket_id = 'materials' and (public.is_admin() or public.in_class(public.safe_uuid((storage.foldername(name))[1]))));
create policy "branding: ler" on storage.objects for select using (bucket_id = 'branding');
create policy "admin: enviar"  on storage.objects for insert with check (bucket_id in ('videos','lesson-files','materials','branding') and public.is_admin());
create policy "admin: alterar" on storage.objects for update using (bucket_id in ('videos','lesson-files','materials','branding') and public.is_admin());
create policy "admin: apagar"  on storage.objects for delete using (bucket_id in ('videos','lesson-files','materials','branding') and public.is_admin());

-- =====================================================================
--  O primeiro administrador é criado pela função admin-users (ação bootstrap).
--  Alternativa manual, depois que a conta existir:
--  (troque pelo seu e-mail e rode só esta linha)
--
--  update public.profiles set role = 'admin' where email = 'seu@email.com';
-- =====================================================================

-- Dúvidas privadas: o aluno escreve na aula, só a administração vê e responde (rodar uma vez)
create table if not exists public.lesson_questions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid references public.lessons(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text default '',
  author_email text default '',
  lesson_title text default '',
  course_id uuid,
  course_title text default '',
  body text not null check (char_length(body) between 1 and 4000),
  answer text check (answer is null or char_length(answer) <= 4000),
  answered_at timestamptz,
  admin_read boolean not null default false,
  student_read boolean not null default true,
  created_at timestamptz default now()
);
create index if not exists lesson_questions_user on public.lesson_questions(user_id);
create index if not exists lesson_questions_new on public.lesson_questions(admin_read) where not admin_read;

-- preenche autor e aula pelo banco (não dá para falsificar) e controla quem vê o quê como "novo"
create or replace function public.lesson_question_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select coalesce(nullif(full_name, ''), split_part(email, '@', 1)), email into new.author_name, new.author_email from public.profiles where id = new.user_id;
    select l.title, c.id, c.title into new.lesson_title, new.course_id, new.course_title
      from public.lessons l join public.modules m on m.id = l.module_id join public.courses c on c.id = m.course_id where l.id = new.lesson_id;
    new.answer := null; new.answered_at := null; new.admin_read := false; new.student_read := true; new.created_at := now();
  elsif new.answer is distinct from old.answer then
    new.answered_at := case when coalesce(trim(new.answer), '') = '' then null else now() end;
    if new.answered_at is not null then new.student_read := false; new.admin_read := true; end if;
  end if;
  return new;
end $$;
drop trigger if exists lesson_question_guard on public.lesson_questions;
create trigger lesson_question_guard before insert or update on public.lesson_questions for each row execute function public.lesson_question_guard();

alter table public.lesson_questions enable row level security;
drop policy if exists "dúvidas: ver as minhas ou admin" on public.lesson_questions;
drop policy if exists "dúvidas: aluno envia" on public.lesson_questions;
drop policy if exists "dúvidas: admin altera" on public.lesson_questions;
drop policy if exists "dúvidas: admin apaga" on public.lesson_questions;
create policy "dúvidas: ver as minhas ou admin" on public.lesson_questions for select using (user_id = auth.uid() or public.is_admin());
create policy "dúvidas: aluno envia" on public.lesson_questions for insert with check (user_id = auth.uid() and public.lesson_access(lesson_id));
create policy "dúvidas: admin altera" on public.lesson_questions for update using (public.is_admin()) with check (public.is_admin());
create policy "dúvidas: admin apaga" on public.lesson_questions for delete using (public.is_admin());

-- aluno marca as respostas dele como vistas
create or replace function public.mark_my_answers_seen() returns void
language sql security definer set search_path = public as $$
  update public.lesson_questions set student_read = true where user_id = auth.uid() and not student_read;
$$;
grant execute on function public.mark_my_answers_seen() to authenticated;
