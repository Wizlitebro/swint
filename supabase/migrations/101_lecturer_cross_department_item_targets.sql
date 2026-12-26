create or replace function public.set_item_academic_target()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_course public.courses%rowtype;
begin
  if new.course_id is null then
    if new.programme_id is null and new.cohort_id is null then
      return new;
    end if;
    if new.programme_id is null or new.cohort_id is null then
      raise exception 'Choose both a programme and class/cohort for this item.';
    end if;
    if not exists (
      select 1
      from public.academic_programmes programme
      join public.departments department on department.id = programme.department_id
      join public.academic_units unit on unit.id = department.academic_unit_id
      join public.schools school on school.id = department.school_id
      join public.academic_cohorts cohort
        on cohort.programme_id = programme.id
       and cohort.id = new.cohort_id
      where programme.id = new.programme_id
        and department.school_id = new.school_id
        and programme.active
        and department.active
        and unit.active
        and school.active
        and cohort.active
    ) then
      raise exception 'Choose an active class/cohort at this institution.';
    end if;
    return new;
  end if;

  select * into target_course
  from public.courses
  where id = new.course_id
  for share;
  if not found or target_course.school_id <> new.school_id
     or target_course.programme_id is null or target_course.cohort_id is null then
    raise exception 'Set this course programme and class/cohort before publishing a payment item.';
  end if;
  if not exists (
    select 1
    from public.academic_programmes programme
    join public.academic_cohorts cohort on cohort.programme_id = programme.id
    where programme.id = target_course.programme_id
      and programme.department_id = target_course.department_id
      and cohort.id = target_course.cohort_id
      and programme.active
      and cohort.active
  ) then
    raise exception 'The course programme or class/cohort is no longer active.';
  end if;

  new.programme_id := target_course.programme_id;
  new.cohort_id := target_course.cohort_id;
  return new;
end;
$$;

drop trigger if exists items_set_academic_target on public.items;
create trigger items_set_academic_target
before insert on public.items
for each row execute function public.set_item_academic_target();

create trigger items_validate_academic_target_update
before update of course_id, programme_id, cohort_id on public.items
for each row execute function public.set_item_academic_target();

drop policy if exists items_insert on public.items;
create policy items_insert on public.items for insert to authenticated with check (
  created_by = app_uid()
  and school_id = app_school()
  and (
    (
      app_role() = 'lecturer'
      and app_approved()
      and rep_approval_status is null
      and (
        (
          course_id is not null
          and exists (
            select 1 from public.courses course
            where course.id = items.course_id
              and course.lecturer_id = app_uid()
              and course.school_id = items.school_id
              and course.programme_id is not null
              and course.cohort_id is not null
              and items.programme_id = course.programme_id
              and items.cohort_id = course.cohort_id
          )
          and (
            payee_id = created_by
            or exists (
              select 1 from public.course_reps rep
              where rep.course_id = items.course_id
                and rep.student_id = items.payee_id
            )
          )
        )
        or (
          course_id is null
          and programme_id is not null
          and cohort_id is not null
          and payee_id = created_by
          and exists (
            select 1
            from public.academic_programmes programme
            join public.departments department on department.id = programme.department_id
            join public.academic_units unit on unit.id = department.academic_unit_id
            join public.schools school on school.id = department.school_id
            join public.academic_cohorts cohort
              on cohort.programme_id = programme.id
             and cohort.id = items.cohort_id
            where programme.id = items.programme_id
              and department.school_id = items.school_id
              and programme.active
              and department.active
              and unit.active
              and school.active
              and cohort.active
          )
        )
      )
    )
    or (
      app_role() = 'student'
      and payee_id = app_uid()
      and title = 'Departmental dues'
      and description is not null
      and length(btrim(description)) between 10 and 500
      and amount_kobo >= 10000
      and (deadline is null or deadline > now())
      and cardinality(image_urls) = 0
      and providers = array['paystack']::text[]
      and status = 'closed'
      and rep_approval_status = 'pending'
      and rep_reviewed_by is null
      and rep_reviewed_at is null
      and rep_review_note is null
      and course_id is not null
      and exists (
        select 1
        from public.course_reps rep_assignment
        join public.courses course on course.id = rep_assignment.course_id
        join public.profiles rep on rep.id = rep_assignment.student_id
        where rep_assignment.course_id = items.course_id
          and rep_assignment.student_id = app_uid()
          and course.school_id = app_school()
          and course.programme_id = items.programme_id
          and course.cohort_id = items.cohort_id
          and rep.school_id = course.school_id
          and rep.programme_id = course.programme_id
          and rep.cohort_id = course.cohort_id
      )
    )
  )
);
