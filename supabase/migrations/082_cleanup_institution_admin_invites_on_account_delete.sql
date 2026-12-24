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
  delete from public.institution_admin_invitations i
  where i.invited_by = p_profile_id or i.accepted_by = p_profile_id;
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

revoke all on function public.admin_permanently_delete_account(text) from public, anon, authenticated;
grant execute on function public.admin_permanently_delete_account(text) to service_role;
