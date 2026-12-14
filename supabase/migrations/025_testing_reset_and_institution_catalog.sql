alter table public.schools
  add column institution_type text not null default 'university'
  check (institution_type in ('university', 'polytechnic'));

insert into public.schools (name, short_name, state, institution_type)
values
  ('University of Lagos', 'UNILAG', 'Lagos', 'university'),
  ('University of Ibadan', 'UI', 'Oyo', 'university'),
  ('Obafemi Awolowo University', 'OAU', 'Osun', 'university'),
  ('University of Nigeria, Nsukka', 'UNN', 'Enugu', 'university'),
  ('Ahmadu Bello University', 'ABU', 'Kaduna', 'university'),
  ('University of Benin', 'UNIBEN', 'Edo', 'university'),
  ('University of Port Harcourt', 'UNIPORT', 'Rivers', 'university'),
  ('University of Jos', 'UNIJOS', 'Plateau', 'university'),
  ('University of Ilorin', 'UNILORIN', 'Kwara', 'university'),
  ('University of Calabar', 'UNICAL', 'Cross River', 'university'),
  ('Federal University of Technology, Akure', 'FUTA', 'Ondo', 'university'),
  ('Nnamdi Azikiwe University', 'UNIZIK', 'Anambra', 'university'),
  ('Lagos State University', 'LASU', 'Lagos', 'university'),
  ('University of Abuja', 'UNIABUJA', 'FCT', 'university'),
  ('Bayero University Kano', 'BUK', 'Kano', 'university'),
  ('Federal University of Technology, Minna', 'FUTMINNA', 'Niger', 'university'),
  ('University of Uyo', 'UNIUYO', 'Akwa Ibom', 'university'),
  ('Ekiti State University', 'EKSU', 'Ekiti', 'university'),
  ('Osun State University', 'UNIOSUN', 'Osun', 'university'),
  ('Covenant University', 'CU', 'Ogun', 'university'),
  ('Federal Polytechnic Nekede', 'FPNO', 'Imo', 'polytechnic'),
  ('Yaba College of Technology', 'YABATECH', 'Lagos', 'polytechnic'),
  ('Federal Polytechnic Ilaro', 'FPI', 'Ogun', 'polytechnic'),
  ('Kaduna Polytechnic', 'KADPOLY', 'Kaduna', 'polytechnic'),
  ('Federal Polytechnic Bida', 'BIDAPOLY', 'Niger', 'polytechnic'),
  ('Federal Polytechnic Ado-Ekiti', 'FEDPOLYADO', 'Ekiti', 'polytechnic'),
  ('Federal Polytechnic Oko', 'OKOPOLY', 'Anambra', 'polytechnic'),
  ('Federal Polytechnic Offa', 'OFFAPOLY', 'Kwara', 'polytechnic'),
  ('Federal Polytechnic Ede', 'EDEPOLY', 'Osun', 'polytechnic'),
  ('Auchi Polytechnic', 'AUCHIPOLY', 'Edo', 'polytechnic')
on conflict (name) do update
set short_name = excluded.short_name,
    state = excluded.state,
    institution_type = excluded.institution_type,
    active = true;

create or replace function public.restore_testing_academic_catalog()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  university_units text[] := array[
    'Agriculture', 'Arts', 'Education', 'Engineering',
    'Environmental Sciences', 'Law', 'Management Sciences',
    'Medicine and Health Sciences', 'Natural and Applied Sciences',
    'Social Sciences'
  ];
  polytechnic_units text[] := array[
    'Agricultural Technology', 'Applied Sciences',
    'Business and Management Studies', 'Engineering Technology',
    'Environmental Design and Technology', 'Financial Studies',
    'Information and Communication Technology'
  ];
  target_school_short_names text[] := array[
    'UNILAG', 'UI', 'OAU', 'UNN', 'ABU', 'UNIBEN', 'UNIPORT',
    'UNIJOS', 'UNILORIN', 'UNICAL', 'FUTA', 'UNIZIK', 'LASU',
    'UNIABUJA', 'BUK', 'FUTMINNA', 'UNIUYO', 'EKSU', 'UNIOSUN',
    'CU', 'FPNO', 'YABATECH', 'FPI', 'KADPOLY', 'BIDAPOLY',
    'FEDPOLYADO', 'OKOPOLY', 'OFFAPOLY', 'EDEPOLY', 'AUCHIPOLY'
  ];
