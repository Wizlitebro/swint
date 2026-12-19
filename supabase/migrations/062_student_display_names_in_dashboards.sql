create or replace function public.lecturer_paid_student_profiles(p_item_id uuid default null)
returns table(item_id uuid, payer_id text, student_name text, matric_number text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select pay.item_id,
         student.id,
         coalesce(nullif(btrim(student.display_name), ''), student.full_name),
         student.matric_number
  from public.payments pay
  join public.items i on i.id = pay.item_id
  join public.profiles student on student.id = pay.payer_id
  where app_role() = 'lecturer'
    and app_approved()
    and i.created_by = app_uid()
    and i.school_id = app_school()
    and student.role = 'student'
    and student.school_id = app_school()
    and pay.status = 'success'
    and (p_item_id is null or i.id = p_item_id)
$$;

revoke all on function public.lecturer_paid_student_profiles(uuid) from public, anon;
grant execute on function public.lecturer_paid_student_profiles(uuid) to authenticated;

create or replace function public.course_mates(p_course_id uuid)
returns table(full_name text)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(btrim(p.display_name), ''), p.full_name)
  from public.enrollments e
  join public.profiles p on p.id = e.student_id
  where e.course_id = p_course_id
    and p.role = 'student'
    and e.student_id <> public.app_uid()
    and exists (
      select 1
      from public.enrollments mine
      where mine.course_id = p_course_id
        and mine.student_id = public.app_uid()
    )
  order by coalesce(nullif(btrim(p.display_name), ''), p.full_name);
$$;

revoke all on function public.course_mates(uuid) from public;
grant execute on function public.course_mates(uuid) to authenticated;
