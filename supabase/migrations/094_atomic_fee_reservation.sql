create table public.payee_fee_counters (
  payee_id text primary key references public.profiles(id) on delete cascade,
  successful_sales bigint not null default 0 check (successful_sales >= 0),
  reserved_free_sales bigint not null default 0 check (reserved_free_sales >= 0),
  updated_at timestamptz not null default now()
);

create table public.payment_fee_reservations (
  payment_id uuid primary key,
  payee_id text not null references public.profiles(id) on delete cascade,
  fee_kobo bigint not null check (fee_kobo >= 0),
  is_free boolean not null,
  status text not null default 'reserved'
    check (status in ('reserved', 'consumed', 'released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index payment_fee_reservations_payee_status_idx
  on public.payment_fee_reservations(payee_id, status);

alter table public.payee_fee_counters enable row level security;
alter table public.payment_fee_reservations enable row level security;

revoke all on public.payee_fee_counters from anon, authenticated;
revoke all on public.payment_fee_reservations from anon, authenticated;

insert into public.payee_fee_counters(payee_id, successful_sales)
select payee_id, count(*)
from public.payments
where status = 'success'
group by payee_id
on conflict (payee_id) do update
set successful_sales = excluded.successful_sales,
    updated_at = now();

create or replace function public.reserve_payment_fee(
  p_payment_id uuid,
  p_payee_id text
)
returns bigint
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
  fee_mode := coalesce(fee_value->>'mode', 'percentage');
  if not fee_enabled or fee_mode <> 'flat' then
    return 0;
  end if;

  free_successful_sales := coalesce(
    nullif(fee_value->>'free_successful_sales', '')::integer,
    100
  );
  flat_fee_kobo := greatest(
    0,
    coalesce(nullif(fee_value->>'flat_fee_kobo', '')::bigint, 5000)
  );

  insert into public.payee_fee_counters(payee_id)
  values (p_payee_id)
  on conflict (payee_id) do nothing;

  select * into counter
  from public.payee_fee_counters
  where payee_id = p_payee_id
  for update;

  is_free := counter.successful_sales + counter.reserved_free_sales
    < free_successful_sales;

  insert into public.payment_fee_reservations(
    payment_id,
    payee_id,
    fee_kobo,
    is_free
  )
  values (
    p_payment_id,
    p_payee_id,
    case when is_free then 0 else flat_fee_kobo end,
    is_free
  );

  if is_free then
    update public.payee_fee_counters
    set reserved_free_sales = reserved_free_sales + 1,
        updated_at = now()
    where payee_id = p_payee_id;
  end if;

  return case when is_free then 0 else flat_fee_kobo end;
end;
$$;

create or replace function public.release_payment_fee(
  p_payment_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  reservation public.payment_fee_reservations;
begin
  select * into reservation
  from public.payment_fee_reservations
  where payment_id = p_payment_id;

  if not found then
    return false;
  end if;

  insert into public.payee_fee_counters(payee_id)
  values (reservation.payee_id)
  on conflict (payee_id) do nothing;

  perform 1
  from public.payee_fee_counters
  where payee_id = reservation.payee_id
  for update;

  select * into reservation
  from public.payment_fee_reservations
  where payment_id = p_payment_id
  for update;

  if reservation.status <> 'reserved' then
    return false;
  end if;

  update public.payment_fee_reservations
  set status = 'released',
      updated_at = now()
  where payment_id = p_payment_id;

  if reservation.is_free then
    update public.payee_fee_counters
    set reserved_free_sales = greatest(0, reserved_free_sales - 1),
        updated_at = now()
    where payee_id = reservation.payee_id;
  end if;

  return true;
end;
$$;

create or replace function public.consume_payment_fee(
  p_payment_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  reservation public.payment_fee_reservations;
  payment_payee_id text;
begin
  select payee_id into payment_payee_id
  from public.payments
  where id = p_payment_id;

  if not found then
    return false;
  end if;

  insert into public.payee_fee_counters(payee_id)
  values (payment_payee_id)
  on conflict (payee_id) do nothing;

  perform 1
  from public.payee_fee_counters
  where payee_id = payment_payee_id
  for update;

  select * into reservation
  from public.payment_fee_reservations
  where payment_id = p_payment_id
  for update;

  if found and reservation.status = 'consumed' then
    return true;
  end if;

  if found and reservation.status = 'reserved' then
    update public.payment_fee_reservations
    set status = 'consumed',
        updated_at = now()
    where payment_id = p_payment_id;

    if reservation.is_free then
      update public.payee_fee_counters
      set reserved_free_sales = greatest(0, reserved_free_sales - 1),
          updated_at = now()
      where payee_id = payment_payee_id;
    end if;
  end if;

  update public.payee_fee_counters
  set successful_sales = successful_sales + 1,
      updated_at = now()
  where payee_id = payment_payee_id;

  return true;
end;
$$;

revoke all on function public.reserve_payment_fee(uuid, text) from public, anon, authenticated;
revoke all on function public.release_payment_fee(uuid) from public, anon, authenticated;
revoke all on function public.consume_payment_fee(uuid) from public, anon, authenticated;

grant execute on function public.reserve_payment_fee(uuid, text) to service_role;
grant execute on function public.release_payment_fee(uuid) to service_role;
grant execute on function public.consume_payment_fee(uuid) to service_role;

create or replace function public.finalize_payment(
  p_ref text,
  p_gateway_fee bigint,
  p_paid_at timestamptz,
  p_payer_name text default null
) returns public.payments
language plpgsql
security definer
set search_path = public, pg_temp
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

    perform public.consume_payment_fee(r.id);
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
