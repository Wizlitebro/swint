drop function if exists public.general_rep_students(uuid);
create function public.general_rep_students(p_cohort_id uuid)
returns table(student_id text, full_name text, matric_number text)
language sql stable security definer set search_path = public
as $$
  select p.id, coalesce(nullif(btrim(p.display_name), ''), p.full_name), p.matric_number
  from public.profiles p
  where (p.role = 'student' or 'student' = any(coalesce(p.available_roles, '{}'::text[])))
    and p.cohort_id = p_cohort_id
    and app_role() = 'general_course_rep'
    and exists (
      select 1
      from public.general_course_rep_assignments assignment
      where assignment.rep_id = app_uid()
        and assignment.cohort_id = p_cohort_id
        and assignment.programme_id = p.programme_id
        and assignment.active
    )
  order by coalesce(nullif(btrim(p.display_name), ''), p.full_name);
$$;
revoke all on function public.general_rep_students(uuid) from public, anon;
grant execute on function public.general_rep_students(uuid) to authenticated;

drop function if exists public.general_rep_transfer_requests(uuid);
create function public.general_rep_transfer_requests(p_cohort_id uuid)
returns table(
  request_id uuid,
  student_id text,
  student_name text,
  matric_number text,
  from_cohort_name text,
  to_cohort_name text,
  to_programme_name text,
  created_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  select transfer.id,
         student.id,
         coalesce(nullif(btrim(student.display_name), ''), student.full_name),
         student.matric_number,
         source_cohort.name,
         target_cohort.name,
         target_programme.name,
         transfer.created_at
  from public.student_cohort_transfers transfer
  join public.profiles student on student.id = transfer.student_id
  join public.academic_cohorts source_cohort on source_cohort.id = transfer.from_cohort_id
  join public.academic_cohorts target_cohort on target_cohort.id = transfer.to_cohort_id
  join public.academic_programmes target_programme on target_programme.id = target_cohort.programme_id
  where transfer.status = 'pending'
    and transfer.from_cohort_id = p_cohort_id
    and app_role() = 'general_course_rep'
    and exists (
      select 1
      from public.general_course_rep_assignments assignment
      where assignment.rep_id = app_uid()
        and assignment.cohort_id = transfer.from_cohort_id
        and assignment.programme_id = source_cohort.programme_id
        and assignment.active
    )
  order by transfer.created_at, transfer.id;
$$;
revoke all on function public.general_rep_transfer_requests(uuid) from public, anon;
grant execute on function public.general_rep_transfer_requests(uuid) to authenticated;
