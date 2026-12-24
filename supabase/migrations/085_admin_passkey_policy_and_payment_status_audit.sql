alter table public.profiles
  add column if not exists passkey_required_after timestamptz;

update public.profiles
set passkey_required_after = case
  when role = 'super_admin'
    or active_role = 'super_admin'
    or available_roles @> array['super_admin']::text[] then now()
  else now() + interval '14 days'
end
where passkey_required_after is null
  and (
    role in ('super_admin', 'institution_admin')
    or active_role in ('super_admin', 'institution_admin')
    or available_roles && array['super_admin', 'institution_admin']::text[]
  );

create or replace function public.set_admin_passkey_deadline()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  has_admin_role boolean;
  has_super_admin_role boolean;
begin
  has_super_admin_role := new.role = 'super_admin'
    or new.active_role = 'super_admin'
    or coalesce(new.available_roles, '{}') @> array['super_admin']::text[];
  has_admin_role := has_super_admin_role
    or new.role = 'institution_admin'
    or new.active_role = 'institution_admin'
    or coalesce(new.available_roles, '{}') @> array['institution_admin']::text[];

  if has_super_admin_role then
    new.passkey_required_after := coalesce(new.passkey_required_after, now());
  elsif has_admin_role then
    if tg_op = 'UPDATE'
      and (old.role = 'super_admin' or old.active_role = 'super_admin')
      and new.role is distinct from 'super_admin'
      and new.active_role is distinct from 'super_admin'
      and not (coalesce(new.available_roles, '{}') @> array['super_admin']::text[]) then
      new.passkey_required_after := now() + interval '14 days';
    else
      new.passkey_required_after := coalesce(new.passkey_required_after, now() + interval '14 days');
    end if;
  else
    new.passkey_required_after := null;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_admin_passkey_deadline on public.profiles;
create trigger profiles_admin_passkey_deadline
  before insert or update
  on public.profiles
  for each row execute function public.set_admin_passkey_deadline();

create or replace function public.is_invited_general_course_rep_assignment(
  p_rep_id text,
  p_school_id uuid,
  p_department_id uuid,
  p_programme_id uuid,
  p_cohort_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.general_course_rep_invitations invitation
    where invitation.accepted_by = p_rep_id
      and invitation.accepted_at is not null
      and invitation.revoked_at is null
      and invitation.school_id = p_school_id
      and invitation.department_id = p_department_id
      and invitation.programme_id = p_programme_id
      and invitation.cohort_id = p_cohort_id
  )
$$;

