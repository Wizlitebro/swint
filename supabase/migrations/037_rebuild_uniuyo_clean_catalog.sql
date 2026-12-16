-- Remove generic/test academic rows and rebuild a clean UNIUYO-only catalog.

do $$
declare uniuyo_id uuid;
begin
  select id into uniuyo_id
  from public.schools
  where short_name = 'UNIUYO'
  limit 1;

  if uniuyo_id is null then
    raise exception 'UNIUYO school record was not found.';
  end if;

  update public.profiles
  set academic_unit_id = null,
      department_id = null,
      programme_id = null,
      cohort_id = null
  where school_id = uniuyo_id;

  update public.courses
  set programme_id = null,
      cohort_id = null
  where school_id = uniuyo_id;

  update public.items
  set programme_id = null,
      cohort_id = null
  where school_id = uniuyo_id;

  delete from public.academic_cohorts
  where programme_id in (
    select p.id
    from public.academic_programmes p
    join public.departments d on d.id = p.department_id
    where d.school_id = uniuyo_id
  );

  delete from public.academic_programmes
  where department_id in (
    select d.id
    from public.departments d
    where d.school_id = uniuyo_id
  );

  delete from public.departments
  where school_id = uniuyo_id;

  delete from public.academic_units
  where school_id = uniuyo_id;
end $$;

select public.seed_university_of_uyo_catalog();
