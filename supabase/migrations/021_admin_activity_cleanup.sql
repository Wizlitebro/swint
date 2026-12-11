create or replace function public.admin_wipe_activity_since(p_since timestamptz, p_admin_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_count integer;
  support_request_count integer;
  invitation_count integer;
  receipt_share_count integer;
  course_rep_count integer;
  enrollment_count integer;
  item_count integer;
  course_count integer;
  retained_item_count integer;
  deleted_item_ids jsonb;
begin
  if p_admin_id is null or not exists (
    select 1 from public.profiles
    where id = p_admin_id and role = 'super_admin'
  ) then
    raise exception 'Only a Super Admin can clear activity.';
  end if;
  if p_since is null or p_since > now() then
    raise exception 'Choose a valid start time that is not in the future.';
  end if;

  perform 1
  from public.payments
  where created_at >= p_since
    and (
      status in ('initiated', 'pending')
      or flag is not null
      or (status = 'success' and settlement = 'held' and held_settled_at is null)
    )
  for update;
  if found then
    raise exception 'Resolve pending or flagged payments and unpaid held payouts in the selected range before clearing activity.';
  end if;

  delete from public.payments where created_at >= p_since;
  get diagnostics payment_count = row_count;

  delete from public.receipt_shares where created_at >= p_since;
  get diagnostics receipt_share_count = row_count;

  delete from public.support_requests where created_at >= p_since;
  get diagnostics support_request_count = row_count;

  delete from public.course_rep_invitations where created_at >= p_since or accepted_at >= p_since;
  get diagnostics invitation_count = row_count;

  delete from public.course_reps where created_at >= p_since;
  get diagnostics course_rep_count = row_count;

  delete from public.enrollments where created_at >= p_since;
  get diagnostics enrollment_count = row_count;

  with removed_items as (
    delete from public.items i
    where i.created_at >= p_since
      and not exists (select 1 from public.payments p where p.item_id = i.id)
    returning i.id
  )
  select count(*)::integer, coalesce(jsonb_agg(id), '[]'::jsonb)
  into item_count, deleted_item_ids
  from removed_items;

  delete from public.courses c
  where c.created_at >= p_since
    and not exists (select 1 from public.items i where i.course_id = c.id);
  get diagnostics course_count = row_count;

  select count(*)::integer into retained_item_count
  from public.items i
  where i.created_at >= p_since
    and exists (select 1 from public.payments p where p.item_id = i.id);

  return jsonb_build_object(
    'payments_deleted', payment_count,
    'receipt_shares_deleted', receipt_share_count,
    'support_requests_deleted', support_request_count,
    'invitations_deleted', invitation_count,
    'course_reps_deleted', course_rep_count,
    'enrollments_deleted', enrollment_count,
    'items_deleted', item_count,
    'courses_deleted', course_count,
    'items_retained_for_payment_history', retained_item_count,
    'item_ids', deleted_item_ids
  );
end;
$$;

revoke all on function public.admin_wipe_activity_since(timestamptz, text) from public, anon, authenticated;
grant execute on function public.admin_wipe_activity_since(timestamptz, text) to service_role;
