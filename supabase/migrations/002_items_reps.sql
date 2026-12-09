-- Step 3: items with photos, course rep assignment, tighter write rules. Run after 001.

-- Photos: public-read bucket, uploads only into your own folder, 3 MB, images only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy item_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and (storage.foldername(name))[1] = public.app_uid());
create policy item_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and (storage.foldername(name))[1] = public.app_uid());

-- The payee's name is copied by the server, so a client can't show one name and pay another
alter table items add column payee_name text;
create function set_item_payee() returns trigger language plpgsql security definer set search_path = public as $$
begin select full_name into new.payee_name from profiles where id = new.payee_id; return new; end $$;
create trigger items_payee before insert on items for each row execute function set_item_payee();

-- Who may create items: approved lecturers (own courses, pay self or that course's rep);
-- students (pay self; a course only if they are its rep)
drop policy items_insert on items;
create policy items_insert on items for insert to authenticated with check (
  created_by = app_uid() and school_id = app_school() and (
    (app_role() = 'lecturer' and app_approved()
      and exists (select 1 from courses c where c.id = course_id and c.lecturer_id = app_uid())
      and (payee_id = created_by or exists (select 1 from course_reps r where r.course_id = items.course_id and r.student_id = payee_id)))
    or (app_role() = 'student' and payee_id = created_by
      and (course_id is null or exists (select 1 from course_reps r where r.course_id = items.course_id and r.student_id = app_uid())))));

-- After creation only the status may change. Price, payee and course are locked.
revoke update on items from authenticated;   grant update (status) on items to authenticated;
revoke update on courses from authenticated; grant update (title, level) on courses to authenticated;

-- Lecturers can see the students they appointed
create policy profiles_rep_read on profiles for select to authenticated
  using (id in (select student_id from course_reps where assigned_by = app_uid()));

-- Assign or replace a rep. When a rep is replaced or removed, their open items are closed
-- so money never keeps flowing to someone who is no longer the rep.
create function assign_course_rep(p_course uuid, p_email text) returns text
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
  return s.full_name;
end $$;

create function remove_course_rep(p_course uuid) returns void
language plpgsql security definer set search_path = public as $$
declare old_rep text;
begin
  if not exists (select 1 from courses where id = p_course and lecturer_id = app_uid()) then raise exception 'That is not your course.'; end if;
  select student_id into old_rep from course_reps where course_id = p_course;
  if old_rep is not null then
    update items set status = 'closed' where course_id = p_course and status = 'open' and payee_id = old_rep;
    delete from course_reps where course_id = p_course;
  end if;
end $$;
drop policy reps_remove on course_reps;
