alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('student', 'lecturer', 'super_admin', 'institution_admin'));

create table public.institution_admin_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  school_id uuid not null references public.schools(id) on delete cascade,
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

create unique index institution_admin_invites_pending_email
  on public.institution_admin_invitations (email)
  where accepted_at is null and revoked_at is null;

alter table public.institution_admin_invitations enable row level security;
revoke all on public.institution_admin_invitations from public, anon, authenticated;
grant select, insert, update, delete on public.institution_admin_invitations to service_role;

create policy institution_admin_academic_units_manage
  on public.academic_units for all to authenticated
  using (app_role() = 'institution_admin' and school_id = app_school())
  with check (app_role() = 'institution_admin' and school_id = app_school());

create policy institution_admin_departments_manage
  on public.departments for all to authenticated
  using (app_role() = 'institution_admin' and school_id = app_school())
  with check (app_role() = 'institution_admin' and school_id = app_school());

create policy institution_admin_programmes_manage
  on public.academic_programmes for all to authenticated
  using (
    app_role() = 'institution_admin'
    and exists (
      select 1 from public.departments d
      where d.id = academic_programmes.department_id and d.school_id = app_school()
    )
  )
  with check (
    app_role() = 'institution_admin'
    and exists (
      select 1 from public.departments d
      where d.id = academic_programmes.department_id and d.school_id = app_school()
    )
  );

create policy institution_admin_cohorts_manage
  on public.academic_cohorts for all to authenticated
  using (
    app_role() = 'institution_admin'
    and exists (
      select 1
      from public.academic_programmes p
      join public.departments d on d.id = p.department_id
      where p.id = academic_cohorts.programme_id and d.school_id = app_school()
    )
  )
  with check (
    app_role() = 'institution_admin'
    and exists (
      select 1
      from public.academic_programmes p
      join public.departments d on d.id = p.department_id
      where p.id = academic_cohorts.programme_id and d.school_id = app_school()
    )
  );

create policy institution_admin_lecturers_read
  on public.profiles for select to authenticated
  using (
    app_role() = 'institution_admin'
    and school_id = app_school()
    and role = 'lecturer'
  );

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
  if exists (
    select 1 from public.profiles
    where id = p_profile_id or lower(email) = lower(btrim(p_email))
  ) then
    raise exception 'This email already has a Swint profile. Institution-admin invitations require a dedicated account.';
  end if;

  select * into selected_school
  from public.schools
  where id = invitation.school_id and active
  for share;
  if not found then
    raise exception 'This institution is no longer active.';
  end if;

  insert into public.profiles (
    id, email, full_name, role, school_id, approved
  ) values (
    p_profile_id, lower(btrim(p_email)), btrim(p_full_name),
    'institution_admin', selected_school.id, true
  );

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

create or replace function public.institution_admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  current_school uuid;
begin
  if app_role() is distinct from 'institution_admin' then
    raise exception 'Only an institution administrator can view this dashboard.';
  end if;
  current_school := app_school();
  if current_school is null then
    raise exception 'Your account is not assigned to an institution.';
  end if;

  return (
    select jsonb_build_object(
      'school', jsonb_build_object('id', s.id, 'name', s.name, 'short_name', s.short_name),
      'students', (select count(*) from public.profiles p where p.school_id = s.id and p.role = 'student' and p.disabled_at is null),
      'lecturers', (select count(*) from public.profiles p where p.school_id = s.id and p.role = 'lecturer' and p.approved and p.disabled_at is null),
      'pending_lecturers', (select count(*) from public.profiles p where p.school_id = s.id and p.role = 'lecturer' and not p.approved and p.disabled_at is null),
      'courses', (select count(*) from public.courses c where c.school_id = s.id),
      'items', (select count(*) from public.items i where i.school_id = s.id),
      'payments', (select count(*) from public.payments y where y.school_id = s.id and y.status = 'success'),
      'volume_kobo', (select coalesce(sum(y.total_kobo), 0) from public.payments y where y.school_id = s.id and y.status = 'success'),
      'pending_payments', (select count(*) from public.payments y where y.school_id = s.id and y.status in ('initiated', 'pending')),
      'open_support', (
        select count(*) from public.support_requests sr
        join public.profiles p on p.id = sr.sender_id
        where p.school_id = s.id and sr.status = 'open' and sr.recipient_id is null
      )
    )
    from public.schools s
    where s.id = current_school and s.active
  );
end;
$$;

create or replace function public.institution_admin_set_lecturer_approval(
  p_profile_id text,
  p_approved boolean
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if app_role() is distinct from 'institution_admin' or app_school() is null then
    raise exception 'Only an institution administrator can approve lecturers.';
  end if;
  if p_approved is null then
    raise exception 'Choose whether to approve this lecturer.';
  end if;
  update public.profiles
  set approved = p_approved
  where id = p_profile_id
    and school_id = app_school()
    and role = 'lecturer'
    and disabled_at is null;
  if not found then
    raise exception 'Active lecturer account not found in your institution.';
  end if;
end;
$$;

revoke all on function public.institution_admin_overview() from public, anon;
grant execute on function public.institution_admin_overview() to authenticated;
revoke all on function public.institution_admin_set_lecturer_approval(text, boolean) from public, anon;
grant execute on function public.institution_admin_set_lecturer_approval(text, boolean) to authenticated;
