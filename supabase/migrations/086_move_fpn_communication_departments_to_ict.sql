do $$
declare
  v_school_id uuid;
  v_ict_unit_id uuid;
  v_mass_communication_id uuid;
  v_library_department_id uuid;
  v_library_count integer;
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

  select id into strict v_mass_communication_id
  from public.departments
  where school_id = v_school_id
    and lower(btrim(name)) = 'mass communication';

  if exists (
    select 1
    from public.departments
    where academic_unit_id = v_ict_unit_id
      and lower(btrim(name)) = 'mass communication'
      and id <> v_mass_communication_id
  ) then
    raise exception 'A duplicate Mass Communication department already exists under ICT.';
  end if;

  if exists (
    select 1
    from public.profiles
    where department_id = v_mass_communication_id
  ) then
    raise exception 'Mass Communication has assigned profiles; review their academic-unit references before moving it.';
  end if;

  update public.departments
  set academic_unit_id = v_ict_unit_id
  where id = v_mass_communication_id
    and academic_unit_id <> v_ict_unit_id;

  select count(*) into v_library_count
  from public.departments
  where school_id = v_school_id
    and lower(btrim(name)) in ('library science', 'library and information science');

  if v_library_count > 1 then
    raise exception 'Multiple Library Science department entries exist at Federal Polytechnic, Nekede.';
  end if;

  select id into v_library_department_id
  from public.departments
  where school_id = v_school_id
    and lower(btrim(name)) in ('library science', 'library and information science')
  limit 1;

  if v_library_department_id is null then
    insert into public.departments (school_id, academic_unit_id, name)
    values (v_school_id, v_ict_unit_id, 'Library and Information Science');
  else
    if exists (
      select 1
      from public.profiles
      where department_id = v_library_department_id
    ) then
      raise exception 'Library Science has assigned profiles; review their academic-unit references before moving it.';
    end if;

    if exists (
      select 1
      from public.departments
      where academic_unit_id = v_ict_unit_id
        and lower(btrim(name)) = 'library and information science'
        and id <> v_library_department_id
    ) then
      raise exception 'A duplicate Library and Information Science department already exists under ICT.';
    end if;

    update public.departments
    set academic_unit_id = v_ict_unit_id,
        name = 'Library and Information Science',
        active = true
    where id = v_library_department_id;
  end if;
end
$$;
