alter table public.profiles
  add column if not exists display_name text;

update public.profiles
set display_name = coalesce(nullif(btrim(display_name), ''), full_name);

alter table public.profiles
  alter column display_name set not null;

create or replace function public.initialize_profile_display_name()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.display_name := coalesce(nullif(btrim(new.display_name), ''), btrim(new.full_name));
  return new;
end;
$$;

drop trigger if exists profiles_initialize_display_name on public.profiles;
create trigger profiles_initialize_display_name
before insert or update on public.profiles
for each row execute function public.initialize_profile_display_name();

create or replace function public.update_my_display_name(p_display_name text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  saved_name text;
begin
  if p_display_name is null or char_length(btrim(p_display_name)) not between 1 and 200 then
    raise exception 'Enter a display name between 1 and 200 characters.';
  end if;

  update public.profiles
  set display_name = btrim(p_display_name)
  where id = app_uid()
    and disabled_at is null
  returning display_name into saved_name;

  if not found then
    raise exception 'This account cannot update its display name.';
  end if;
  return saved_name;
end;
$$;
revoke all on function public.update_my_display_name(text) from public, anon, authenticated;
grant execute on function public.update_my_display_name(text) to authenticated;

drop function if exists public.finalize_payment(text, bigint, timestamptz);
create function public.finalize_payment(
  p_ref text,
  p_gateway_fee bigint,
  p_paid_at timestamptz,
  p_payer_name text default null
) returns public.payments
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.payments;
  t timestamptz;
begin
  select * into r from public.payments where provider_ref = p_ref for update;
  if not found then raise exception 'unknown reference'; end if;
  if r.status = 'success' then return r; end if;
  t := coalesce(p_paid_at, now());
  begin
    update public.payments
    set status = 'success',
        paid_at = t,
        gateway_fee_kobo = p_gateway_fee,
        payer_name = case
          when r.provider = 'paystack' then coalesce(nullif(left(btrim(p_payer_name), 200), ''), payer_name)
          else payer_name
        end,
        seconds_on_gateway = greatest(0, extract(epoch from (t - checkout_started_at))::int)
    where id = r.id
    returning * into r;
  exception when unique_violation then
    update public.payments set flag = 'duplicate_payment_needs_refund' where id = r.id returning * into r;
  end;
  return r;
end;
$$;
revoke execute on function public.finalize_payment(text, bigint, timestamptz, text) from public, anon, authenticated;
grant execute on function public.finalize_payment(text, bigint, timestamptz, text) to service_role;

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
