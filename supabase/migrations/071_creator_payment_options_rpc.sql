create or replace function public.get_creator_payment_options(p_creator_id text)
returns table(gateway text, mode text)
language sql
stable
security definer
set search_path = public
as $$
  select account.gateway, account.mode
  from public.creator_payment_accounts account
  where account.creator_id = p_creator_id
    and account.is_active
    and account.is_verified;
$$;

revoke execute on function public.get_creator_payment_options(text) from public, anon;
grant execute on function public.get_creator_payment_options(text) to authenticated;
