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
