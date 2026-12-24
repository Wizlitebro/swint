create or replace function public.lecturer_course_enrollment_roster(p_course_id uuid default null)
returns table(
  course_id uuid,
  student_id text,
  student_name text,
  matric_number text,
  enrolled_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.course_id,
         student.id,
         coalesce(nullif(btrim(student.display_name), ''), student.full_name),
         student.matric_number,
         e.created_at
  from public.enrollments e
  join public.courses c on c.id = e.course_id
  join public.profiles student on student.id = e.student_id
  where app_role() = 'lecturer'
    and app_approved()
    and c.lecturer_id = app_uid()
    and c.school_id = app_school()
    and (p_course_id is null or c.id = p_course_id)
    and student.role = 'student'
    and student.school_id = c.school_id
  order by c.code, coalesce(nullif(btrim(student.display_name), ''), student.full_name);
$$;

revoke all on function public.lecturer_course_enrollment_roster(uuid) from public, anon;
grant execute on function public.lecturer_course_enrollment_roster(uuid) to authenticated;