revoke all on function public.is_invited_general_course_rep_assignment(text, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.is_invited_general_course_rep_assignment(text, uuid, uuid, uuid, uuid) to authenticated;

update public.general_course_rep_assignments assignment
set active = false
where assignment.active
  and not public.is_invited_general_course_rep_assignment(
    assignment.rep_id,
    assignment.school_id,
    assignment.department_id,
    assignment.programme_id,
    assignment.cohort_id
  );

create or replace function public.activate_accepted_general_rep_assignment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.accepted_at is null and new.accepted_at is not null and new.accepted_by is not null then
    update public.general_course_rep_assignments
    set active = true
    where rep_id = new.accepted_by
      and school_id = new.school_id
      and department_id = new.department_id
      and programme_id = new.programme_id
      and cohort_id = new.cohort_id;
  end if;
  return new;
end;
$$;

drop trigger if exists accepted_general_rep_assignment_activation on public.general_course_rep_invitations;
create trigger accepted_general_rep_assignment_activation
  after update of accepted_at on public.general_course_rep_invitations
  for each row execute function public.activate_accepted_general_rep_assignment();

drop policy if exists general_rep_assignment_read on public.general_course_rep_assignments;
create policy general_rep_assignment_read on public.general_course_rep_assignments
  for select to authenticated
  using (
    (
      rep_id = app_uid()
      and public.is_invited_general_course_rep_assignment(
        rep_id, school_id, department_id, programme_id, cohort_id
      )
    )
    or app_role() in ('super_admin', 'institution_admin')
  );

create or replace function public.app_role()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when profile.disabled_at is not null then null
    when coalesce(profile.active_role, profile.role) in ('super_admin', 'institution_admin')
      and profile.passkey_required_after <= now()
      and not exists (
        select 1
        from public.passkey_credentials credential
        where credential.user_id = profile.id
      )
      then 'passkey_required'
    else coalesce(profile.active_role, profile.role)
  end
  from public.profiles profile
  where profile.id = app_uid()
$$;

create or replace function public.create_platform_announcement(
  p_title text,
  p_body text,
  p_scope text,
  p_target_role text default null,
  p_target_school_id uuid default null,
  p_recipient_email text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester_role text := public.app_role();
  requester_school uuid;
  selected_school uuid;
  selected_user text;
  announcement_id uuid;
begin
  select profile.school_id into requester_school
  from public.profiles profile
  where profile.id = public.app_uid()
    and profile.disabled_at is null;

  if requester_role not in ('super_admin', 'institution_admin') then
    raise exception 'Only an administrator can publish an announcement.';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 2 and 100
    or p_body is null or char_length(trim(p_body)) not between 3 and 10000 then
    raise exception 'Enter a title (2–100 characters) and message (3–10,000 characters).';
  end if;
  if p_scope not in ('all', 'institution', 'role', 'user') then
    raise exception 'Choose a valid announcement audience.';
  end if;
  if requester_role = 'institution_admin' and p_scope = 'all' then
    raise exception 'Institution administrators can only notify people in their institution.';
  end if;

  selected_school := case when requester_role = 'institution_admin' then requester_school else p_target_school_id end;
  if (
    p_scope = 'institution'
    or (p_scope = 'role' and p_target_role <> 'super_admin')
    or (p_scope = 'user' and requester_role = 'institution_admin')
  ) and selected_school is null then
    raise exception 'Choose an institution for this announcement.';
  end if;
  if p_scope = 'all' then
    selected_school := null;
  end if;
  if p_scope = 'role' and p_target_role not in ('student', 'lecturer', 'institution_admin', 'super_admin') then
    raise exception 'Choose a valid recipient role.';
  end if;
  if requester_role = 'institution_admin' and p_scope = 'role' and p_target_role = 'super_admin' then
    raise exception 'Institution administrators cannot target the Super Admin role.';
  end if;
  if p_scope = 'user' then
    select profile.id into selected_user
    from public.profiles profile
    where lower(profile.email) = lower(trim(coalesce(p_recipient_email, '')))
      and (requester_role = 'super_admin' or profile.school_id = requester_school)
      and (selected_school is null or profile.school_id = selected_school)
      and profile.disabled_at is null
    limit 1;
    if selected_user is null then
      raise exception 'No active account with that email was found in the selected institution.';
    end if;
  end if;

  insert into public.platform_announcements (
    created_by, title, body, scope, target_school_id, target_role, target_user_id
  ) values (
    public.app_uid(), trim(p_title), trim(p_body), p_scope,
    selected_school, case when p_scope = 'role' then p_target_role else null end,
    selected_user
  ) returning id into announcement_id;

  return announcement_id;
end;
$$;

create table public.payment_status_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null,
  from_status text check (from_status is null or from_status in ('initiated', 'pending', 'success', 'failed')),
  to_status text not null check (to_status in ('initiated', 'pending', 'success', 'failed')),
  changed_at timestamptz not null default now(),
  changed_by text references public.profiles(id) on delete set null,
  source_role text
);

create index payment_status_events_payment_time_idx
  on public.payment_status_events(payment_id, changed_at);

alter table public.payment_status_events enable row level security;
revoke all on public.payment_status_events from anon, authenticated;
grant select on public.payment_status_events to authenticated;

create policy payment_status_events_read on public.payment_status_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.payments payment
      where payment.id = payment_id
        and (
          payment.payer_id = app_uid()
          or payment.payee_id = app_uid()
          or (
            payment.school_id = app_school()
            and app_role() in ('institution_admin', 'super_admin')
          )
          or app_role() = 'super_admin'
        )
    )
  );

create or replace function public.audit_payment_status_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.payment_status_events (
      payment_id, from_status, to_status, changed_by, source_role
    ) values (
      new.id, null, new.status, auth.uid()::text,
      current_setting('request.jwt.claim.role', true)
    );
  elsif new.status is distinct from old.status then
    insert into public.payment_status_events (
      payment_id, from_status, to_status, changed_by, source_role
    ) values (
      new.id, old.status, new.status, auth.uid()::text,
      current_setting('request.jwt.claim.role', true)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists payments_status_audit on public.payments;
create trigger payments_status_audit
  after insert or update of status on public.payments
  for each row execute function public.audit_payment_status_change();

create table public.payment_reminder_preferences (
  user_id text primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.payment_reminder_preferences enable row level security;
revoke all on public.payment_reminder_preferences from anon, authenticated;
grant select on public.payment_reminder_preferences to authenticated;

create policy payment_reminder_preferences_read on public.payment_reminder_preferences
  for select to authenticated
  using (user_id = app_uid());

create or replace function public.get_payment_reminders_enabled()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select preference.enabled
    from public.payment_reminder_preferences preference
    where preference.user_id = app_uid()
  ), false)
$$;