begin
  insert into public.academic_units (school_id, unit_type, name)
  select s.id,
         case when s.institution_type = 'university' then 'faculty' else 'school' end,
         unit_rows.unit_name || ' (Test Starter)'
  from public.schools s
  cross join lateral unnest(
    case when s.institution_type = 'university' then university_units else polytechnic_units end
  ) as unit_rows(unit_name)
  where s.active and s.short_name = any(target_school_short_names)
  on conflict (school_id, unit_type, name) do nothing;

  insert into public.departments (school_id, academic_unit_id, name)
  select s.id, u.id, entries.department_name || ' (Test Starter)'
  from (values
      ('university', 'Agriculture', 'Agricultural Economics'),
      ('university', 'Agriculture', 'Animal Science'),
      ('university', 'Agriculture', 'Crop Science'),
      ('university', 'Agriculture', 'Soil Science'),
      ('university', 'Arts', 'English and Literary Studies'),
      ('university', 'Arts', 'History and International Studies'),
      ('university', 'Arts', 'Linguistics'),
      ('university', 'Arts', 'Theatre Arts'),
      ('university', 'Education', 'Arts Education'),
      ('university', 'Education', 'Educational Foundations'),
      ('university', 'Education', 'Guidance and Counselling'),
      ('university', 'Education', 'Science Education'),
      ('university', 'Engineering', 'Civil Engineering'),
      ('university', 'Engineering', 'Electrical and Electronics Engineering'),
      ('university', 'Engineering', 'Mechanical Engineering'),
      ('university', 'Engineering', 'Computer Engineering'),
      ('university', 'Environmental Sciences', 'Architecture'),
      ('university', 'Environmental Sciences', 'Estate Management'),
      ('university', 'Environmental Sciences', 'Quantity Surveying'),
      ('university', 'Environmental Sciences', 'Urban and Regional Planning'),
      ('university', 'Law', 'Common Law'),
      ('university', 'Law', 'Public and International Law'),
      ('university', 'Management Sciences', 'Accounting'),
      ('university', 'Management Sciences', 'Business Administration'),
      ('university', 'Management Sciences', 'Finance'),
      ('university', 'Management Sciences', 'Marketing'),
      ('university', 'Medicine and Health Sciences', 'Medical Laboratory Science'),
      ('university', 'Medicine and Health Sciences', 'Nursing Science'),
      ('university', 'Medicine and Health Sciences', 'Public Health'),
      ('university', 'Medicine and Health Sciences', 'Anatomy'),
      ('university', 'Natural and Applied Sciences', 'Computer Science'),
      ('university', 'Natural and Applied Sciences', 'Mathematics'),
      ('university', 'Natural and Applied Sciences', 'Microbiology'),
      ('university', 'Natural and Applied Sciences', 'Physics'),
      ('university', 'Social Sciences', 'Economics'),
      ('university', 'Social Sciences', 'Political Science'),
      ('university', 'Social Sciences', 'Psychology'),
      ('university', 'Social Sciences', 'Sociology'),
      ('polytechnic', 'Agricultural Technology', 'Agricultural Technology'),
      ('polytechnic', 'Agricultural Technology', 'Animal Health and Production'),
      ('polytechnic', 'Agricultural Technology', 'Food Technology'),
      ('polytechnic', 'Applied Sciences', 'Computer Science'),
      ('polytechnic', 'Applied Sciences', 'Science Laboratory Technology'),
      ('polytechnic', 'Applied Sciences', 'Statistics'),
      ('polytechnic', 'Business and Management Studies', 'Business Administration'),
      ('polytechnic', 'Business and Management Studies', 'Marketing'),
      ('polytechnic', 'Business and Management Studies', 'Public Administration'),
      ('polytechnic', 'Engineering Technology', 'Civil Engineering Technology'),
      ('polytechnic', 'Engineering Technology', 'Electrical and Electronics Engineering'),
      ('polytechnic', 'Engineering Technology', 'Mechanical Engineering Technology'),
      ('polytechnic', 'Environmental Design and Technology', 'Architectural Technology'),
      ('polytechnic', 'Environmental Design and Technology', 'Building Technology'),
      ('polytechnic', 'Environmental Design and Technology', 'Quantity Surveying'),
      ('polytechnic', 'Financial Studies', 'Accountancy'),
      ('polytechnic', 'Financial Studies', 'Banking and Finance'),
      ('polytechnic', 'Financial Studies', 'Insurance'),
      ('polytechnic', 'Information and Communication Technology', 'Computer Science'),
      ('polytechnic', 'Information and Communication Technology', 'Library and Information Science'),
      ('polytechnic', 'Information and Communication Technology', 'Office Technology Management')
  ) as entries(institution_type, unit_name, department_name)
  join public.schools s
    on s.institution_type = entries.institution_type
   and s.active
   and s.short_name = any(target_school_short_names)
  join public.academic_units u
    on u.school_id = s.id
   and u.name = entries.unit_name || ' (Test Starter)'
  on conflict (academic_unit_id, name) do nothing;

  insert into public.academic_programmes (department_id, name)
  select d.id,
         case when s.institution_type = 'university' then 'B.Sc. ' else 'ND/HND ' end
         || left(d.name, length(d.name) - length(' (Test Starter)'))
         || ' (Test Starter)'
  from public.departments d
  join public.academic_units u on u.id = d.academic_unit_id
  join public.schools s on s.id = d.school_id
  where d.name like '% (Test Starter)'
    and u.name like '% (Test Starter)'
    and s.short_name = any(target_school_short_names)
  on conflict (department_id, name) do nothing;

  insert into public.academic_cohorts (programme_id, name)
  select p.id, cohort_rows.name || ' (Test Starter)'
  from public.academic_programmes p
  join public.departments d on d.id = p.department_id
  join public.schools s on s.id = d.school_id
  cross join lateral unnest(
    case when s.institution_type = 'university'
      then array['100 Level', '200 Level', '300 Level', '400 Level', '500 Level']
      else array['ND I', 'ND II', 'HND I', 'HND II']
    end
  ) as cohort_rows(name)
  where p.name like '% (Test Starter)'
    and s.short_name = any(target_school_short_names)
  on conflict (programme_id, name) do nothing;
