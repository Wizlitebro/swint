alter table public.profiles
  add column if not exists available_roles text[] not null default '{}';

update public.profiles profile
set available_roles = array(
  select distinct candidate
  from unnest(array_remove(array[profile.role, profile.previous_role, profile.active_role]::text[], null)) as roles(candidate)
  where candidate = any(array['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff', 'super_admin']::text[])
  order by candidate
)
where cardinality(profile.available_roles) = 0;

update public.profiles profile
set available_roles = array(
  select distinct candidate
  from unnest(profile.available_roles || array['student']::text[]) as roles(candidate)
  order by candidate
)
where profile.matric_number is not null
  or exists (select 1 from public.enrollments enrollment where enrollment.student_id = profile.id)
  or exists (select 1 from public.course_reps rep where rep.student_id = profile.id)
  or exists (select 1 from public.student_cohort_transfers transfer where transfer.student_id = profile.id);

update public.profiles profile
set available_roles = array(
  select distinct candidate
  from unnest(profile.available_roles || array['lecturer']::text[]) as roles(candidate)
  order by candidate
)
where exists (select 1 from public.courses course where course.lecturer_id = profile.id);

update public.profiles profile
set available_roles = array(
  select distinct candidate
  from unnest(profile.available_roles || array['institution_admin']::text[]) as roles(candidate)
  order by candidate
)
where exists (
  select 1 from public.institution_admin_invitations invitation
  where invitation.accepted_by = profile.id
);

update public.profiles profile
set available_roles = array(
  select distinct candidate
  from unnest(profile.available_roles || array['general_course_rep']::text[]) as roles(candidate)
  order by candidate
)
where exists (
  select 1 from public.general_course_rep_assignments assignment
  where assignment.rep_id = profile.id
);

alter table public.profiles drop constraint if exists profiles_available_roles_check;
alter table public.profiles add constraint profiles_available_roles_check
  check (available_roles <@ array['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff', 'super_admin']::text[]);

