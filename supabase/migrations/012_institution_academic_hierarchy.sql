-- Institution -> Faculty or School -> Department directory.
create table public.academic_units (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  unit_type text not null check (unit_type in ('faculty', 'school')),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (school_id, unit_type, name),
  unique (id, school_id)
);

alter table public.departments add column academic_unit_id uuid;

-- Keep existing department records available until an administrator assigns them to a real unit.
insert into public.academic_units (school_id, unit_type, name)
select distinct school_id, 'school', 'Unassigned departments'
from public.departments
on conflict (school_id, unit_type, name) do nothing;

update public.departments d
set academic_unit_id = u.id
from public.academic_units u
where d.academic_unit_id is null
  and u.school_id = d.school_id
  and u.unit_type = 'school'
  and u.name = 'Unassigned departments';

alter table public.departments alter column academic_unit_id set not null;
alter table public.departments drop constraint if exists departments_school_id_name_key;
alter table public.departments add constraint departments_academic_unit_id_name_key unique (academic_unit_id, name);
alter table public.departments add constraint departments_id_unit_school_key unique (id, academic_unit_id, school_id);
alter table public.departments add constraint departments_unit_school_fkey
  foreign key (academic_unit_id, school_id) references public.academic_units(id, school_id);

alter table public.profiles add column academic_unit_id uuid;
update public.profiles p
set department_id = null
where p.department_id is not null
  and not exists (
    select 1 from public.departments d where d.id = p.department_id and d.school_id = p.school_id
  );
update public.profiles p
set academic_unit_id = d.academic_unit_id
from public.departments d
where p.department_id = d.id and p.school_id = d.school_id;

alter table public.profiles add constraint profiles_unit_school_fkey
  foreign key (academic_unit_id, school_id) references public.academic_units(id, school_id);
alter table public.profiles add constraint profiles_department_unit_school_fkey
  foreign key (department_id, academic_unit_id, school_id)
  references public.departments(id, academic_unit_id, school_id);
alter table public.profiles add constraint profiles_department_requires_unit_check
  check (department_id is null or academic_unit_id is not null);

alter table public.academic_units enable row level security;
grant select on public.academic_units to authenticated;
grant insert, update, delete on public.academic_units to authenticated;
grant insert, update, delete on public.departments to authenticated;

create policy academic_units_read on public.academic_units for select to authenticated using (
  app_role() = 'super_admin'
  or exists (select 1 from public.schools s where s.id = school_id and s.active)
);
create policy academic_units_admin on public.academic_units for all to authenticated
  using (app_role() = 'super_admin') with check (app_role() = 'super_admin');
create policy departments_admin on public.departments for all to authenticated
  using (app_role() = 'super_admin') with check (app_role() = 'super_admin');

drop function if exists public.update_student_academic_profile(uuid, uuid);
create function public.update_student_academic_profile(
  p_school_id uuid, p_academic_unit_id uuid, p_department_id uuid
) returns table(updated_school_id uuid, updated_academic_unit_id uuid, updated_department_id uuid, change_count integer)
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
    where id = p_department_id and school_id = p_school_id and academic_unit_id = p_academic_unit_id
  ) then raise exception 'Choose a department under the selected faculty or school.'; end if;

  if current_profile.school_id = p_school_id
    and current_profile.academic_unit_id = p_academic_unit_id
    and current_profile.department_id = p_department_id
  then
    return query select current_profile.school_id, current_profile.academic_unit_id,
      current_profile.department_id, current_profile.academic_profile_changes;
    return;
  end if;
  if current_profile.academic_profile_changes >= 3 then
    raise exception 'You have used all three academic profile changes.';
  end if;
  if current_profile.school_id is distinct from p_school_id
    and exists (select 1 from public.course_reps where student_id = app_uid())
  then raise exception 'You cannot change institution while you are a course rep. Ask the lecturer to remove your course-rep role first.'; end if;

  if current_profile.school_id is distinct from p_school_id then
    delete from public.enrollments e using public.courses c
    where e.course_id = c.id and e.student_id = app_uid() and c.school_id = current_profile.school_id;
  end if;

  update public.profiles
  set school_id = p_school_id, academic_unit_id = p_academic_unit_id, department_id = p_department_id,
      academic_profile_changes = academic_profile_changes + 1
  where id = app_uid()
  returning profiles.school_id, profiles.academic_unit_id, profiles.department_id, profiles.academic_profile_changes
  into updated_school_id, updated_academic_unit_id, updated_department_id, change_count;
  return next;
end $$;

create or replace function public.change_my_lecturer_school(p_school_id uuid, p_archive_items boolean)
returns void language plpgsql security definer set search_path = public as $$
declare current_school uuid;
begin
  if app_role() is distinct from 'lecturer' or not app_approved() then
    raise exception 'Only approved lecturers can change their institution.';
  end if;
  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;
  select school_id into current_school from public.profiles where id = app_uid() for update;
  if current_school = p_school_id then raise exception 'Choose a different institution.'; end if;
  update public.profiles set school_id = p_school_id, academic_unit_id = null, department_id = null where id = app_uid();
  if p_archive_items then
    update public.items set archived_at = now(), status = 'closed'
    where created_by = app_uid() and archived_at is null;
  end if;
end $$;

create or replace function public.update_my_lecturer_academic_profile(
  p_school_id uuid, p_academic_unit_id uuid, p_department_id uuid, p_archive_items boolean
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
    where id = p_department_id and school_id = p_school_id and academic_unit_id = p_academic_unit_id
  ) then raise exception 'Choose a department under the selected faculty or school.'; end if;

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

create or replace function public.admin_change_lecturer_school(
  p_profile_id text, p_school_id uuid, p_archive_items boolean
) returns void language plpgsql security definer set search_path = public as $$
declare current_school uuid;
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed.'; end if;
  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;
  select school_id into current_school from public.profiles
  where id = p_profile_id and role = 'lecturer' and disabled_at is null for update;
  if not found then raise exception 'Active lecturer account not found.'; end if;
  if current_school = p_school_id then raise exception 'Choose a different institution.'; end if;
  update public.profiles set school_id = p_school_id, academic_unit_id = null, department_id = null
  where id = p_profile_id;
  if p_archive_items then
    update public.items set archived_at = now(), status = 'closed'
    where created_by = p_profile_id and archived_at is null;
  end if;
end $$;

revoke all on function public.update_student_academic_profile(uuid, uuid, uuid) from public, anon;
revoke all on function public.update_my_lecturer_academic_profile(uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.update_student_academic_profile(uuid, uuid, uuid) to authenticated;
grant execute on function public.update_my_lecturer_academic_profile(uuid, uuid, uuid, boolean) to authenticated;
