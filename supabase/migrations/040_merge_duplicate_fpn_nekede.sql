do $$
declare
  canonical_id uuid;
  duplicate_id uuid;
begin
  select id into canonical_id
  from public.schools
  where short_name = 'FEDPOLYNEK'
     or name ilike 'Federal Polytechnic, Nekede'
  order by case when short_name = 'FEDPOLYNEK' then 0 else 1 end
  limit 1;

  select id into duplicate_id
  from public.schools
  where short_name = 'FPNO'
     or name ilike 'Federal Polytechnic Nekede'
  limit 1;

  if canonical_id is null then
    select id into canonical_id
    from public.schools
    where short_name = 'FPNO'
       or name ilike 'Federal Polytechnic Nekede'
    limit 1;

    if canonical_id is not null then
      update public.schools
      set name = 'Federal Polytechnic, Nekede',
          short_name = 'FEDPOLYNEK'
      where id = canonical_id;
      duplicate_id := null;
    end if;
  elsif duplicate_id is not null and canonical_id <> duplicate_id then
    update public.profiles
    set school_id = canonical_id,
        academic_unit_id = null,
        department_id = null,
        programme_id = null,
        cohort_id = null
    where school_id = duplicate_id;

    update public.courses
    set school_id = canonical_id
    where school_id = duplicate_id;

    update public.items
    set school_id = canonical_id
    where school_id = duplicate_id;

    update public.payments
    set school_id = canonical_id
    where school_id = duplicate_id;

    update public.support_requests
    set school_id = canonical_id
    where school_id = duplicate_id;

    delete from public.academic_cohorts
    where programme_id in (
      select p.id
      from public.academic_programmes p
      join public.departments d on d.id = p.department_id
      where d.school_id = duplicate_id
    );

    delete from public.academic_programmes
    where department_id in (
      select d.id
      from public.departments d
      where d.school_id = duplicate_id
    );

    delete from public.departments
    where school_id = duplicate_id;

    delete from public.academic_units
    where school_id = duplicate_id;

    delete from public.schools
    where id = duplicate_id;
  end if;

  update public.schools
  set name = 'Federal Polytechnic, Nekede',
      short_name = 'FEDPOLYNEK',
      landing_featured = true,
      landing_logo_alt = 'Federal Polytechnic, Nekede',
      landing_sort_order = coalesce(landing_sort_order, 20)
  where id = canonical_id;
end $$;