create or replace function public.switch_my_role(p_role text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_profile public.profiles%rowtype;
begin
  select * into current_profile from public.profiles where id = app_uid();
  if not found or current_profile.disabled_at is not null then
    raise exception 'This account cannot switch roles.';
  end if;
  if p_role not in ('institution_admin', 'general_course_rep', 'student', 'lecturer', 'non_academic_staff') then
    raise exception 'Choose a supported role.';
  end if;
  if not (p_role = any(current_profile.available_roles)) then
    raise exception 'That role is not available for this account.';
  end if;
  update public.profiles set active_role = p_role where id = app_uid();
end;
$$;
revoke all on function public.switch_my_role(text) from public, anon;
grant execute on function public.switch_my_role(text) to authenticated;

create or replace function public.accept_institution_admin_invitation(
  p_token_hash text,
  p_profile_id text,
  p_email text,
  p_full_name text
) returns table(school_id uuid, school_name text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  invitation public.institution_admin_invitations%rowtype;
  selected_school public.schools%rowtype;
  existing_profile public.profiles%rowtype;
  previous text;
begin
  select * into invitation from public.institution_admin_invitations where token_hash = p_token_hash for update;
  if not found or invitation.revoked_at is not null or invitation.accepted_at is not null or invitation.expires_at <= now() then
    raise exception 'This invitation has expired or has already been used.';
  end if;
  if invitation.email <> lower(btrim(p_email)) then
    raise exception 'Sign in with the email address this invitation was sent to.';
  end if;
  select * into existing_profile from public.profiles where id = p_profile_id;
  if found then
    if lower(existing_profile.email) <> lower(btrim(p_email)) then
      raise exception 'This signed-in account does not match the invitation email.';
    end if;
    if existing_profile.role = 'super_admin' then
      raise exception 'A Super Admin account cannot be changed through this invitation.';
    end if;
    previous := case
      when existing_profile.role in ('student', 'lecturer', 'general_course_rep', 'non_academic_staff')
        then existing_profile.role
      else null
    end;
  else
    if exists (select 1 from public.profiles where lower(email) = lower(btrim(p_email)) and id <> p_profile_id) then
      raise exception 'This email belongs to a different Swint account.';
    end if;
  end if;
  select * into selected_school from public.schools where id = invitation.school_id and active for share;
  if not found then raise exception 'This institution is no longer active.'; end if;
  if existing_profile.id is not null then
    update public.profiles
    set email = lower(btrim(p_email)),
        full_name = btrim(p_full_name),
        role = 'institution_admin',
        previous_role = previous,
        active_role = 'institution_admin',
        available_roles = array(
          select distinct candidate
          from unnest(
            coalesce(existing_profile.available_roles, '{}'::text[])
            || array_remove(array[existing_profile.role, existing_profile.previous_role, existing_profile.active_role, 'institution_admin']::text[], null)
          ) as roles(candidate)
          where candidate = any(array['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff']::text[])
          order by candidate
        ),
        school_id = selected_school.id,
        approved = true,
        disabled_at = null
    where id = p_profile_id;
  else
    insert into public.profiles(id, email, full_name, role, previous_role, active_role, available_roles, school_id, approved)
    values(p_profile_id, lower(btrim(p_email)), btrim(p_full_name), 'institution_admin', null, 'institution_admin',
      array['institution_admin']::text[], selected_school.id, true);
  end if;
  update public.institution_admin_invitations set accepted_at = now(), accepted_by = p_profile_id where id = invitation.id;
  return query select selected_school.id, selected_school.name;
end;
$$;
revoke all on function public.accept_institution_admin_invitation(text, text, text, text) from public, anon, authenticated;
grant execute on function public.accept_institution_admin_invitation(text, text, text, text) to service_role;

create or replace function public.accept_general_course_rep_invitation(
  p_token_hash text,
  p_profile_id text,
  p_email text,
  p_full_name text
) returns table(school_id uuid, department_id uuid, programme_id uuid, cohort_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  invitation public.general_course_rep_invitations%rowtype;
  existing_profile public.profiles%rowtype;
  previous text;
begin
  select * into invitation from public.general_course_rep_invitations where token_hash = p_token_hash for update;
  if not found or invitation.revoked_at is not null or invitation.accepted_at is not null or invitation.expires_at <= now() then
    raise exception 'This invitation has expired or has already been used.';
  end if;
  if invitation.email <> lower(btrim(p_email)) then
    raise exception 'Sign in with the email address this invitation was sent to.';
  end if;

  select * into existing_profile from public.profiles where id = p_profile_id;
  if found then
    if lower(existing_profile.email) <> lower(btrim(p_email)) then
      raise exception 'This signed-in account does not match the invitation email.';
    end if;
    if existing_profile.role = 'super_admin' then
      raise exception 'A Super Admin account cannot be changed through this invitation.';
    end if;
    previous := case
      when existing_profile.role in ('student', 'lecturer', 'institution_admin', 'non_academic_staff')
        then existing_profile.role
      else null
    end;
  else
    if exists (select 1 from public.profiles where lower(email) = lower(btrim(p_email)) and id <> p_profile_id) then
      raise exception 'This email belongs to a different Swint account.';
    end if;
  end if;

  if existing_profile.id is not null then
    update public.profiles
    set email = lower(btrim(p_email)),
        full_name = btrim(p_full_name),
        role = 'general_course_rep',
        previous_role = previous,
        active_role = 'general_course_rep',
        available_roles = array(
          select distinct candidate
          from unnest(
            coalesce(existing_profile.available_roles, '{}'::text[])
            || array_remove(array[existing_profile.role, existing_profile.previous_role, existing_profile.active_role, 'general_course_rep']::text[], null)
          ) as roles(candidate)
          where candidate = any(array['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff']::text[])
          order by candidate
        ),
        school_id = invitation.school_id,
        department_id = invitation.department_id,
        programme_id = invitation.programme_id,
        cohort_id = invitation.cohort_id,
        approved = true,
        disabled_at = null
    where id = p_profile_id;
  else
    insert into public.profiles(id, email, full_name, role, previous_role, active_role, available_roles, school_id, department_id, programme_id, cohort_id, approved)
    values(p_profile_id, lower(btrim(p_email)), btrim(p_full_name), 'general_course_rep', null, 'general_course_rep',
      array['general_course_rep']::text[], invitation.school_id, invitation.department_id, invitation.programme_id, invitation.cohort_id, true);
  end if;
  insert into public.general_course_rep_assignments(rep_id, school_id, department_id, programme_id, cohort_id)
  values(p_profile_id, invitation.school_id, invitation.department_id, invitation.programme_id, invitation.cohort_id)
  on conflict do nothing;
  update public.general_course_rep_invitations set accepted_at = now(), accepted_by = p_profile_id where id = invitation.id;
  return query select invitation.school_id, invitation.department_id, invitation.programme_id, invitation.cohort_id;
end;
$$;
revoke all on function public.accept_general_course_rep_invitation(text, text, text, text) from public, anon, authenticated;
grant execute on function public.accept_general_course_rep_invitation(text, text, text, text) to service_role;
