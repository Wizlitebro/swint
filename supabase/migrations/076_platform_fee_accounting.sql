alter table public.payments
  add column if not exists platform_fee_collected_kobo bigint not null default 0;

update public.payments
set platform_fee_collected_kobo = greatest(0, coalesce(fee_kobo, 0))
where status = 'success'
  and platform_fee_collected_kobo = 0;

drop function if exists public.finalize_payment(text, bigint, timestamptz);
drop function if exists public.finalize_payment(text, bigint, timestamptz, text);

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
  safe_payer_name text;
begin
  select * into r
  from public.payments
  where provider_ref = p_ref
  for update;

  if not found then raise exception 'unknown reference'; end if;
  if r.status = 'success' then return r; end if;

  safe_payer_name := nullif(left(btrim(coalesce(p_payer_name, r.payer_name, '')), 200), '');
  t := coalesce(p_paid_at, now());

  begin
    update public.payments
    set status = 'success',
        paid_at = t,
        gateway_fee_kobo = p_gateway_fee,
        payer_name = coalesce(safe_payer_name, payer_name),
        platform_fee_collected_kobo = greatest(0, coalesce(fee_kobo, 0)),
        seconds_on_gateway = greatest(
          0,
          extract(epoch from (t - checkout_started_at))::int
        )
    where id = r.id
    returning * into r;
  exception when unique_violation then
    update public.payments
    set flag = 'duplicate_payment_needs_refund'
    where id = r.id
    returning * into r;
  end;

  return r;
end;
$$;

revoke all on function public.finalize_payment(text, bigint, timestamptz, text) from public, anon, authenticated;
grant execute on function public.finalize_payment(text, bigint, timestamptz, text) to service_role;

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'schools', (select count(*) from schools),
    'students', (select count(*) from profiles where role = 'student'),
    'lecturers', (select count(*) from profiles where role = 'lecturer' and approved),
    'payments', (select count(*) from payments where status = 'success'),
    'volume_kobo', (select coalesce(sum(total_kobo), 0) from payments where status = 'success'),
    'fees_kobo', (select coalesce(sum(platform_fee_collected_kobo), 0) from payments where status = 'success'),
    'avg_seconds', (select round(avg(seconds_on_gateway)) from payments where status = 'success'),
    'held_kobo', (select coalesce(sum(total_kobo - fee_kobo), 0) from payments where status = 'success' and settlement = 'held' and held_settled_at is null),
    'flagged', (select count(*) from payments where flag is not null),
    'by_provider', (select coalesce(jsonb_object_agg(provider, c), '{}') from (select provider, count(*) c from payments where status = 'success') x)
  );
end $$;
