alter table public.profiles
  add column if not exists primary_role text;

update public.profiles
set primary_role = coalesce(nullif(btrim(previous_role), ''), role)
where primary_role is null;

update public.profiles profile
set available_roles = array(
  select distinct candidate
  from unnest(coalesce(profile.available_roles, '{}'::text[]) || array[profile.primary_role]::text[]) as roles(candidate)
  order by candidate
)
where not (profile.primary_role = any(coalesce(profile.available_roles, '{}'::text[])));

alter table public.profiles
  alter column primary_role set not null;

alter table public.profiles
  drop constraint if exists profiles_primary_role_check;

alter table public.profiles
  add constraint profiles_primary_role_check
  check (primary_role = any(array['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff', 'super_admin']::text[]));

create or replace function public.lock_profile_primary_role()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.primary_role := coalesce(nullif(btrim(new.primary_role), ''), new.role);
  else
    new.primary_role := coalesce(old.primary_role, new.primary_role, old.role, new.role);
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_lock_primary_role on public.profiles;
create trigger profiles_lock_primary_role
before insert or update on public.profiles
for each row execute function public.lock_profile_primary_role();
