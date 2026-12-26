alter table public.profiles
  add column identity_photo_path text,
  add column identity_photo_consent_at timestamptz,
  add column identity_photo_delete_after timestamptz,
  add constraint profiles_identity_photo_expiry_check
    check (identity_photo_delete_after is null or identity_photo_path is not null);

create index profiles_identity_photo_expiry_idx
  on public.profiles(identity_photo_delete_after)
  where identity_photo_path is not null and identity_photo_delete_after is not null;

update public.profiles
set lecturer_approval_status = case when approved then 'approved' else 'pending' end
where role = 'non_academic_staff';

create index profiles_onboarding_review_queue_idx
  on public.profiles(school_id, lecturer_approval_status)
  where role in ('lecturer', 'non_academic_staff') and disabled_at is null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('onboarding-identity', 'onboarding-identity', false, 2097152, array['image/jpeg'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table public.institution_fee_requests (
  school_id uuid primary key references public.schools(id) on delete cascade,
  request_status text not null default 'none'
    check (request_status in ('none', 'pending', 'approved', 'rejected')),
  requested_mode text not null default 'flat'
    check (requested_mode in ('flat', 'percentage')),
  requested_free_successful_sales integer not null default 100
    check (requested_free_successful_sales between 0 and 10000),
  requested_percent_bps integer not null default 10
    check (requested_percent_bps between 0 and 500),
  requested_by text references public.profiles(id) on delete set null,
  requested_at timestamptz,
  active_mode text check (active_mode in ('flat', 'percentage')),
  active_free_successful_sales integer
    check (active_free_successful_sales between 0 and 10000),
  active_percent_bps integer check (active_percent_bps between 0 and 500),
  reviewed_by text references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(btrim(review_note)) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (active_mode is null and active_free_successful_sales is null and active_percent_bps is null)
    or (active_mode is not null and active_free_successful_sales is not null and active_percent_bps is not null)
  )
);

alter table public.institution_fee_requests enable row level security;
revoke all on public.institution_fee_requests from public, anon, authenticated;
grant select on public.institution_fee_requests to authenticated;

create policy institution_fee_requests_read on public.institution_fee_requests
  for select to authenticated
  using (
    public.app_role() = 'super_admin'
    or (public.app_role() = 'institution_admin' and school_id = public.app_school())
  );

create or replace function public.submit_institution_fee_request(
  p_mode text,
  p_free_successful_sales integer,
  p_percent_bps integer
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester_school uuid := public.app_school();
begin
  if public.app_role() is distinct from 'institution_admin' or requester_school is null then
    raise exception 'Only an institution administrator can submit a fee request.';
  end if;
  if p_mode is null or p_mode not in ('flat', 'percentage') then
    raise exception 'Choose a supported fee model.';
  end if;
  if p_free_successful_sales is null or p_free_successful_sales not between 0 and 10000 then
    raise exception 'The free successful sales threshold must be between 0 and 10,000.';
  end if;
  if p_percent_bps is null or p_percent_bps not between 0 and 500 then
    raise exception 'The percentage fee must be between 0%% and 5%%.';
  end if;
  if not exists (select 1 from public.schools where id = requester_school and active) then
    raise exception 'Your institution is not active.';
  end if;

  insert into public.institution_fee_requests(
    school_id, request_status, requested_mode, requested_free_successful_sales,
    requested_percent_bps, requested_by, requested_at, reviewed_by, reviewed_at, review_note, updated_at
  )
  values(
    requester_school, 'pending', p_mode, p_free_successful_sales,
    p_percent_bps, public.app_uid(), now(), null, null, null, now()
  )
  on conflict (school_id) do update set
    request_status = 'pending',
    requested_mode = excluded.requested_mode,
    requested_free_successful_sales = excluded.requested_free_successful_sales,
    requested_percent_bps = excluded.requested_percent_bps,
    requested_by = excluded.requested_by,
    requested_at = excluded.requested_at,
    reviewed_by = null,
    reviewed_at = null,
    review_note = null,
    updated_at = now();
end;
$$;

create or replace function public.admin_review_institution_fee_request(
  p_school_id uuid,
  p_decision text,
  p_mode text,
  p_free_successful_sales integer,
  p_percent_bps integer,
  p_review_note text
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  fee_request public.institution_fee_requests%rowtype;
  note text := nullif(left(btrim(coalesce(p_review_note, '')), 500), '');
begin
  if public.app_role() is distinct from 'super_admin' then
    raise exception 'Only the Super Admin can review institution fee requests.';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Choose approve or reject.';
  end if;

  select * into fee_request
  from public.institution_fee_requests
  where school_id = p_school_id
  for update;
  if not found or fee_request.request_status <> 'pending' then
    raise exception 'There is no pending fee request for this institution.';
  end if;

  if p_decision = 'reject' then
    if note is null or char_length(note) < 5 then
      raise exception 'Enter at least 5 characters explaining why this request was rejected.';
    end if;
    update public.institution_fee_requests
    set request_status = 'rejected',
        reviewed_by = public.app_uid(),
        reviewed_at = now(),
        review_note = note,
        updated_at = now()
    where school_id = p_school_id;
    return 'rejected';
  end if;

  if p_mode is null or p_mode not in ('flat', 'percentage') then
    raise exception 'Choose a supported fee model.';
  end if;
  if p_free_successful_sales is null or p_free_successful_sales not between 0 and 10000 then
    raise exception 'The free successful sales threshold must be between 0 and 10,000.';
  end if;
  if p_percent_bps is null or p_percent_bps not between 0 and 500 then
    raise exception 'The percentage fee must be between 0%% and 5%%.';
  end if;

  update public.institution_fee_requests
  set request_status = 'approved',
      active_mode = p_mode,
      active_free_successful_sales = p_free_successful_sales,
      active_percent_bps = p_percent_bps,
      reviewed_by = public.app_uid(),
      reviewed_at = now(),
      review_note = note,
      updated_at = now()
  where school_id = p_school_id;
  return 'approved';
end;
$$;

revoke all on function public.submit_institution_fee_request(text, integer, integer) from public, anon;
grant execute on function public.submit_institution_fee_request(text, integer, integer) to authenticated;
revoke all on function public.admin_review_institution_fee_request(uuid, text, text, integer, integer, text) from public, anon;
grant execute on function public.admin_review_institution_fee_request(uuid, text, text, integer, integer, text) to authenticated;

create or replace function public.admin_review_lecturer(
  p_profile_id text,
  p_decision text
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester_role text := public.app_role();
  requester_school uuid := public.app_school();
  applicant public.profiles%rowtype;
  next_status text;
begin
  if requester_role is null or requester_role not in ('super_admin', 'institution_admin') then
    raise exception 'Only a Super Admin or institution administrator can review onboarding applications.';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject', 'revoke') then
    raise exception 'Choose approve, reject, or revoke.';
  end if;

  select * into applicant
  from public.profiles
  where id = p_profile_id
    and role in ('lecturer', 'non_academic_staff')
    and disabled_at is null
  for update;
  if not found then
    raise exception 'Active lecturer or non-academic staff application not found.';
  end if;
  if requester_role = 'institution_admin' and applicant.school_id is distinct from requester_school then
    raise exception 'You can only review applications from your institution.';
  end if;

  next_status := case p_decision
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    else 'revoked'
  end;
  if applicant.lecturer_approval_status = next_status then
    return next_status;
  end if;
  if p_decision = 'approve' and applicant.lecturer_approval_status not in ('pending', 'revoked') then
    raise exception 'This application is no longer awaiting approval.';
  elsif p_decision = 'reject' and applicant.lecturer_approval_status <> 'pending' then
    raise exception 'Only a pending application can be declined.';
  elsif p_decision = 'revoke' and applicant.lecturer_approval_status <> 'approved' then
    raise exception 'Only an approved account can have approval revoked.';
  end if;

  update public.profiles
  set approved = (next_status = 'approved'),
      lecturer_approval_status = next_status,
      lecturer_reviewed_at = now(),
      lecturer_reviewed_by = public.app_uid(),
      identity_photo_delete_after = case
        when p_decision = 'approve' and identity_photo_path is not null then now() + interval '48 hours'
        when p_decision in ('reject', 'revoke') and identity_photo_path is not null then now()
        else identity_photo_delete_after
      end
  where id = applicant.id;
  return next_status;
end;
$$;

revoke all on function public.admin_review_lecturer(text, text) from public, anon;
grant execute on function public.admin_review_lecturer(text, text) to authenticated;

create or replace function public.reserve_payment_fee(
  p_payment_id uuid,
  p_payee_id text,
  p_school_id uuid
) returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  fee_value jsonb;
  fee_enabled boolean;
  fee_mode text;
  free_successful_sales integer;
  flat_fee_kobo bigint;
  school_fee public.institution_fee_requests%rowtype;
  counter public.payee_fee_counters;
  existing_fee bigint;
  is_free boolean;
begin
  select fee_kobo into existing_fee
  from public.payment_fee_reservations
  where payment_id = p_payment_id;
  if found then
    return existing_fee;
  end if;

  select value into fee_value
  from public.platform_settings
  where key = 'fee'
  for update;
  if not found then
    raise exception 'Fee settings are missing.';
  end if;

  fee_enabled := coalesce((fee_value->>'enabled')::boolean, false);
  if not fee_enabled then
    return 0;
  end if;

  select * into school_fee
  from public.institution_fee_requests
  where school_id = p_school_id
    and active_mode is not null;

  if found then
    fee_mode := school_fee.active_mode;
    free_successful_sales := school_fee.active_free_successful_sales;
    flat_fee_kobo := 5000;
  else
    fee_mode := coalesce(fee_value->>'mode', 'percentage');
    free_successful_sales := coalesce(nullif(fee_value->>'free_successful_sales', '')::integer, 100);
    flat_fee_kobo := greatest(0, coalesce(nullif(fee_value->>'flat_fee_kobo', '')::bigint, 5000));
  end if;
  if fee_mode <> 'flat' then
    return 0;
  end if;

  insert into public.payee_fee_counters(payee_id)
  values (p_payee_id)
  on conflict (payee_id) do nothing;

  select * into counter
  from public.payee_fee_counters
  where payee_id = p_payee_id
  for update;

  is_free := counter.successful_sales + counter.reserved_free_sales < free_successful_sales;
  insert into public.payment_fee_reservations(payment_id, payee_id, fee_kobo, is_free)
  values (p_payment_id, p_payee_id, case when is_free then 0 else flat_fee_kobo end, is_free);

  if is_free then
    update public.payee_fee_counters
    set reserved_free_sales = reserved_free_sales + 1, updated_at = now()
    where payee_id = p_payee_id;
  end if;
  return case when is_free then 0 else flat_fee_kobo end;
end;
$$;

create or replace function public.reserve_payment_fee(
  p_payment_id uuid,
  p_payee_id text
) returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payee_school_id uuid;
begin
  select school_id into payee_school_id
  from public.profiles
  where id = p_payee_id;
  return public.reserve_payment_fee(p_payment_id, p_payee_id, payee_school_id);
end;
$$;

revoke all on function public.reserve_payment_fee(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.reserve_payment_fee(uuid, text) from public, anon, authenticated;
grant execute on function public.reserve_payment_fee(uuid, text, uuid) to service_role;
grant execute on function public.reserve_payment_fee(uuid, text) to service_role;

insert into public.academic_cohorts (programme_id, name, active)
select programme.id, level.name, true
from public.academic_programmes programme
join public.departments department on department.id = programme.department_id
join public.schools school on school.id = department.school_id
cross join (values
  ('100 Level'),
  ('200 Level'),
  ('300 Level'),
  ('400 Level'),
  ('500 Level')
) as level(name)
where school.institution_type = 'university'
  and school.active
  and department.active
  and programme.active
on conflict (programme_id, name) do update set active = true;

create or replace function public.invoke_applicant_photo_cleanup_job()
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
    url := rtrim(project_url, '/') || '/functions/v1/cleanup-applicant-photos',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || cron_secret,
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
end;
$$;

revoke all on function public.invoke_applicant_photo_cleanup_job() from public, anon, authenticated;
grant execute on function public.invoke_applicant_photo_cleanup_job() to postgres;

do $$
declare
  existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'swint-applicant-photo-cleanup'
  loop
    perform cron.unschedule(existing_job);
  end loop;
  perform cron.schedule(
    'swint-applicant-photo-cleanup',
    '*/15 * * * *',
    'select public.invoke_applicant_photo_cleanup_job();'
  );
end;
$$;
