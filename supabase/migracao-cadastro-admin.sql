-- Cadastro feito pelo administrador + primeiro acesso (rodar uma vez)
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
$$;
grant execute on function public.mark_password_set() to authenticated;
