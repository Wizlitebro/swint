create table public.super_admin_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,
  invited_by text references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by text references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  check (email = lower(btrim(email))),
  check (expires_at > created_at),
  check ((accepted_at is null) = (accepted_by is null))
);

create unique index super_admin_invites_pending_email
  on public.super_admin_invitations (email)
  where accepted_at is null and revoked_at is null;

alter table public.super_admin_invitations enable row level security;
revoke all on public.super_admin_invitations from public, anon, authenticated;
grant select, insert, update, delete on public.super_admin_invitations to service_role;

create or replace function public.accept_super_admin_invitation(
  p_token_hash text,
  p_profile_id text,
  p_email text,
  p_full_name text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  invitation public.super_admin_invitations%rowtype;
  existing_profile public.profiles%rowtype;
begin
  select * into invitation
  from public.super_admin_invitations
  where token_hash = p_token_hash
  for update;

  if not found or invitation.revoked_at is not null or invitation.accepted_at is not null or invitation.expires_at <= now() then
    raise exception 'This invitation has expired or has already been used.';
  end if;
  if invitation.email <> lower(btrim(p_email)) then
    raise exception 'Sign in with the email address this invitation was sent to.';
  end if;
  if p_profile_id is null or btrim(p_profile_id) = '' or p_full_name is null or char_length(btrim(p_full_name)) not between 1 and 200 then
    raise exception 'Your verified account details are incomplete.';
  end if;

  select * into existing_profile
  from public.profiles
  where id = p_profile_id
  for update;

  if found then
    if lower(existing_profile.email) <> lower(btrim(p_email)) then
      raise exception 'This signed-in account does not match the invitation email.';
    end if;
    if existing_profile.disabled_at is not null then
      raise exception 'This Swint account is disabled. Contact Swint support before accepting an invitation.';
    end if;
    update public.profiles
    set role = 'super_admin',
        active_role = 'super_admin',
        available_roles = array(
          select distinct candidate
          from unnest(
            coalesce(existing_profile.available_roles, '{}'::text[])
            || array_remove(array[
              existing_profile.role,
              existing_profile.primary_role,
              existing_profile.previous_role,
              existing_profile.active_role,
              'super_admin'
            ]::text[], null)
          ) as role_values(candidate)
          where candidate = any(array[
            'student', 'lecturer', 'institution_admin', 'general_course_rep',
            'non_academic_staff', 'super_admin'
          ]::text[])
          order by candidate
        ),
        approved = true
    where id = p_profile_id;
  else
    if exists (
      select 1 from public.profiles
      where lower(email) = lower(btrim(p_email)) and id <> p_profile_id
    ) then
      raise exception 'This email belongs to a different Swint account.';
    end if;
    insert into public.profiles(
      id, email, full_name, display_name, role, primary_role,
      active_role, available_roles, approved
    )
    values(
      p_profile_id, lower(btrim(p_email)), btrim(p_full_name), btrim(p_full_name),
      'super_admin', 'super_admin', 'super_admin', array['super_admin']::text[], true
    );
  end if;

  update public.super_admin_invitations
  set accepted_at = now(), accepted_by = p_profile_id
  where id = invitation.id;
end;
$$;

revoke all on function public.accept_super_admin_invitation(text, text, text, text) from public, anon, authenticated;
grant execute on function public.accept_super_admin_invitation(text, text, text, text) to service_role;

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
  if p_role not in ('super_admin', 'institution_admin', 'general_course_rep', 'student', 'lecturer', 'non_academic_staff') then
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
