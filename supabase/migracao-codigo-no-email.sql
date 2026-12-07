-- O código de primeiro acesso agora vai dentro do e-mail (guardado nos dados da conta).
-- Quando a pessoa cria a senha pelo link, o código deixa de valer e sai dos dados da conta.
create or replace function public.mark_password_set() returns void
language sql security definer set search_path = public as $$
  update public.profiles set password_set = true where id = auth.uid();
  delete from public.account_setup where user_id = auth.uid();
  update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) - 'access_code' - 'access_code_expires' where id = auth.uid();
$$;
grant execute on function public.mark_password_set() to authenticated;
