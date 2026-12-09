-- Only approved lecturers may publish collection items. Students and course reps can pay and receive payments.
drop policy if exists items_insert on items;
create policy items_insert on items for insert to authenticated with check (
  created_by = app_uid()
  and school_id = app_school()
  and app_role() = 'lecturer'
  and app_approved()
  and exists (
    select 1 from courses c
    where c.id = items.course_id
      and c.lecturer_id = app_uid()
      and c.school_id = items.school_id
  )
  and (
    payee_id = created_by
    or exists (
      select 1 from course_reps r
      where r.course_id = items.course_id
        and r.student_id = items.payee_id
    )
  )
);
