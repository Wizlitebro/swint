update public.schools
set institution_type = 'polytechnic'
where short_name in (
  'YABATECH', 'FPI', 'KADPOLY', 'BIDAPOLY', 'FEDPOLYADO',
  'OKOPOLY', 'OFFAPOLY', 'EDEPOLY', 'AUCHIPOLY'
)
or name ilike '%polytechnic%'
or short_name = 'YABATECH'
or name ilike 'Yaba College of Technology';

update public.academic_cohorts cohort
set name = case
      when cohort.name ~* '^[[:space:]]*(level[[:space:]]*)?100([[:space:]]*level)?[[:space:]]*$' then
        case when exists (
          select 1 from public.academic_cohorts existing
          where existing.programme_id = cohort.programme_id
            and existing.name = 'ND I'
            and existing.id <> cohort.id
        ) then format('Legacy cohort %s (ND I equivalent)', cohort.id) else 'ND I' end
      when cohort.name ~* '^[[:space:]]*(level[[:space:]]*)?200([[:space:]]*level)?[[:space:]]*$' then
        case when exists (
          select 1 from public.academic_cohorts existing
          where existing.programme_id = cohort.programme_id
            and existing.name = 'ND II'
            and existing.id <> cohort.id
        ) then format('Legacy cohort %s (ND II equivalent)', cohort.id) else 'ND II' end
      when cohort.name ~* '^[[:space:]]*(level[[:space:]]*)?300([[:space:]]*level)?[[:space:]]*$' then
        case when exists (
          select 1 from public.academic_cohorts existing
          where existing.programme_id = cohort.programme_id
            and existing.name = 'HND I'
            and existing.id <> cohort.id
        ) then format('Legacy cohort %s (HND I equivalent)', cohort.id) else 'HND I' end
      when cohort.name ~* '^[[:space:]]*(level[[:space:]]*)?400([[:space:]]*level)?[[:space:]]*$' then
        case when exists (
          select 1 from public.academic_cohorts existing
          where existing.programme_id = cohort.programme_id
            and existing.name = 'HND II'
            and existing.id <> cohort.id
        ) then format('Legacy cohort %s (HND II equivalent)', cohort.id) else 'HND II' end
      else format('Polytechnic legacy cohort (%s)', cohort.id)
    end,
    active = case
      when cohort.name ~* '^[[:space:]]*(level[[:space:]]*)?500([[:space:]]*level)?[[:space:]]*$' then false
      else cohort.active
    end
from public.academic_programmes programme
join public.departments department on department.id = programme.department_id
join public.schools school on school.id = department.school_id
where cohort.programme_id = programme.id
  and school.institution_type = 'polytechnic'
  and cohort.name ~* '^[[:space:]]*(level[[:space:]]*)?(100|200|300|400|500)([[:space:]]*level)?[[:space:]]*$';

insert into public.academic_cohorts (programme_id, name, active)
select programme.id, cohort.name, true
from public.academic_programmes programme
join public.departments department on department.id = programme.department_id
join public.schools school on school.id = department.school_id
cross join unnest(array['ND I', 'ND II', 'HND I', 'HND II']) as cohort(name)
where school.institution_type = 'polytechnic'
on conflict (programme_id, name) do update set active = true;

update public.academic_programmes programme
set departmental_unit_id = null
from public.departments department
join public.schools school on school.id = department.school_id
where programme.department_id = department.id
  and school.institution_type = 'polytechnic'
  and programme.departmental_unit_id is not null;

update public.departmental_units unit
set active = false
from public.departments department
join public.schools school on school.id = department.school_id
where unit.department_id = department.id
  and school.institution_type = 'polytechnic'
  and unit.active;

create or replace function public.enforce_university_departmental_units()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  target_department_id uuid;
  target_institution_type text;
begin
  target_department_id := case when tg_op = 'DELETE' then old.department_id else new.department_id end;

  select school.institution_type into target_institution_type
  from public.departments department
  join public.schools school on school.id = department.school_id
  where department.id = target_department_id;

  if target_institution_type is distinct from 'university' then
    raise exception 'Departmental units are only available for universities.';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger departmental_units_university_only
before insert or update or delete on public.departmental_units
for each row execute function public.enforce_university_departmental_units();

create or replace function public.enforce_university_programme_departmental_unit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  target_institution_type text;
begin
  if new.departmental_unit_id is null then return new; end if;

  select school.institution_type into target_institution_type
  from public.departments department
  join public.schools school on school.id = department.school_id
  where department.id = new.department_id;

  if target_institution_type is distinct from 'university' then
    raise exception 'Programmes can only use departmental units at universities.';
  end if;

  return new;
end;
$$;

create trigger academic_programmes_departmental_unit_university_only
before insert or update on public.academic_programmes
for each row execute function public.enforce_university_programme_departmental_unit();

create or replace function public.prevent_polytechnic_university_level_names()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  target_institution_type text;
begin
  select school.institution_type into target_institution_type
  from public.academic_programmes programme
  join public.departments department on department.id = programme.department_id
  join public.schools school on school.id = department.school_id
  where programme.id = new.programme_id;

  if target_institution_type = 'polytechnic'
     and new.name ~* '^[[:space:]]*(level[[:space:]]*)?[1-5]00([[:space:]]*level)?[[:space:]]*$' then
    raise exception 'Use ND/HND cohorts for Polytechnic programmes, not University level names.';
  end if;

  return new;
end;
$$;

create trigger academic_cohorts_polytechnic_level_names
before insert or update on public.academic_cohorts
for each row execute function public.prevent_polytechnic_university_level_names();

drop policy if exists departmental_units_read on public.departmental_units;
create policy departmental_units_read on public.departmental_units
  for select to authenticated
  using (
    exists (
      select 1
      from public.departments department
      join public.schools school on school.id = department.school_id
      where department.id = departmental_units.department_id
        and school.institution_type = 'university'
        and (
          app_role() = 'super_admin'
          or school.id = app_school()
        )
    )
  );

drop policy if exists departmental_units_manage on public.departmental_units;
create policy departmental_units_manage on public.departmental_units
  for all to authenticated
  using (
    exists (
      select 1
      from public.departments department
      join public.schools school on school.id = department.school_id
      where department.id = departmental_units.department_id
        and school.institution_type = 'university'
        and (
          app_role() = 'super_admin'
          or (app_role() = 'lecturer' and app_approved() and school.id = app_school())
        )
    )
  )
  with check (
    exists (
      select 1
      from public.departments department
      join public.schools school on school.id = department.school_id
      where department.id = departmental_units.department_id
        and school.institution_type = 'university'
        and (
          app_role() = 'super_admin'
          or (app_role() = 'lecturer' and app_approved() and school.id = app_school())
        )
    )
  );

alter table public.schools alter column institution_type drop default;
