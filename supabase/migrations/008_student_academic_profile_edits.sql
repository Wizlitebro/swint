-- Students may update their institution and department up to three times.
alter table profiles
  add column academic_profile_changes integer not null default 0
    check (academic_profile_changes between 0 and 3);

-- Active school departments are a public directory used by onboarding and profile settings.
drop policy if exists dept_read on departments;
create policy dept_read on departments for select to authenticated using (
  school_id = app_school()
  or app_role() = 'super_admin'
  or exists (select 1 from schools s where s.id = departments.school_id and s.active)
);

create function update_student_academic_profile(p_school_id uuid, p_department_id uuid)
returns table(updated_school_id uuid, updated_department_id uuid, change_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  current_profile profiles%rowtype;
  current_uid text := app_uid();
begin
  if app_role() is distinct from 'student' then
    raise exception 'Only students can update this information.';
  end if;

  select * into current_profile
  from profiles
  where id = current_uid
  for update;
  if not found then
    raise exception 'Student profile not found.';
  end if;

  if not exists (
    select 1 from schools
    where id = p_school_id and active
  ) then
    raise exception 'Choose an active institution.';
  end if;

  if p_department_id is not null and not exists (
    select 1 from departments
    where id = p_department_id and school_id = p_school_id
  ) then
    raise exception 'Choose a department at the selected institution.';
  end if;

  if current_profile.school_id = p_school_id
    and current_profile.department_id is not distinct from p_department_id
  then
    return query select current_profile.school_id, current_profile.department_id, current_profile.academic_profile_changes;
    return;
  end if;

  if current_profile.academic_profile_changes >= 3 then
    raise exception 'You have used all three institution and department changes.';
  end if;

  if current_profile.school_id is distinct from p_school_id
    and exists (select 1 from course_reps where student_id = current_uid)
  then
    raise exception 'You cannot change institution while you are a course rep. Ask the lecturer to remove your course-rep role first.';
  end if;

  if current_profile.school_id is distinct from p_school_id then
    delete from enrollments e
    using courses c
    where e.course_id = c.id
      and e.student_id = current_uid
      and c.school_id = current_profile.school_id;
  end if;

  update profiles
  set school_id = p_school_id,
      department_id = p_department_id,
      academic_profile_changes = academic_profile_changes + 1
  where id = current_uid
  returning profiles.school_id, profiles.department_id, profiles.academic_profile_changes
  into updated_school_id, updated_department_id, change_count;

  return next;
end;
$$;

revoke all on function update_student_academic_profile(uuid, uuid) from public, anon;
grant execute on function update_student_academic_profile(uuid, uuid) to authenticated;
