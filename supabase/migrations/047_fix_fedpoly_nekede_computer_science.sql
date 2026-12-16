do $$
declare
  v_school_id uuid;
  v_ict_unit_id uuid;
  v_applied_unit_id uuid;
  v_correct_department_id uuid;
  v_duplicate_department_id uuid;
begin
  select id into strict v_school_id
  from public.schools
  where short_name = 'FEDPOLYNEK'
    and name = 'Federal Polytechnic, Nekede';

  select id into strict v_ict_unit_id
  from public.academic_units
  where school_id = v_school_id
    and unit_type = 'school'
    and name = 'Information and Communication Technology';

  select id into strict v_applied_unit_id
  from public.academic_units
  where school_id = v_school_id
    and unit_type = 'school'
    and name = 'School of Applied Sciences';

  select id into v_correct_department_id
  from public.departments
  where academic_unit_id = v_ict_unit_id
    and lower(btrim(name)) = 'computer science'
  order by active desc, name
  limit 1;

  if v_correct_department_id is null then
    insert into public.departments (school_id, academic_unit_id, name)
    values (v_school_id, v_ict_unit_id, 'Computer Science')
    on conflict (academic_unit_id, name) do nothing;
  elsif not exists (
    select 1
    from public.departments
    where academic_unit_id = v_ict_unit_id
      and name = 'Computer Science'
      and id <> v_correct_department_id
  ) then
    update public.departments
    set name = 'Computer Science'
    where id = v_correct_department_id
      and name <> 'Computer Science';
  end if;

  select id into v_duplicate_department_id
  from public.departments
  where academic_unit_id = v_applied_unit_id
    and lower(btrim(name)) = 'computer science'
  order by active desc, name
  limit 1;

  if v_duplicate_department_id is not null then
    if exists (
      select 1
      from public.profiles
      where department_id = v_duplicate_department_id
         or programme_id in (
           select id from public.academic_programmes
           where department_id = v_duplicate_department_id
         )
    ) or exists (
      select 1 from public.courses
      where department_id = v_duplicate_department_id
    ) or exists (
      select 1
      from public.items i
      join public.academic_programmes p on p.id = i.programme_id
      where p.department_id = v_duplicate_department_id
    ) then
      raise exception 'Cannot deactivate the duplicate Computer Science department while it has active profile, course, or item references.';
    end if;

    update public.academic_cohorts
    set active = false
    where programme_id in (
      select id from public.academic_programmes
      where department_id = v_duplicate_department_id
    );

    update public.academic_programmes
    set active = false
    where department_id = v_duplicate_department_id;

    update public.departments
    set active = false
    where id = v_duplicate_department_id;
  end if;
end
$$;
