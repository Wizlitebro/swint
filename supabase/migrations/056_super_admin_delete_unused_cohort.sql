create or replace function public.super_admin_delete_unused_cohort(p_cohort_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if app_role() is distinct from 'super_admin' then
    raise exception using errcode = '42501', message = 'Only a Super Admin can delete cohorts.';
  end if;

  perform 1
  from public.academic_cohorts
  where id = p_cohort_id
  for update;
  if not found then
    raise exception 'Cohort not found.';
  end if;

  if exists (select 1 from public.profiles where cohort_id = p_cohort_id)
     or exists (select 1 from public.courses where cohort_id = p_cohort_id)
     or exists (select 1 from public.items where cohort_id = p_cohort_id)
     or exists (select 1 from public.general_course_rep_assignments where cohort_id = p_cohort_id)
     or exists (select 1 from public.general_course_rep_invitations where cohort_id = p_cohort_id)
     or exists (
       select 1 from public.student_cohort_transfers
       where from_cohort_id = p_cohort_id or to_cohort_id = p_cohort_id
     )
  then
    raise exception 'This cohort has linked records and cannot be deleted. Deactivate it to preserve those records.';
  end if;

  delete from public.academic_cohorts where id = p_cohort_id;
end;
$$;

revoke all on function public.super_admin_delete_unused_cohort(uuid) from public, anon;
grant execute on function public.super_admin_delete_unused_cohort(uuid) to authenticated;
