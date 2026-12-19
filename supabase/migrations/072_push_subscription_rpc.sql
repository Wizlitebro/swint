create or replace function public.set_push_subscription(
  p_token text,
  p_enabled boolean,
  p_platform text default 'web',
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id text;
begin
  v_user_id := public.app_uid();
  if v_user_id is null or v_user_id = '' then
    raise exception 'Authentication required';
  end if;
  if p_token is null or btrim(p_token) = '' then
    raise exception 'Notification token is required';
  end if;

  insert into public.push_subscriptions (
    user_id, token, enabled, platform, user_agent, updated_at
  )
  values (
    v_user_id, btrim(p_token), p_enabled,
    coalesce(nullif(btrim(p_platform), ''), 'web'),
    p_user_agent, now()
  )
  on conflict (token) do update
  set
    user_id = v_user_id,
    enabled = p_enabled,
    platform = excluded.platform,
    user_agent = excluded.user_agent,
    updated_at = now();
end;
$$;

revoke execute on function public.set_push_subscription(text, boolean, text, text) from public, anon;
grant execute on function public.set_push_subscription(text, boolean, text, text) to authenticated;

create or replace function public.clear_push_subscriptions()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id text;
begin
  v_user_id := public.app_uid();
  if v_user_id is null or v_user_id = '' then
    raise exception 'Authentication required';
  end if;

  update public.push_subscriptions
  set enabled = false, updated_at = now()
  where user_id = v_user_id;
end;
$$;

revoke execute on function public.clear_push_subscriptions() from public, anon;
grant execute on function public.clear_push_subscriptions() to authenticated;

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
