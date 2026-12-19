create or replace function public.admin_prepare_permanent_account_deletion(p_profile_id text)
returns void language plpgsql security definer set search_path = public as $$
declare target_role text;
begin
  select role into target_role
  from public.profiles
  where id = p_profile_id
  for update;
  if not found or target_role not in (
    'student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff'
  ) then
    raise exception 'Account not found or cannot be managed.';
  end if;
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
end $$;

create or replace function public.admin_permanently_delete_account(p_profile_id text)
returns void language plpgsql security definer set search_path = public as $$
declare target_role text;
begin
  perform public.admin_prepare_permanent_account_deletion(p_profile_id);
  select role into target_role
  from public.profiles
  where id = p_profile_id
  for update;
  if not found or target_role not in (
    'student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff'
  ) then
    raise exception 'Account not found or cannot be managed.';
  end if;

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
end $$;

revoke all on function public.admin_prepare_permanent_account_deletion(text) from public, anon, authenticated;
grant execute on function public.admin_prepare_permanent_account_deletion(text) to service_role;
revoke all on function public.admin_permanently_delete_account(text) from public, anon, authenticated;
grant execute on function public.admin_permanently_delete_account(text) to service_role;
