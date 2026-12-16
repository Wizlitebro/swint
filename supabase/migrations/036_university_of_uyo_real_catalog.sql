-- University of Uyo real academic catalog.
-- Source basis: UNIUYO faculty pages and the university's public faculty listing.

update public.academic_units
set name = regexp_replace(name, '\s*\(Test Starter\)$', '', 'i');

update public.departments
set name = regexp_replace(name, '\s*\(Test Starter\)$', '', 'i');

update public.academic_programmes
set name = regexp_replace(name, '\s*\(Test Starter\)$', '', 'i');

update public.academic_cohorts
set name = regexp_replace(name, '\s*\(Test Starter\)$', '', 'i');

create or replace function public.seed_university_of_uyo_catalog()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uniuyo_id uuid;
  seed_unit_id uuid;
  seed_department_id uuid;
  seed_programme_id uuid;
  faculty_name text;
  department_name text;
  programme_name text;
  level_name text;
begin
  select id into uniuyo_id
  from public.schools
  where short_name = 'UNIUYO'
  limit 1;

  if uniuyo_id is null then
    raise exception 'UNIUYO school record was not found.';
  end if;

  for faculty_name in
    select name
    from (values
      ('Faculty of Agriculture'),
      ('Faculty of Arts'),
      ('Faculty of Basic Medical Sciences'),
      ('Faculty of Biological Sciences'),
      ('Faculty of Business Administration'),
      ('Faculty of Clinical Sciences'),
      ('Faculty of Communication and Media Studies'),
      ('Faculty of Computing'),
      ('Faculty of Education'),
      ('Faculty of Engineering'),
      ('Faculty of Environmental Studies'),
      ('Faculty of Law'),
      ('Faculty of Pharmacy'),
      ('Faculty of Physical Sciences'),
      ('Faculty of Science'),
      ('Faculty of Social Sciences'),
      ('Faculty of Vocational Education, Library and Information Science')
    ) as faculties(name)
  loop
    insert into public.academic_units (school_id, unit_type, name, active)
    values (uniuyo_id, 'faculty', faculty_name, true)
    on conflict (school_id, unit_type, name)
    do update set active = true;
  end loop;

  for faculty_name, department_name in
    select catalog.unit_name, catalog.department_name
    from (values
      ('Faculty of Agriculture', 'Agricultural Economics and Extension'),
      ('Faculty of Agriculture', 'Animal Science'),
      ('Faculty of Agriculture', 'Crop Science'),
      ('Faculty of Agriculture', 'Fisheries and Aquaculture'),
      ('Faculty of Agriculture', 'Food Science and Technology'),
      ('Faculty of Agriculture', 'Forestry and Wildlife'),
      ('Faculty of Agriculture', 'Home Economics'),
      ('Faculty of Agriculture', 'Soil Science'),
      ('Faculty of Arts', 'English and Literary Studies'),
      ('Faculty of Arts', 'Efik-Ibibio'),
      ('Faculty of Arts', 'French'),
      ('Faculty of Arts', 'History and International Studies'),
      ('Faculty of Arts', 'Linguistics and Nigerian Languages'),
      ('Faculty of Arts', 'Philosophy'),
      ('Faculty of Arts', 'Religious and Cultural Studies'),
      ('Faculty of Arts', 'Theatre Arts'),
      ('Faculty of Basic Medical Sciences', 'Anatomy'),
      ('Faculty of Basic Medical Sciences', 'Biochemistry'),
      ('Faculty of Basic Medical Sciences', 'Physiology'),
      ('Faculty of Biological Sciences', 'Botany'),
      ('Faculty of Biological Sciences', 'Microbiology'),
      ('Faculty of Biological Sciences', 'Zoology'),
      ('Faculty of Business Administration', 'Accounting'),
      ('Faculty of Business Administration', 'Banking and Finance'),
      ('Faculty of Business Administration', 'Business Management'),
      ('Faculty of Business Administration', 'Marketing'),
      ('Faculty of Clinical Sciences', 'Anaesthesia'),
      ('Faculty of Clinical Sciences', 'Child Health'),
      ('Faculty of Clinical Sciences', 'Community Medicine'),
      ('Faculty of Clinical Sciences', 'Internal Medicine'),
      ('Faculty of Clinical Sciences', 'Obstetrics and Gynaecology'),
      ('Faculty of Clinical Sciences', 'Radiology'),
      ('Faculty of Clinical Sciences', 'Surgery'),
      ('Faculty of Communication and Media Studies', 'Broadcasting'),
      ('Faculty of Communication and Media Studies', 'Journalism and Media Studies'),
      ('Faculty of Communication and Media Studies', 'Public Relations and Advertising'),
      ('Faculty of Computing', 'Computer Science'),
      ('Faculty of Computing', 'Cybersecurity'),
      ('Faculty of Computing', 'Information Technology'),
      ('Faculty of Computing', 'Software Engineering'),
      ('Faculty of Education', 'Arts Education'),
      ('Faculty of Education', 'Biology Education'),
      ('Faculty of Education', 'Business Education'),
      ('Faculty of Education', 'Chemistry Education'),
      ('Faculty of Education', 'Computer Education'),
      ('Faculty of Education', 'Educational Foundations'),
      ('Faculty of Education', 'Geography and Environmental Education'),
      ('Faculty of Education', 'Guidance and Counselling'),
      ('Faculty of Education', 'Health and Physical Education'),
      ('Faculty of Education', 'Library and Information Science'),
      ('Faculty of Education', 'Mathematics and Integrated Science Education'),
      ('Faculty of Education', 'Special Education'),
      ('Faculty of Education', 'Technical Education'),
      ('Faculty of Engineering', 'Agricultural and Food Engineering'),
      ('Faculty of Engineering', 'Chemical and Petroleum Engineering'),
      ('Faculty of Engineering', 'Civil Engineering'),
      ('Faculty of Engineering', 'Electrical/Electronics and Computer Engineering'),
      ('Faculty of Engineering', 'Mechanical Engineering'),
      ('Faculty of Environmental Studies', 'Architecture'),
      ('Faculty of Environmental Studies', 'Building'),
      ('Faculty of Environmental Studies', 'Estate Management'),
      ('Faculty of Environmental Studies', 'Fine and Industrial Arts'),
      ('Faculty of Environmental Studies', 'Geoinformatics and Surveying'),
      ('Faculty of Environmental Studies', 'Quantity Surveying'),
      ('Faculty of Environmental Studies', 'Urban and Regional Planning'),
      ('Faculty of Law', 'Law'),
      ('Faculty of Pharmacy', 'Pharmaceutical and Medicinal Chemistry'),
      ('Faculty of Pharmacy', 'Pharmaceutics and Pharmaceutical Technology'),
      ('Faculty of Pharmacy', 'Pharmacognosy and Traditional Medicine'),
      ('Faculty of Pharmacy', 'Pharmacology and Toxicology'),
      ('Faculty of Pharmacy', 'Clinical Pharmacy and Biopharmacy'),
      ('Faculty of Physical Sciences', 'Chemistry'),
      ('Faculty of Physical Sciences', 'Geology'),
      ('Faculty of Physical Sciences', 'Mathematics'),
      ('Faculty of Physical Sciences', 'Physics'),
      ('Faculty of Physical Sciences', 'Statistics'),
      ('Faculty of Science', 'Biochemistry'),
      ('Faculty of Science', 'Botany and Ecological Studies'),
      ('Faculty of Science', 'Chemistry'),
      ('Faculty of Science', 'Computer Science'),
      ('Faculty of Science', 'Microbiology'),
      ('Faculty of Science', 'Physics'),
      ('Faculty of Science', 'Statistics'),
      ('Faculty of Science', 'Zoology'),
      ('Faculty of Social Sciences', 'Economics'),
      ('Faculty of Social Sciences', 'Geography and Regional Planning'),
      ('Faculty of Social Sciences', 'Political Science and Public Administration'),
      ('Faculty of Social Sciences', 'Psychology'),
      ('Faculty of Social Sciences', 'Sociology and Anthropology'),
      ('Faculty of Vocational Education, Library and Information Science', 'Library and Information Science'),
      ('Faculty of Vocational Education, Library and Information Science', 'Vocational and Technical Education')
    ) as catalog(unit_name, department_name)
  loop
    select u.id into seed_unit_id
    from public.academic_units u
    where u.school_id = uniuyo_id and u.name = faculty_name;

    insert into public.departments (school_id, academic_unit_id, name, active)
    values (uniuyo_id, seed_unit_id, department_name, true)
    on conflict (academic_unit_id, name)
    do update set active = true
    returning id into seed_department_id;

    if seed_department_id is null then
      select d.id into seed_department_id
      from public.departments d
      where d.school_id = uniuyo_id
        and d.academic_unit_id = seed_unit_id
        and d.name = department_name;
    end if;

    if faculty_name = 'Faculty of Law' then
      programme_name := 'LL.B. Law';
    elsif faculty_name = 'Faculty of Engineering' then
      programme_name := 'B.Eng. ' || department_name;
    elsif faculty_name = 'Faculty of Architecture' or faculty_name = 'Faculty of Environmental Studies' and department_name = 'Architecture' then
      programme_name := 'B.Arch. Architecture';
    elsif faculty_name = 'Faculty of Pharmacy' then
      programme_name := 'B.Pharm. Pharmacy';
    elsif faculty_name = 'Faculty of Education' then
      programme_name := 'B.Ed./B.Sc.(Ed.) ' || department_name;
    else
      programme_name := 'B.Sc. ' || department_name;
    end if;

    insert into public.academic_programmes (department_id, name, active)
    values (seed_department_id, programme_name, true)
    on conflict (department_id, name)
    do update set active = true
    returning id into seed_programme_id;

    if seed_programme_id is null then
      select p.id into seed_programme_id
      from public.academic_programmes p
      where p.department_id = seed_department_id and p.name = programme_name;
    end if;

    if faculty_name in ('Faculty of Clinical Sciences') then
      for level_name in
        select levels.level_name
        from (values ('100 Level'), ('200 Level'), ('300 Level'), ('400 Level'), ('500 Level'), ('600 Level')) as levels(level_name)
      loop
        insert into public.academic_cohorts (programme_id, name, active)
        values (seed_programme_id, level_name, true)
        on conflict (programme_id, name) do update set active = true;
      end loop;
    elsif faculty_name = 'Faculty of Law' or faculty_name = 'Faculty of Pharmacy' then
      for level_name in
        select levels.level_name
        from (values ('100 Level'), ('200 Level'), ('300 Level'), ('400 Level'), ('500 Level')) as levels(level_name)
      loop
        insert into public.academic_cohorts (programme_id, name, active)
        values (seed_programme_id, level_name, true)
        on conflict (programme_id, name) do update set active = true;
      end loop;
    else
      for level_name in
        select levels.level_name
        from (values ('100 Level'), ('200 Level'), ('300 Level'), ('400 Level'), ('500 Level')) as levels(level_name)
      loop
        insert into public.academic_cohorts (programme_id, name, active)
        values (seed_programme_id, level_name, true)
        on conflict (programme_id, name) do update set active = true;
      end loop;
    end if;

    seed_department_id := null;
    seed_programme_id := null;
  end loop;