end;
$$;

revoke all on function public.restore_testing_academic_catalog() from public, anon, authenticated;

select public.restore_testing_academic_catalog();

create or replace function public.admin_reset_testing_data(p_admin_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target record;
  profile_count integer;
  payment_count integer;
  item_count integer;
  course_count integer;
  support_count integer;
  webhook_count integer;
begin
  if p_admin_id is null or not exists (
    select 1 from public.profiles
    where id = p_admin_id and role = 'super_admin' and disabled_at is null
  ) then
    raise exception 'Only an active Super Admin can reset test data.';
  end if;

  select count(*)::integer into profile_count
  from public.profiles where role <> 'super_admin';

  delete from public.payments;
  get diagnostics payment_count = row_count;

  delete from public.webhook_events;
  get diagnostics webhook_count = row_count;

  delete from public.receipt_shares;
  delete from public.course_rep_invitations;
  delete from public.institution_admin_invitations;

  for target in
    select id from public.profiles where role in ('student', 'lecturer')
  loop
    perform public.admin_permanently_delete_account(target.id);
  end loop;

  delete from public.profiles where role = 'institution_admin';
  delete from public.support_requests;
  get diagnostics support_count = row_count;
  delete from public.course_reps;
  delete from public.enrollments;
  delete from public.payout_accounts;

  delete from public.items;
  get diagnostics item_count = row_count;
  delete from public.courses;
  get diagnostics course_count = row_count;

  delete from public.academic_cohorts;
  delete from public.academic_programmes;
  delete from public.departments;
  delete from public.academic_units;

  perform public.restore_testing_academic_catalog();

  return jsonb_build_object(
    'profiles_deleted', profile_count,
    'payments_deleted', payment_count,
    'items_deleted', item_count,
    'courses_deleted', course_count,
    'webhook_events_deleted', webhook_count,
    'support_requests_deleted', support_count,
    'catalog_restored', true
  );
end;
$$;

revoke all on function public.admin_reset_testing_data(text) from public, anon, authenticated;
grant execute on function public.admin_reset_testing_data(text) to service_role;
