create or replace function public.get_push_subscription_status()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.push_subscriptions
    where user_id = public.app_uid()
      and enabled = true
  );
$$;

revoke execute on function public.get_push_subscription_status() from public, anon;
grant execute on function public.get_push_subscription_status() to authenticated;
