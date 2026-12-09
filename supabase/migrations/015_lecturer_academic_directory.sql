alter table public.departments
  add column active boolean not null default true;

drop policy if exists academic_units_admin on public.academic_units;
create policy academic_units_manage on public.academic_units for all to authenticated
  using (
    app_role() = 'super_admin'
    or (app_role() = 'lecturer' and app_approved() and school_id = app_school())
  )
  with check (
    app_role() = 'super_admin'
    or (app_role() = 'lecturer' and app_approved() and school_id = app_school())
  );

drop policy if exists departments_admin on public.departments;
create policy departments_manage on public.departments for all to authenticated
  using (
    app_role() = 'super_admin'
    or (app_role() = 'lecturer' and app_approved() and school_id = app_school())
  )
  with check (
    app_role() = 'super_admin'
    or (app_role() = 'lecturer' and app_approved() and school_id = app_school())
  );

drop policy if exists academic_programmes_admin on public.academic_programmes;
create policy academic_programmes_manage on public.academic_programmes for all to authenticated
  using (
    app_role() = 'super_admin'
    or (
      app_role() = 'lecturer' and app_approved()
      and exists (
        select 1 from public.departments d
        where d.id = academic_programmes.department_id and d.school_id = app_school()
      )
    )
  )
  with check (
    app_role() = 'super_admin'
    or (
      app_role() = 'lecturer' and app_approved()
      and exists (
        select 1 from public.departments d
        where d.id = academic_programmes.department_id and d.school_id = app_school()
      )
    )
  );

drop policy if exists academic_cohorts_admin on public.academic_cohorts;
create policy academic_cohorts_manage on public.academic_cohorts for all to authenticated
  using (
    app_role() = 'super_admin'
    or (
      app_role() = 'lecturer' and app_approved()
      and exists (
        select 1
        from public.academic_programmes p
        join public.departments d on d.id = p.department_id
        where p.id = academic_cohorts.programme_id and d.school_id = app_school()
      )
    )
  )
  with check (
    app_role() = 'super_admin'
    or (
      app_role() = 'lecturer' and app_approved()
      and exists (
        select 1
        from public.academic_programmes p
        join public.departments d on d.id = p.department_id
        where p.id = academic_cohorts.programme_id and d.school_id = app_school()
      )
    )
  );

drop policy if exists academic_programmes_read on public.academic_programmes;
create policy academic_programmes_read on public.academic_programmes for select to authenticated using (
  app_role() = 'super_admin'
  or exists (
    select 1 from public.departments d
    join public.academic_units u on u.id = d.academic_unit_id
    join public.schools s on s.id = d.school_id
    where d.id = academic_programmes.department_id and d.active and u.active and s.active
  )
);

drop policy if exists academic_cohorts_read on public.academic_cohorts;
create policy academic_cohorts_read on public.academic_cohorts for select to authenticated using (
  app_role() = 'super_admin'
  or exists (
    select 1 from public.academic_programmes p
    join public.departments d on d.id = p.department_id
    join public.academic_units u on u.id = d.academic_unit_id
    join public.schools s on s.id = d.school_id
    where p.id = academic_cohorts.programme_id and p.active and d.active and u.active and s.active
  )
);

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
  select * into current_profile from public.profiles where id = app_uid() for update;
  if not found then raise exception 'Student profile not found.'; end if;
  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;
  if not exists (
    select 1 from public.academic_units
    where id = p_academic_unit_id and school_id = p_school_id and active
  ) then raise exception 'Choose an active faculty or school at the selected institution.'; end if;
  if not exists (
    select 1 from public.departments
    where id = p_department_id and school_id = p_school_id
      and academic_unit_id = p_academic_unit_id and active
  ) then raise exception 'Choose an active department under the selected faculty or school.'; end if;
  if not exists (
    select 1 from public.academic_programmes
    where id = p_programme_id and department_id = p_department_id and active
  ) then raise exception 'Choose an active programme in the selected department.'; end if;
  if not exists (
    select 1 from public.academic_cohorts
    where id = p_cohort_id and programme_id = p_programme_id and active
  ) then raise exception 'Choose an active class or cohort in the selected programme.'; end if;

  if current_profile.school_id = p_school_id
    and current_profile.academic_unit_id = p_academic_unit_id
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
  set school_id = p_school_id,
      academic_unit_id = p_academic_unit_id,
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
end $$;

