-- Step 13: programmes and student cohorts. Run after migration 012.
create table public.academic_programmes (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (department_id, name),
  unique (id, department_id)
);

create table public.academic_cohorts (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.academic_programmes(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (programme_id, name),
  unique (id, programme_id)
);

alter table public.profiles
  add column programme_id uuid,
  add column cohort_id uuid;
alter table public.profiles
  add constraint profiles_programme_department_fkey
    foreign key (programme_id, department_id)
    references public.academic_programmes(id, department_id),
  add constraint profiles_cohort_programme_fkey
    foreign key (cohort_id, programme_id)
    references public.academic_cohorts(id, programme_id),
  add constraint profiles_programme_requires_department_check
    check (programme_id is null or department_id is not null),
  add constraint profiles_cohort_requires_programme_check
    check (cohort_id is null or programme_id is not null),
  add constraint profiles_programme_cohort_pair_check
    check ((programme_id is null and cohort_id is null) or (programme_id is not null and cohort_id is not null));

alter table public.courses
  add column programme_id uuid,
  add column cohort_id uuid;
alter table public.courses
  add constraint courses_programme_department_fkey
    foreign key (programme_id, department_id)
    references public.academic_programmes(id, department_id),
  add constraint courses_cohort_programme_fkey
    foreign key (cohort_id, programme_id)
    references public.academic_cohorts(id, programme_id),
  add constraint courses_target_cohort_check
    check (
      (programme_id is null and cohort_id is null)
      or (department_id is not null and programme_id is not null and cohort_id is not null)
    );

alter table public.items
  add column programme_id uuid,
  add column cohort_id uuid;
alter table public.items
  add constraint items_programme_fkey
    foreign key (programme_id) references public.academic_programmes(id),
  add constraint items_cohort_programme_fkey
    foreign key (cohort_id, programme_id)
    references public.academic_cohorts(id, programme_id),
  add constraint items_cohort_requires_programme_check
    check ((programme_id is null and cohort_id is null) or (programme_id is not null and cohort_id is not null));

create function public.set_item_academic_target() returns trigger
language plpgsql security definer set search_path = public as $$
declare target_course public.courses%rowtype;
begin
  if new.course_id is null then
    new.programme_id := null;
    new.cohort_id := null;
    return new;
  end if;
  select * into target_course from public.courses where id = new.course_id for share;
  if not found or target_course.programme_id is null or target_course.cohort_id is null then
    raise exception 'Set this course programme and class/cohort before publishing a payment item.';
  end if;
  if not exists (
    select 1 from public.academic_programmes p
    join public.academic_cohorts h on h.programme_id = p.id
    where p.id = target_course.programme_id
      and p.department_id = target_course.department_id
      and h.id = target_course.cohort_id
      and p.active and h.active
  ) then raise exception 'The course programme or class/cohort is no longer active.'; end if;
  new.programme_id := target_course.programme_id;
  new.cohort_id := target_course.cohort_id;
  return new;
end $$;
create trigger items_set_academic_target
before insert on public.items
for each row execute function public.set_item_academic_target();

-- Old course items have no verified cohort. Keep their history, but stop further payment.
update public.items
set status = 'closed'
where course_id is not null and status = 'open';

alter table public.academic_programmes enable row level security;
alter table public.academic_cohorts enable row level security;
grant select, insert, update, delete on public.academic_programmes, public.academic_cohorts to authenticated;
grant select on public.departments to authenticated;

create policy departments_directory_read on public.departments for select to authenticated using (
  exists (select 1 from public.schools s where s.id = school_id and s.active)
);

create policy academic_programmes_read on public.academic_programmes for select to authenticated using (
  app_role() = 'super_admin'
  or exists (
    select 1 from public.departments d
    join public.academic_units u on u.id = d.academic_unit_id
    join public.schools s on s.id = d.school_id
    where d.id = academic_programmes.department_id and u.active and s.active
  )
);
create policy academic_programmes_admin on public.academic_programmes for all to authenticated
  using (app_role() = 'super_admin') with check (app_role() = 'super_admin');
create policy academic_cohorts_read on public.academic_cohorts for select to authenticated using (
  app_role() = 'super_admin'
  or exists (
    select 1 from public.academic_programmes p
    join public.departments d on d.id = p.department_id
    join public.academic_units u on u.id = d.academic_unit_id
    join public.schools s on s.id = d.school_id
    where p.id = academic_cohorts.programme_id and p.active and u.active and s.active
  )
);
create policy academic_cohorts_admin on public.academic_cohorts for all to authenticated
  using (app_role() = 'super_admin') with check (app_role() = 'super_admin');

drop policy if exists courses_insert on public.courses;
create policy courses_insert on public.courses for insert to authenticated with check (
  lecturer_id = app_uid()
  and school_id = app_school()
  and app_role() = 'lecturer'
  and app_approved()
  and department_id = (select p.department_id from public.profiles p where p.id = app_uid())
  and exists (
    select 1 from public.academic_programmes p
    where p.id = courses.programme_id and p.department_id = courses.department_id and p.active
  )
  and exists (
    select 1 from public.academic_cohorts c
    where c.id = courses.cohort_id and c.programme_id = courses.programme_id and c.active
  )
);

create function public.update_my_course_target(p_course_id uuid, p_programme_id uuid, p_cohort_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  target_course public.courses%rowtype;
  current_department_id uuid;
begin
  if app_role() is distinct from 'lecturer' or not app_approved() then
    raise exception 'Only approved lecturers can update course cohorts.';
  end if;
  select * into target_course from public.courses
  where id = p_course_id and lecturer_id = app_uid()
  for update;
  if not found then raise exception 'That is not your course.'; end if;
  if target_course.school_id <> app_school() then
    raise exception 'Courses from a previous institution cannot be retargeted.';
  end if;
  select department_id into current_department_id
  from public.profiles where id = app_uid();
  if current_department_id is null then raise exception 'Choose your department in Account first.'; end if;
  if not exists (
    select 1 from public.academic_programmes
    where id = p_programme_id and department_id = current_department_id and active
  ) then raise exception 'Choose a programme in the course department.'; end if;
  if not exists (
    select 1 from public.academic_cohorts
    where id = p_cohort_id and programme_id = p_programme_id and active
  ) then raise exception 'Choose a class or cohort in the selected programme.'; end if;
  if target_course.department_id = current_department_id
    and target_course.programme_id = p_programme_id
    and target_course.cohort_id = p_cohort_id then
    return;
  end if;
  if exists (select 1 from public.course_reps where course_id = p_course_id) then
    raise exception 'Remove the course rep before changing the course class/cohort.';
  end if;
  update public.courses
  set department_id = current_department_id, programme_id = p_programme_id, cohort_id = p_cohort_id
  where id = p_course_id;
end $$;

drop policy if exists enr_join on public.enrollments;
create policy enr_join on public.enrollments for insert to authenticated with check (
  student_id = app_uid()
  and app_role() = 'student'
  and exists (
    select 1 from public.courses c
    join public.profiles p on p.id = app_uid()
    where c.id = course_id
      and c.school_id = app_school()
      and c.programme_id = p.programme_id
      and c.cohort_id = p.cohort_id
  )
);

drop policy if exists reps_assign on public.course_reps;
create policy reps_assign on public.course_reps for insert to authenticated with check (
  assigned_by = app_uid()
  and app_approved()
  and exists (
    select 1 from public.courses c
    where c.id = course_id and c.lecturer_id = app_uid()
  )
  and exists (
    select 1 from public.profiles p
    join public.courses c on c.id = course_id
    where p.id = student_id
      and p.role = 'student'
      and p.school_id = app_school()
      and p.programme_id = c.programme_id
      and p.cohort_id = c.cohort_id
  )
);

create function public.validate_course_rep_cohort() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1
    from public.courses c
    join public.profiles p on p.id = new.student_id
    where c.id = new.course_id
      and c.programme_id = p.programme_id
      and c.cohort_id = p.cohort_id
  ) then
    raise exception 'Course reps must belong to the course programme and class/cohort.';
  end if;
  return new;
end $$;
create trigger course_reps_validate_cohort
before insert or update of course_id, student_id on public.course_reps
for each row execute function public.validate_course_rep_cohort();

drop policy if exists items_insert on public.items;
drop policy if exists items_read on public.items;
create policy items_read on public.items for select to authenticated using (
  app_role() = 'super_admin'
  or (
    school_id = app_school()
    and (
      created_by = app_uid()
      or payee_id = app_uid()
      or exists (
        select 1 from public.payments y
        where y.item_id = items.id and y.payer_id = app_uid()
      )
      or (
        course_id is null
        and (programme_id is null or exists (
          select 1 from public.profiles p
          where p.id = app_uid()
            and p.programme_id = items.programme_id
            and p.cohort_id = items.cohort_id
        ))
      )
      or exists (
        select 1 from public.enrollments e
        join public.profiles p on p.id = e.student_id
        where e.course_id = items.course_id
          and e.student_id = app_uid()
          and p.programme_id = items.programme_id
          and p.cohort_id = items.cohort_id
      )
      or exists (
        select 1 from public.courses c
        where c.id = items.course_id and c.lecturer_id = app_uid()
      )
    )
  )
);
create policy items_insert on public.items for insert to authenticated with check (
  created_by = app_uid()
  and school_id = app_school()
  and app_role() = 'lecturer'
  and app_approved()
  and exists (
    select 1 from public.courses c
    where c.id = items.course_id
      and c.lecturer_id = app_uid()
      and c.school_id = items.school_id
      and c.programme_id is not null
      and c.cohort_id is not null
      and items.programme_id = c.programme_id
      and items.cohort_id = c.cohort_id
  )
  and (
    payee_id = created_by
    or exists (
      select 1 from public.course_reps r
      where r.course_id = items.course_id and r.student_id = items.payee_id
    )
  )
);

drop function if exists public.update_student_academic_profile(uuid, uuid, uuid);
create function public.update_student_academic_profile(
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
    where id = p_department_id and school_id = p_school_id and academic_unit_id = p_academic_unit_id
  ) then raise exception 'Choose a department under the selected faculty or school.'; end if;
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

revoke all on function public.update_student_academic_profile(uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.update_student_academic_profile(uuid, uuid, uuid, uuid, uuid) to authenticated;
revoke all on function public.update_my_course_target(uuid, uuid, uuid) from public, anon;
grant execute on function public.update_my_course_target(uuid, uuid, uuid) to authenticated;

create or replace function public.admin_course_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return (
    select coalesce(jsonb_agg(row_to_json(t)), '[]')
    from (
      select s.short_name as school, c.code, c.title, p.name as programme, h.name as cohort,
        count(distinct y.payer_id) as payers
      from public.payments y
      join public.courses c on c.id = y.course_id
      join public.schools s on s.id = y.school_id
      left join public.items i on i.id = y.item_id
      left join public.academic_programmes p on p.id = i.programme_id
      left join public.academic_cohorts h on h.id = i.cohort_id
      where y.status = 'success'
      group by s.short_name, c.code, c.title, p.id, p.name, h.id, h.name
      order by s.short_name, c.code, p.name, h.name
    ) t
  );
end $$;
