drop policy if exists support_requests_update_admin on public.support_requests;
create policy support_requests_update_admin on public.support_requests
  for update to authenticated
  using (app_role() = 'super_admin')
  with check (app_role() = 'super_admin');

drop policy if exists support_requests_delete_admin on public.support_requests;
create policy support_requests_delete_admin on public.support_requests
  for delete to authenticated
  using (app_role() = 'super_admin');

create or replace function public.super_admin_update_support_ticket(
  p_ticket_id uuid,
  p_status text,
  p_admin_response text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Only Super Admin can update support tickets.';
  end if;
  if p_status not in ('open', 'approved', 'resolved') then
    raise exception 'Invalid support ticket status.';
  end if;
  update public.support_requests
  set status = p_status,
      admin_response = nullif(btrim(coalesce(p_admin_response, '')), ''),
      resolved_at = case when p_status = 'open' then null else now() end
  where id = p_ticket_id
    and recipient_id is null;
  if not found then
    raise exception 'Support ticket not found.';
  end if;
end;
$$;

create or replace function public.super_admin_delete_support_ticket(p_ticket_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Only Super Admin can delete support tickets.';
  end if;
  delete from public.support_requests
  where id = p_ticket_id
    and recipient_id is null;
  if not found then
    raise exception 'Support ticket not found.';
  end if;
end;
$$;

revoke all on function public.super_admin_update_support_ticket(uuid, text, text) from public, anon;
revoke all on function public.super_admin_delete_support_ticket(uuid) from public, anon;
grant execute on function public.super_admin_update_support_ticket(uuid, text, text) to authenticated;
grant execute on function public.super_admin_delete_support_ticket(uuid) to authenticated;