create or replace function public.update_my_lecturer_academic_profile(
  p_school_id uuid,
  p_academic_unit_id uuid,
  p_department_id uuid,
  p_archive_items boolean
) returns void language plpgsql security definer set search_path = public as $$
declare current_profile public.profiles%rowtype;
begin
  if app_role() is distinct from 'lecturer' or not app_approved() then
    raise exception 'Only approved lecturers can update this information.';
  end if;
  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;
  if not exists (
    select 1 from public.academic_units
    where id = p_academic_unit_id and school_id = p_school_id and active
  ) then raise exception 'Choose an active faculty or school at the selected institution.'; end if;
  if not exists (
    select 1 from public.departments
    where id = p_department_id and school_id = p_school_id
      and academic_unit_id = p_academic_unit_id and active
  ) then raise exception 'Choose an active department under the selected faculty or school.'; end if;

  select * into current_profile from public.profiles where id = app_uid() for update;
  if not found then raise exception 'Lecturer profile not found.'; end if;
  if current_profile.school_id = p_school_id
    and current_profile.academic_unit_id = p_academic_unit_id
    and current_profile.department_id = p_department_id then return; end if;

  update public.profiles
  set school_id = p_school_id, academic_unit_id = p_academic_unit_id, department_id = p_department_id
  where id = app_uid();
  if current_profile.school_id is distinct from p_school_id and p_archive_items then
    update public.items set archived_at = now(), status = 'closed'
    where created_by = app_uid() and archived_at is null;
  end if;
end $$;

create or replace function public.lecturer_remove_academic_entry(p_table text, p_entry uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  entry_school uuid;
  reference_count bigint := 0;
begin
  if app_role() is distinct from 'lecturer' or not app_approved() then
    raise exception 'Only approved lecturers can manage the academic directory.';
  end if;

  case p_table
    when 'academic_units' then
      select school_id into entry_school from public.academic_units where id = p_entry for update;
      if not found then raise exception 'Academic unit not found.'; end if;
      select count(*) into reference_count from public.departments where academic_unit_id = p_entry;
      reference_count := reference_count + (select count(*) from public.profiles where academic_unit_id = p_entry);
    when 'departments' then
      select school_id into entry_school from public.departments where id = p_entry for update;
      if not found then raise exception 'Department not found.'; end if;
      select count(*) into reference_count from public.profiles where department_id = p_entry;
      reference_count := reference_count + (select count(*) from public.courses where department_id = p_entry);
      reference_count := reference_count + (select count(*) from public.academic_programmes where department_id = p_entry);
    when 'academic_programmes' then
      select d.school_id into entry_school
      from public.academic_programmes p join public.departments d on d.id = p.department_id
      where p.id = p_entry for update of p;
      if not found then raise exception 'Programme not found.'; end if;
      select count(*) into reference_count from public.profiles where programme_id = p_entry;
      reference_count := reference_count + (select count(*) from public.courses where programme_id = p_entry);
      reference_count := reference_count + (select count(*) from public.items where programme_id = p_entry);
      reference_count := reference_count + (select count(*) from public.academic_cohorts where programme_id = p_entry);
    when 'academic_cohorts' then
      select d.school_id into entry_school
      from public.academic_cohorts h
      join public.academic_programmes p on p.id = h.programme_id
      join public.departments d on d.id = p.department_id
      where h.id = p_entry for update of h;
      if not found then raise exception 'Class or cohort not found.'; end if;
      select count(*) into reference_count from public.profiles where cohort_id = p_entry;
      reference_count := reference_count + (select count(*) from public.courses where cohort_id = p_entry);
      reference_count := reference_count + (select count(*) from public.items where cohort_id = p_entry);
    else
      raise exception 'Unsupported academic directory entry.';
  end case;

  if entry_school is distinct from app_school() then
    raise exception 'You can only manage entries for your institution.';
  end if;

  if reference_count > 0 then
    case p_table
      when 'academic_units' then update public.academic_units set active = false where id = p_entry;
      when 'departments' then update public.departments set active = false where id = p_entry;
      when 'academic_programmes' then update public.academic_programmes set active = false where id = p_entry;
      when 'academic_cohorts' then update public.academic_cohorts set active = false where id = p_entry;
    end case;
    return 'deactivated';
  end if;

  case p_table
    when 'academic_units' then delete from public.academic_units where id = p_entry;
    when 'departments' then delete from public.departments where id = p_entry;
    when 'academic_programmes' then delete from public.academic_programmes where id = p_entry;
    when 'academic_cohorts' then delete from public.academic_cohorts where id = p_entry;
  end case;
  return 'deleted';
end $$;

revoke all on function public.lecturer_remove_academic_entry(text, uuid) from public, anon;
grant execute on function public.lecturer_remove_academic_entry(text, uuid) to authenticated;
