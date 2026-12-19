do $$
declare
  v_school_id uuid;
  v_unit_id uuid;
  v_department_id uuid;
  v_nd2_programme_id uuid;
  v_hnd1_programme_id uuid;
  v_hnd2_programme_id uuid;
  v_hnd1_cohort_id uuid;
  v_hnd2_cohort_id uuid;
  v_unused_nd1_cohort_id uuid;
begin
  select id into strict v_school_id
  from public.schools
  where short_name = 'FEDPOLYNEK'
    and name = 'Federal Polytechnic, Nekede';

  select id into strict v_unit_id
  from public.academic_units
  where school_id = v_school_id
    and name = 'Information and Communication Technology';

  select id into strict v_department_id
  from public.departments
  where academic_unit_id = v_unit_id
    and lower(btrim(name)) = 'computer science'
    and active;

  select id into strict v_nd2_programme_id
  from public.academic_programmes
  where department_id = v_department_id and name = 'ND 2';

  select id into strict v_hnd1_programme_id
  from public.academic_programmes
  where department_id = v_department_id and name = 'HND 1';

  select id into strict v_hnd2_programme_id
  from public.academic_programmes
  where department_id = v_department_id and name = 'HND 2';

  select id into v_hnd1_cohort_id
  from public.academic_cohorts
  where programme_id = v_nd2_programme_id
    and name = 'HND 1 2026/2027'
    and not active;

  select id into v_hnd2_cohort_id
  from public.academic_cohorts
  where programme_id = v_nd2_programme_id
    and regexp_replace(btrim(name), '\s+', ' ', 'g') = 'HND II 2026/2027'
    and not active;

  select id into v_unused_nd1_cohort_id
  from public.academic_cohorts
  where programme_id = v_nd2_programme_id
    and name = 'ND 1 2026/2027'
    and not active;

  if v_hnd1_cohort_id is not null then
    if exists (select 1 from public.profiles where cohort_id = v_hnd1_cohort_id)
       or exists (select 1 from public.courses where cohort_id = v_hnd1_cohort_id)
       or exists (select 1 from public.items where cohort_id = v_hnd1_cohort_id)
       or exists (select 1 from public.general_course_rep_assignments where cohort_id = v_hnd1_cohort_id)
       or exists (select 1 from public.general_course_rep_invitations where cohort_id = v_hnd1_cohort_id)
       or exists (select 1 from public.student_cohort_transfers where from_cohort_id = v_hnd1_cohort_id or to_cohort_id = v_hnd1_cohort_id)
    then
      raise exception 'The unused HND 1 cohort unexpectedly has linked records.';
    end if;
    update public.academic_cohorts
    set programme_id = v_hnd1_programme_id,
        name = 'HND I 2026/2027',
        active = true
    where id = v_hnd1_cohort_id;
  else
    insert into public.academic_cohorts (programme_id, name, active)
    values (v_hnd1_programme_id, 'HND I 2026/2027', true)
    on conflict (programme_id, name) do update set active = true;
  end if;

  if v_hnd2_cohort_id is not null then
    if exists (select 1 from public.profiles where cohort_id = v_hnd2_cohort_id)
       or exists (select 1 from public.courses where cohort_id = v_hnd2_cohort_id)
       or exists (select 1 from public.items where cohort_id = v_hnd2_cohort_id)
       or exists (select 1 from public.general_course_rep_assignments where cohort_id = v_hnd2_cohort_id)
       or exists (select 1 from public.general_course_rep_invitations where cohort_id = v_hnd2_cohort_id)
       or exists (select 1 from public.student_cohort_transfers where from_cohort_id = v_hnd2_cohort_id or to_cohort_id = v_hnd2_cohort_id)
    then
      raise exception 'The unused HND 2 cohort unexpectedly has linked records.';
    end if;
    update public.academic_cohorts
    set programme_id = v_hnd2_programme_id,
        name = 'HND II 2026/2027',
        active = true
    where id = v_hnd2_cohort_id;
  else
    insert into public.academic_cohorts (programme_id, name, active)
    values (v_hnd2_programme_id, 'HND II 2026/2027', true)
    on conflict (programme_id, name) do update set active = true;
  end if;

  if v_unused_nd1_cohort_id is not null then
    if exists (select 1 from public.profiles where cohort_id = v_unused_nd1_cohort_id)
       or exists (select 1 from public.courses where cohort_id = v_unused_nd1_cohort_id)
       or exists (select 1 from public.items where cohort_id = v_unused_nd1_cohort_id)
       or exists (select 1 from public.general_course_rep_assignments where cohort_id = v_unused_nd1_cohort_id)
       or exists (select 1 from public.general_course_rep_invitations where cohort_id = v_unused_nd1_cohort_id)
       or exists (select 1 from public.student_cohort_transfers where from_cohort_id = v_unused_nd1_cohort_id or to_cohort_id = v_unused_nd1_cohort_id)
    then
      raise exception 'The duplicate inactive ND 1 cohort unexpectedly has linked records.';
    end if;
    delete from public.academic_cohorts where id = v_unused_nd1_cohort_id;
  end if;
end;
$$;
