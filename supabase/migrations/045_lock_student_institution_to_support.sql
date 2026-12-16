create or replace function public.update_student_academic_profile(
  p_school_id uuid,
  p_academic_unit_id uuid,
  p_department_id uuid,
  p_programme_id uuid,
  p_cohort_id uuid
) returns table(
  updated_school_id uuid,
  updated_academic_unit_id uuid,
  updated_department_id uuid,
  updated_programme_id uuid,
  updated_cohort_id uuid,
  change_count integer
)
language plpgsql security definer set search_path = public as $$
declare current_profile public.profiles%rowtype;
begin
  if app_role() is distinct from 'student' then
    raise exception 'Only students can update this information.';
  end if;

  select * into current_profile
  from public.profiles
  where id = app_uid()
  for update;
  if not found then raise exception 'Student profile not found.'; end if;
  if p_school_id is distinct from current_profile.school_id then
    raise exception 'Institution changes require a complaint through Support for Super Admin review.';
  end if;
  if not exists (select 1 from public.schools where id = current_profile.school_id and active) then
    raise exception 'Your institution is unavailable. Contact Super Admin through Support.';
  end if;
  if not exists (
    select 1 from public.academic_units
    where id = p_academic_unit_id and school_id = current_profile.school_id and active
  ) then raise exception 'Choose an active faculty or school at your institution.'; end if;
  if not exists (
    select 1 from public.departments
    where id = p_department_id and school_id = current_profile.school_id
      and academic_unit_id = p_academic_unit_id and active
  ) then raise exception 'Choose an active department under your faculty or school.'; end if;
  if not exists (
    select 1 from public.academic_programmes
    where id = p_programme_id and department_id = p_department_id and active
  ) then raise exception 'Choose an active programme in the selected department.'; end if;
  if not exists (
    select 1 from public.academic_cohorts
    where id = p_cohort_id and programme_id = p_programme_id and active
  ) then raise exception 'Choose an active class or cohort in the selected programme.'; end if;

  if current_profile.academic_unit_id = p_academic_unit_id
    and current_profile.department_id = p_department_id
    and current_profile.programme_id = p_programme_id
    and current_profile.cohort_id = p_cohort_id
  then
    return query select current_profile.school_id, current_profile.academic_unit_id,
      current_profile.department_id, current_profile.programme_id, current_profile.cohort_id,
      current_profile.academic_profile_changes;
    return;
  end if;
  if current_profile.academic_profile_changes >= 3 then
    raise exception 'You have used all three academic profile changes.';
  end if;
  if current_profile.cohort_id is distinct from p_cohort_id
    and exists (select 1 from public.course_reps where student_id = app_uid())
  then raise exception 'Ask your lecturer to remove your course-rep role before changing your class or cohort.'; end if;

  delete from public.enrollments e
  where e.student_id = app_uid()
    and not exists (
      select 1 from public.courses c
      where c.id = e.course_id and c.programme_id = p_programme_id and c.cohort_id = p_cohort_id
    );

  update public.profiles
  set academic_unit_id = p_academic_unit_id,
      department_id = p_department_id,
      programme_id = p_programme_id,
      cohort_id = p_cohort_id,
      academic_profile_changes = academic_profile_changes + 1
  where id = app_uid()
  returning profiles.school_id, profiles.academic_unit_id, profiles.department_id,
    profiles.programme_id, profiles.cohort_id, profiles.academic_profile_changes
  into updated_school_id, updated_academic_unit_id, updated_department_id,
    updated_programme_id, updated_cohort_id, change_count;
  return next;
end
$$;

create or replace function public.admin_change_profile_school_from_support(
  p_profile_id text,
  p_school_id uuid,
  p_archive_items boolean,
  p_support_request_id uuid,
  p_admin_response text
) returns void language plpgsql security definer set search_path = public as $$
declare
  current_school uuid;
  target_role text;
  complaint public.support_requests%rowtype;
  response_text text;
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Not allowed.';
  end if;

  select * into complaint
  from public.support_requests
  where id = p_support_request_id
    and sender_id = p_profile_id
    and sender_role in ('student', 'lecturer')
    and kind = 'complaint'
    and status = 'open'
  for update;
  if not found then
    raise exception 'An open student or lecturer complaint is required to change an institution.';
  end if;

  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;

  select p.role, p.school_id into target_role, current_school
  from public.profiles p
  where p.id = p_profile_id and p.disabled_at is null
  for update;
  if not found or target_role is distinct from complaint.sender_role then
    raise exception 'Active support sender account not found.';
  end if;
  if current_school is not distinct from p_school_id then
    raise exception 'Choose a different institution.';
  end if;
  if target_role = 'student' and exists (
    select 1 from public.course_reps where student_id = p_profile_id
  ) then
    raise exception 'Remove the student course-rep role before changing their institution.';
  end if;
  if p_archive_items and target_role is distinct from 'lecturer' then
    raise exception 'Only lecturer items can be archived during an institution change.';
  end if;

  response_text := coalesce(
    nullif(btrim(p_admin_response), ''),
    'Your institution was updated following your Support complaint. Please reselect your academic details in Account.'
  );
  if char_length(response_text) > 400 then
    raise exception 'The support response must be 400 characters or fewer.';
  end if;

  if target_role = 'student' then
    delete from public.enrollments where student_id = p_profile_id;
    update public.profiles
    set school_id = p_school_id,
        academic_unit_id = null,
        department_id = null,
        programme_id = null,
        cohort_id = null,
        academic_profile_changes = 0
    where id = p_profile_id;
  else
    update public.profiles
    set school_id = p_school_id,
        academic_unit_id = null,
        department_id = null
    where id = p_profile_id;

    if p_archive_items then
      update public.items
      set archived_at = now(), status = 'closed'
      where created_by = p_profile_id and archived_at is null;
    end if;
  end if;

  update public.support_requests
  set status = 'resolved',
      admin_response = response_text,
      resolved_at = now()
  where id = p_support_request_id;
end
$$;

revoke all on function public.admin_change_lecturer_school_from_support(text, uuid, boolean, uuid, text) from public, anon, authenticated;
revoke all on function public.admin_change_profile_school_from_support(text, uuid, boolean, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_change_profile_school_from_support(text, uuid, boolean, uuid, text) to authenticated;
