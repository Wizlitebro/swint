alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('student', 'lecturer', 'super_admin', 'institution_admin', 'general_course_rep', 'non_academic_staff'));

alter table public.profiles drop constraint if exists profiles_previous_role_check;
alter table public.profiles add constraint profiles_previous_role_check
  check (previous_role is null or previous_role in ('student', 'lecturer', 'super_admin', 'institution_admin', 'general_course_rep', 'non_academic_staff'));

alter table public.profiles drop constraint if exists profiles_active_role_check;
alter table public.profiles add constraint profiles_active_role_check
  check (active_role is null or active_role in ('student', 'lecturer', 'super_admin', 'institution_admin', 'general_course_rep', 'non_academic_staff'));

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
    set email=lower(btrim(p_email)), full_name=btrim(p_full_name), role='institution_admin',
        previous_role=previous, active_role='institution_admin', school_id=selected_school.id,
        approved=true, disabled_at=null
    where id=p_profile_id;
  else
    insert into public.profiles(id,email,full_name,role,previous_role,active_role,school_id,approved)
    values(p_profile_id,lower(btrim(p_email)),btrim(p_full_name),'institution_admin',null,'institution_admin',selected_school.id,true);
  end if;
  update public.institution_admin_invitations set accepted_at=now(), accepted_by=p_profile_id where id=invitation.id;
  return query select selected_school.id, selected_school.name;
end;
$$;
revoke all on function public.accept_institution_admin_invitation(text,text,text,text) from public, anon, authenticated;
grant execute on function public.accept_institution_admin_invitation(text,text,text,text) to service_role;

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
  if current_profile.role not in ('institution_admin', 'general_course_rep') and p_role <> current_profile.role then
    raise exception 'This account cannot switch to that role.';
  end if;
  if current_profile.role in ('institution_admin', 'general_course_rep')
    and p_role <> current_profile.role
    and current_profile.previous_role is distinct from p_role then
    raise exception 'That previous role is not available for this account.';
  end if;
  update public.profiles set active_role = p_role where id = app_uid();
end;
$$;
revoke all on function public.switch_my_role(text) from public, anon;
grant execute on function public.switch_my_role(text) to authenticated;

create or replace function public.admin_set_account_enabled(p_profile_id text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_role text;
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Not allowed.';
  end if;
  if p_profile_id = app_uid() then
    raise exception 'You cannot disable your own account.';
  end if;
  select role into target_role from public.profiles where id = p_profile_id for update;
  if not found or target_role not in ('student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff') then
    raise exception 'Account not found or cannot be managed.';
  end if;
  update public.profiles
  set disabled_at = case when p_enabled then null else coalesce(disabled_at, now()) end
  where id = p_profile_id;
end;
$$;
revoke all on function public.admin_set_account_enabled(text, boolean) from public, anon;
grant execute on function public.admin_set_account_enabled(text, boolean) to authenticated;