create or replace function public.set_payment_reminders_enabled(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id text := app_uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required.';
  end if;
  insert into public.payment_reminder_preferences (user_id, enabled, updated_at)
  values (current_user_id, p_enabled, now())
  on conflict (user_id) do update
    set enabled = excluded.enabled, updated_at = now();
end;
$$;

revoke all on function public.get_payment_reminders_enabled() from public, anon;
grant execute on function public.get_payment_reminders_enabled() to authenticated;
revoke all on function public.set_payment_reminders_enabled(boolean) from public, anon;
grant execute on function public.set_payment_reminders_enabled(boolean) to authenticated;

create table public.payment_reminder_dispatches (
  user_id text not null references public.profiles(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  deadline_at timestamptz not null,
  days_before integer not null check (days_before in (1, 3)),
  status text not null check (status in ('processing', 'sent', 'failed')),
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  last_error text,
  primary key (user_id, item_id, deadline_at, days_before)
);

alter table public.payment_reminder_dispatches enable row level security;
revoke all on public.payment_reminder_dispatches from anon, authenticated;
grant all on public.payment_reminder_dispatches to service_role;

create or replace function public.claim_payment_reminder(
  p_user_id text,
  p_item_id uuid,
  p_deadline_at timestamptz,
  p_days_before integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed boolean := false;
begin
  if p_days_before not in (1, 3) then
    raise exception 'Unsupported reminder interval.';
  end if;
  insert into public.payment_reminder_dispatches (
    user_id, item_id, deadline_at, days_before, status, claimed_at
  ) values (
    p_user_id, p_item_id, p_deadline_at, p_days_before, 'processing', now()
  )
  on conflict (user_id, item_id, deadline_at, days_before) do update
    set status = 'processing', claimed_at = now(), last_error = null, sent_at = null
    where payment_reminder_dispatches.status = 'failed'
      or (
        payment_reminder_dispatches.status = 'processing'
        and payment_reminder_dispatches.claimed_at < now() - interval '15 minutes'
      )
  returning true into claimed;
  return coalesce(claimed, false);
end;
$$;

revoke all on function public.claim_payment_reminder(text, uuid, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.claim_payment_reminder(text, uuid, timestamptz, integer) to service_role;

create or replace function public.get_payment_reminder_recipients(p_item_id uuid)
returns table(user_id text, token text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select profile.id, subscription.token
  from public.items item
  join public.profiles profile
    on profile.school_id = item.school_id
    and profile.disabled_at is null
    and (profile.role = 'student' or profile.available_roles @> array['student']::text[])
    and (item.programme_id is null or profile.programme_id = item.programme_id)
    and (item.cohort_id is null or profile.cohort_id = item.cohort_id)
    and (item.course_id is null or exists (
      select 1 from public.enrollments enrollment
      where enrollment.student_id = profile.id and enrollment.course_id = item.course_id
    ))
    and profile.id <> item.created_by
    and profile.id <> item.payee_id
  join public.payment_reminder_preferences preference
    on preference.user_id = profile.id and preference.enabled
  join public.push_subscriptions subscription
    on subscription.user_id = profile.id and subscription.enabled
  where item.id = p_item_id
    and item.status = 'open'
    and item.is_draft = false
    and item.archived_at is null
    and item.rep_approval_status is distinct from 'pending'
    and item.rep_approval_status is distinct from 'rejected'
    and item.deadline > now()
    and not exists (
      select 1 from public.payments payment
      where payment.item_id = item.id
        and payment.payer_id = profile.id
        and payment.status in ('success', 'initiated', 'pending')
    )
$$;

revoke all on function public.get_payment_reminder_recipients(uuid) from public, anon, authenticated;
grant execute on function public.get_payment_reminder_recipients(uuid) to service_role;

create schema if not exists vault;
create schema if not exists extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create or replace function public.invoke_payment_reminder_job()
returns void
language plpgsql
security definer
set search_path = public, vault, net, pg_temp
as $$
declare
  project_url text;
  cron_secret text;
begin
  select
    max(case when name = 'swint_project_url' then decrypted_secret end),
    max(case when name = 'swint_payment_reminder_cron_secret' then decrypted_secret end)
  into project_url, cron_secret
  from vault.decrypted_secrets
  where name in ('swint_project_url', 'swint_payment_reminder_cron_secret');

  if project_url is null or cron_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/send-payment-reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || cron_secret,
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
end;
$$;

revoke all on function public.invoke_payment_reminder_job() from public, anon, authenticated;
grant execute on function public.invoke_payment_reminder_job() to postgres;

do $$
declare
  existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'swint-payment-reminders'
  loop
    perform cron.unschedule(existing_job);
  end loop;
  perform cron.schedule(
    'swint-payment-reminders',
    '*/15 * * * *',
    'select public.invoke_payment_reminder_job();'
  );
end;
$$;
