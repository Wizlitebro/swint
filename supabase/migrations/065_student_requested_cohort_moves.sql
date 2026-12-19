update public.student_cohort_transfers
set status = 'cancelled',
    decided_at = now()
where status = 'pending';

drop policy if exists cohort_transfer_read on public.student_cohort_transfers;
create policy cohort_transfer_read on public.student_cohort_transfers
  for select to authenticated
  using (
    student_id = app_uid()
    or exists (
      select 1
      from public.general_course_rep_assignments assignment
      where assignment.rep_id = app_uid()
        and assignment.cohort_id = student_cohort_transfers.from_cohort_id
        and assignment.active
        and app_role() = 'general_course_rep'
    )
    or app_role() in ('super_admin', 'institution_admin')
  );

create or replace function public.general_rep_students(p_cohort_id uuid)
returns table(student_id text, full_name text, email text, matric_number text)
language sql stable security definer set search_path = public
as $$
  select p.id, coalesce(nullif(btrim(p.display_name), ''), p.full_name), p.email, p.matric_number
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

create or replace function public.general_rep_transfer_requests(p_cohort_id uuid)
returns table(
  request_id uuid,
  student_id text,
  student_name text,
  email text,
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
         student.email,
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

create or replace function public.request_student_cohort_transfer(p_to_cohort_id uuid)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  current_profile public.profiles%rowtype;
  assigned_rep_id text;
  request_id uuid;
begin
  if app_role() is distinct from 'student' then
    raise exception 'Switch to your student role to request a programme or cohort move.';
  end if;

  select * into current_profile
  from public.profiles
  where id = app_uid()
  for update;
  if not found or current_profile.disabled_at is not null then
    raise exception 'Student profile not found or unavailable.';
  end if;
  if current_profile.programme_id is null or current_profile.cohort_id is null
    or current_profile.department_id is null then
    raise exception 'Your current programme and cohort must be set before requesting a move.';
  end if;

  select assignment.rep_id into assigned_rep_id
  from public.general_course_rep_assignments assignment
  where assignment.cohort_id = current_profile.cohort_id
    and assignment.programme_id = current_profile.programme_id
    and assignment.department_id = current_profile.department_id
    and assignment.active
  order by assignment.created_at, assignment.id
  limit 1;
  if assigned_rep_id is null then
    raise exception 'There is no active General Course Rep assigned to your current cohort.';
  end if;

  if p_to_cohort_id = current_profile.cohort_id then
    raise exception 'Choose a different target cohort.';
  end if;
  if not exists (
    select 1
    from public.academic_cohorts target_cohort
    join public.academic_programmes target_programme on target_programme.id = target_cohort.programme_id
    where target_cohort.id = p_to_cohort_id
      and target_cohort.active
      and target_programme.active
      and target_programme.department_id = current_profile.department_id
  ) then
    raise exception 'Choose an active programme and cohort in your current department.';
  end if;
  if exists (
    select 1 from public.student_cohort_transfers transfer
    where transfer.student_id = app_uid() and transfer.status = 'pending'
  ) then
    raise exception 'You already have a move request waiting for approval.';
  end if;

  insert into public.student_cohort_transfers(
    rep_id, student_id, from_cohort_id, to_cohort_id
  ) values (
    assigned_rep_id, app_uid(), current_profile.cohort_id, p_to_cohort_id
  ) returning id into request_id;

  return request_id;
end;
$$;
revoke all on function public.request_student_cohort_transfer(uuid) from public, anon;
grant execute on function public.request_student_cohort_transfer(uuid) to authenticated;

create or replace function public.review_student_cohort_transfer(p_request_id uuid, p_decision text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  request public.student_cohort_transfers%rowtype;
  student_profile public.profiles%rowtype;
  target_programme_id uuid;
begin
  if app_role() is distinct from 'general_course_rep' then
    raise exception 'Only a General Course Rep can review move requests.';
  end if;
  if p_decision is null or p_decision not in ('accepted', 'declined') then
    raise exception 'Choose approve or decline.';
  end if;

  select * into request
  from public.student_cohort_transfers
  where id = p_request_id
  for update;
  if not found or request.status <> 'pending' then
    raise exception 'This move request is not waiting for review.';
  end if;
  if not exists (
    select 1
    from public.general_course_rep_assignments assignment
    join public.academic_cohorts source_cohort on source_cohort.id = assignment.cohort_id
    where assignment.rep_id = app_uid()
      and assignment.cohort_id = request.from_cohort_id
      and assignment.active
      and source_cohort.programme_id = assignment.programme_id
  ) then
    raise exception 'You are not assigned to the student’s current programme and cohort.';
  end if;

  if p_decision = 'declined' then
    update public.student_cohort_transfers
    set status = 'declined',
        decided_at = now()
    where id = request.id;
    return;
  end if;

  select * into student_profile
  from public.profiles
  where id = request.student_id
  for update;
  if not found
    or student_profile.cohort_id is distinct from request.from_cohort_id
    or not (student_profile.role = 'student' or 'student' = any(coalesce(student_profile.available_roles, '{}'::text[]))) then
    raise exception 'The student is no longer in the request’s source cohort.';
  end if;
  if student_profile.programme_id is distinct from (
    select source_cohort.programme_id
    from public.academic_cohorts source_cohort
    where source_cohort.id = request.from_cohort_id
  ) then
    raise exception 'The student is no longer in the request’s source programme.';
  end if;
  if exists (select 1 from public.course_reps rep where rep.student_id = request.student_id) then
    raise exception 'Ask the lecturer to remove the student’s course-rep role before approving a cohort move.';
  end if;

  select target_programme.id into target_programme_id
  from public.academic_cohorts target_cohort
  join public.academic_programmes target_programme on target_programme.id = target_cohort.programme_id
  where target_cohort.id = request.to_cohort_id
    and target_cohort.active
    and target_programme.active
    and target_programme.department_id = student_profile.department_id;
  if target_programme_id is null then
    raise exception 'The requested programme or cohort is no longer active in this department.';
  end if;

  delete from public.enrollments enrollment
  where enrollment.student_id = request.student_id
    and not exists (
      select 1 from public.courses course
      where course.id = enrollment.course_id
        and course.programme_id = target_programme_id
        and course.cohort_id = request.to_cohort_id
    );
  update public.profiles
  set programme_id = target_programme_id,
      cohort_id = request.to_cohort_id
  where id = request.student_id;

  update public.student_cohort_transfers
  set status = 'accepted',
      decided_at = now()
  where id = request.id;
end;
$$;
revoke all on function public.review_student_cohort_transfer(uuid, text) from public, anon;
grant execute on function public.review_student_cohort_transfer(uuid, text) to authenticated;

revoke all on function public.propose_general_rep_transfer(text, uuid, uuid, uuid[], boolean) from public, anon, authenticated;
revoke all on function public.respond_to_cohort_transfer(uuid, text) from public, anon, authenticated;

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
  if current_profile.programme_id is distinct from p_programme_id
    or current_profile.cohort_id is distinct from p_cohort_id then
    raise exception 'Programme and cohort moves must be requested and approved by your General Course Rep.';
  end if;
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
    and current_profile.department_id = p_department_id then
    return query select current_profile.school_id, current_profile.academic_unit_id,
      current_profile.department_id, current_profile.programme_id, current_profile.cohort_id,
      current_profile.academic_profile_changes;
    return;
  end if;
  if current_profile.academic_profile_changes >= 3 then
    raise exception 'You have used all three academic profile changes.';
  end if;

  update public.profiles
  set academic_unit_id = p_academic_unit_id,
      department_id = p_department_id,
      academic_profile_changes = academic_profile_changes + 1
  where id = app_uid()
  returning profiles.school_id, profiles.academic_unit_id, profiles.department_id,
    profiles.programme_id, profiles.cohort_id, profiles.academic_profile_changes
  into updated_school_id, updated_academic_unit_id, updated_department_id,
    updated_programme_id, updated_cohort_id, change_count;
  return next;
end
$$;
revoke all on function public.update_student_academic_profile(uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.update_student_academic_profile(uuid, uuid, uuid, uuid, uuid) to authenticated;
