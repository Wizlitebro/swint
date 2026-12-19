do $$
declare
  v_school_id uuid;
  v_applied_unit_id uuid;
  v_duplicate_department_id uuid;
begin
  select id into v_school_id
  from public.schools
  where short_name = 'FEDPOLYNEK'
    and name = 'Federal Polytechnic, Nekede';

  select id into v_applied_unit_id
  from public.academic_units
  where school_id = v_school_id
    and unit_type = 'school'
    and name = 'School of Applied Sciences';

  select id into v_duplicate_department_id
  from public.departments
  where school_id = v_school_id
    and academic_unit_id = v_applied_unit_id
    and lower(btrim(name)) = 'computer science'
    and active = false;

  if v_duplicate_department_id is null then
    return;
  end if;

  if exists (select 1 from public.profiles where department_id = v_duplicate_department_id)
     or exists (select 1 from public.profiles where programme_id in (
       select id from public.academic_programmes where department_id = v_duplicate_department_id
     ))
     or exists (select 1 from public.courses where department_id = v_duplicate_department_id)
     or exists (select 1 from public.items i
       join public.academic_programmes p on p.id = i.programme_id
       where p.department_id = v_duplicate_department_id)
  then
    return;
  end if;

  delete from public.academic_cohorts
  where programme_id in (
    select id from public.academic_programmes
    where department_id = v_duplicate_department_id
  );

  delete from public.academic_programmes
  where department_id = v_duplicate_department_id;

  delete from public.departments
  where id = v_duplicate_department_id;
end;
$$;
