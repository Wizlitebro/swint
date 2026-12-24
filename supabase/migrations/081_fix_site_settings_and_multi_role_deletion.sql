alter table public.site_settings drop constraint if exists site_settings_value_check;

update public.site_settings
set value = jsonb_set(
  value,
  '{theme}',
  to_jsonb(case when value->>'theme' = 'sky-blue' then 'sky-blue' else 'warm-gradient' end),
  true
)
where key = 'public';

alter table public.site_settings
  add constraint site_settings_value_check
  check (value->>'theme' in ('warm-gradient', 'sky-blue'));

update storage.buckets
set file_size_limit = 20971520
where id = 'site-assets';

create or replace function public.admin_assert_deletable_account(p_profile_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  account_role text;
  account_primary_role text;
  account_roles text[];
begin
  select role, primary_role, available_roles
  into account_role, account_primary_role, account_roles
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'Account not found or cannot be managed.';
  end if;

  account_roles := array_remove(array[account_role, account_primary_role]::text[], null)
    || coalesce(account_roles, '{}'::text[]);

  if 'super_admin' = any(account_roles) then
    raise exception 'Super Admin accounts cannot be permanently deleted here.';
  end if;

  if not (account_roles && array[
    'student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff'
  ]::text[]) then
    raise exception 'Account not found or cannot be managed.';
  end if;
end;
$$;

create or replace function public.admin_prepare_permanent_account_deletion(p_profile_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.admin_assert_deletable_account(p_profile_id);

  if exists (
    select 1 from public.payments p
    where (
      p.payer_id = p_profile_id
      or p.payee_id = p_profile_id
      or p.item_id in (
        select i.id from public.items i
        where i.created_by = p_profile_id or i.payee_id = p_profile_id
      )
      or p.course_id in (
        select c.id from public.courses c where c.lecturer_id = p_profile_id
      )
    )
    and (
      p.status in ('initiated', 'pending')
      or p.flag is not null
      or (p.payee_id = p_profile_id and p.status = 'success'
        and p.settlement = 'held' and p.held_settled_at is null)
    )
  ) then
    raise exception 'Resolve pending or flagged payments and unpaid OPay payouts before permanently deleting this account.';
  end if;

  update public.profiles
  set disabled_at = coalesce(disabled_at, now())
  where id = p_profile_id;
end;
$$;

create or replace function public.admin_permanently_delete_account(p_profile_id text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.admin_prepare_permanent_account_deletion(p_profile_id);

  delete from public.payments p
  where p.payer_id = p_profile_id
    or p.payee_id = p_profile_id
    or p.item_id in (
      select i.id from public.items i
      where i.created_by = p_profile_id or i.payee_id = p_profile_id
    )
    or p.course_id in (
      select c.id from public.courses c where c.lecturer_id = p_profile_id
    );

  delete from public.course_rep_invitations i
  where i.student_id = p_profile_id
    or i.invited_by = p_profile_id
    or i.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.course_reps r
  where r.student_id = p_profile_id
    or r.assigned_by = p_profile_id
    or r.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.enrollments e
  where e.student_id = p_profile_id
    or e.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.general_course_rep_invitations i
  where i.invited_by = p_profile_id or i.accepted_by = p_profile_id;
  delete from public.student_cohort_transfers t
  where t.rep_id = p_profile_id or t.student_id = p_profile_id;
  update public.items set rep_reviewed_by = null where rep_reviewed_by = p_profile_id;
  delete from public.items i
  where i.created_by = p_profile_id
    or i.payee_id = p_profile_id
    or i.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.courses c where c.lecturer_id = p_profile_id;
  delete from public.payout_accounts a where a.profile_id = p_profile_id;
  delete from public.profiles p where p.id = p_profile_id;
end;
$$;

revoke all on function public.admin_assert_deletable_account(text) from public, anon, authenticated;
grant execute on function public.admin_assert_deletable_account(text) to service_role;
revoke all on function public.admin_prepare_permanent_account_deletion(text) from public, anon, authenticated;
grant execute on function public.admin_prepare_permanent_account_deletion(text) to service_role;
revoke all on function public.admin_permanently_delete_account(text) from public, anon, authenticated;
grant execute on function public.admin_permanently_delete_account(text) to service_role;
