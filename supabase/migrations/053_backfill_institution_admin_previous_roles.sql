update public.profiles
set previous_role = 'student'
where role = 'institution_admin'
  and previous_role is null
  and (
    nullif(btrim(coalesce(matric_number, '')), '') is not null
    or programme_id is not null
    or cohort_id is not null
  );

update public.profiles
set previous_role = 'lecturer'
where role = 'institution_admin'
  and previous_role is null
  and department_id is not null
  and matric_number is null
  and programme_id is null
  and cohort_id is null;

update public.profiles
set active_role = 'institution_admin'
where role = 'institution_admin'
  and active_role is null;
