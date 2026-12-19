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
  profile_exists boolean;
begin
  if p_profile_id is null or btrim(p_profile_id) = ''
    or p_email is null or lower(btrim(p_email)) = ''
    or p_full_name is null or btrim(p_full_name) = ''
    or p_token_hash !~ '^[a-f0-9]{64}$'
  then
    raise exception 'This invitation is invalid.';
  end if;

  select * into invitation
  from public.institution_admin_invitations
  where token_hash = p_token_hash
  for update;

  if not found or invitation.revoked_at is not null
    or invitation.accepted_at is not null or invitation.expires_at <= now()
  then
    raise exception 'This invitation has expired or has already been used.';
  end if;
  if invitation.email <> lower(btrim(p_email)) then
    raise exception 'Sign in with the email address this invitation was sent to.';
  end if;

  select * into existing_profile
  from public.profiles
  where id = p_profile_id;
  profile_exists := found;

  if profile_exists and lower(existing_profile.email) <> lower(btrim(p_email)) then
    raise exception 'This signed-in account does not match the invitation email.';
  end if;
  if profile_exists and existing_profile.role = 'super_admin' then
    raise exception 'A Super Admin account cannot be changed through this invitation.';
  end if;
  if not found and exists (
    select 1 from public.profiles
    where lower(email) = lower(btrim(p_email)) and id <> p_profile_id
  ) then
    raise exception 'This email belongs to a different Swint account.';
  end if;

  select * into selected_school
  from public.schools
  where id = invitation.school_id and active
  for share;
  if not found then
    raise exception 'This institution is no longer active.';
  end if;

  if profile_exists then
    update public.profiles
    set email = lower(btrim(p_email)),
        full_name = btrim(p_full_name),
        role = 'institution_admin',
        school_id = selected_school.id,
        approved = true,
        disabled_at = null
    where id = p_profile_id;
  else
    insert into public.profiles (
      id, email, full_name, role, school_id, approved
    ) values (
      p_profile_id, lower(btrim(p_email)), btrim(p_full_name),
      'institution_admin', selected_school.id, true
    );
  end if;

  update public.institution_admin_invitations
  set accepted_at = now(), accepted_by = p_profile_id
  where id = invitation.id;

  return query select selected_school.id, selected_school.name;
end;
$$;

revoke all on function public.accept_institution_admin_invitation(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.accept_institution_admin_invitation(text, text, text, text)
  to service_role;