end $$;

select public.seed_university_of_uyo_catalog();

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
    'CU', 'YABATECH', 'FPI', 'KADPOLY', 'BIDAPOLY',
    'FEDPOLYADO', 'OKOPOLY', 'OFFAPOLY', 'EDEPOLY', 'AUCHIPOLY'
  ];
begin
  insert into public.academic_units (school_id, unit_type, name)
  select s.id,
         case when s.institution_type = 'university' then 'faculty' else 'school' end,
         unit_rows.unit_name
  from public.schools s
  cross join lateral unnest(
    case when s.institution_type = 'university' then university_units else polytechnic_units end
  ) as unit_rows(unit_name)
  where s.active and s.short_name = any(target_school_short_names)
  on conflict (school_id, unit_type, name) do nothing;

  insert into public.departments (school_id, academic_unit_id, name)
  select s.id, u.id, entries.department_name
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
      ('university', 'Social Sciences', 'Sociology')
  ) as entries(institution_type, unit_name, department_name)
  join public.schools s
    on s.institution_type = entries.institution_type
   and s.active
   and s.short_name = any(target_school_short_names)
  join public.academic_units u
    on u.school_id = s.id
   and u.name = entries.unit_name
  on conflict (academic_unit_id, name) do nothing;

  insert into public.academic_programmes (department_id, name)
  select d.id,
         case when s.institution_type = 'university' then 'B.Sc. ' else 'ND/HND ' end || d.name
  from public.departments d
  join public.academic_units u on u.id = d.academic_unit_id
  join public.schools s on s.id = d.school_id
  where s.short_name = any(target_school_short_names)
  on conflict (department_id, name) do nothing;

  insert into public.academic_cohorts (programme_id, name)
  select p.id, cohort_rows.name
  from public.academic_programmes p
  join public.departments d on d.id = p.department_id
  join public.academic_units u on u.id = d.academic_unit_id
  join public.schools s on s.id = d.school_id
  cross join lateral unnest(
    case when s.institution_type = 'university'
      then array['100 Level', '200 Level', '300 Level', '400 Level', '500 Level']
      else array['ND I', 'ND II', 'HND I', 'HND II']
    end
  ) as cohort_rows(name)
  where s.short_name = any(target_school_short_names)
  on conflict (programme_id, name) do nothing;

  perform public.seed_university_of_uyo_catalog();
end;
$$;
