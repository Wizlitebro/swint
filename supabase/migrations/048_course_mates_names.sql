create or replace function public.course_mates(p_course_id uuid)
returns table(full_name text)
language sql
stable
security definer
set search_path = public
as $$
  select p.full_name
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
  order by p.full_name;
$$;

revoke all on function public.course_mates(uuid) from public;
grant execute on function public.course_mates(uuid) to authenticated;
