-- Step 6: students join courses; items for a course are visible only to its students. Run after 004.
alter table courses add column lecturer_name text;
update courses c set lecturer_name = (select full_name from profiles where id = c.lecturer_id);
create function set_course_lecturer() returns trigger language plpgsql security definer set search_path = public as $$
begin select full_name into new.lecturer_name from profiles where id = new.lecturer_id; return new; end $$;
create trigger courses_lecturer before insert on courses for each row execute function set_course_lecturer();

create table enrollments (
  course_id uuid not null references courses(id) on delete cascade,
  student_id text not null references profiles(id),
  created_at timestamptz not null default now(), primary key (course_id, student_id));
alter table enrollments enable row level security;
create policy enr_read on enrollments for select to authenticated using (
  student_id = app_uid() or app_role() = 'super_admin'
  or exists (select 1 from courses c where c.id = course_id and c.lecturer_id = app_uid()));
create policy enr_join on enrollments for insert to authenticated with check (
  student_id = app_uid() and app_role() = 'student'
  and exists (select 1 from courses c where c.id = course_id and c.school_id = app_school()));
create policy enr_leave on enrollments for delete to authenticated using (student_id = app_uid());

-- A course item is visible to the course's students, its lecturer, its collector and its creator.
-- Student collections that belong to no course stay visible school-wide.
drop policy items_read on items;
create policy items_read on items for select to authenticated using (
  app_role() = 'super_admin' or (school_id = app_school() and (
    course_id is null or created_by = app_uid() or payee_id = app_uid()
    or exists (select 1 from enrollments e where e.course_id = items.course_id and e.student_id = app_uid())
    or exists (select 1 from courses c where c.id = items.course_id and c.lecturer_id = app_uid()))));

-- Appointing a rep also enrols them in the course
create or replace function assign_course_rep(p_course uuid, p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare s profiles; old_rep text;
begin
  if not (app_role() = 'lecturer' and app_approved()) then raise exception 'Only approved lecturers can assign course reps.'; end if;
  if not exists (select 1 from courses where id = p_course and lecturer_id = app_uid()) then raise exception 'That is not your course.'; end if;
  select * into s from profiles where lower(email) = lower(trim(p_email)) and role = 'student' and school_id = app_school();
  if not found then raise exception 'No student at your school uses that email. Ask them to sign up first.'; end if;
  select student_id into old_rep from course_reps where course_id = p_course;
  if old_rep is not null and old_rep <> s.id then
    update items set status = 'closed' where course_id = p_course and status = 'open' and payee_id = old_rep;
  end if;
  insert into course_reps (course_id, student_id, assigned_by) values (p_course, s.id, app_uid())
  on conflict (course_id) do update set student_id = excluded.student_id, assigned_by = excluded.assigned_by, created_at = now();
  insert into enrollments (course_id, student_id) values (p_course, s.id) on conflict do nothing;
  return s.full_name;
end $$;
