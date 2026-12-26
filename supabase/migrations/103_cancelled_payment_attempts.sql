alter table public.payments
  drop constraint if exists payments_status_check;
alter table public.payments
  add constraint payments_status_check
  check (status in ('initiated', 'pending', 'success', 'failed', 'cancelled'));

alter table public.payment_status_events
  drop constraint if exists payment_status_events_from_status_check;
alter table public.payment_status_events
  add constraint payment_status_events_from_status_check
  check (from_status is null or from_status in ('initiated', 'pending', 'success', 'failed', 'cancelled'));

alter table public.payment_status_events
  drop constraint if exists payment_status_events_to_status_check;
alter table public.payment_status_events
  add constraint payment_status_events_to_status_check
  check (to_status in ('initiated', 'pending', 'success', 'failed', 'cancelled'));

create or replace function public.cancel_payment(
  p_payment_id uuid,
  p_payer_id text
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_row public.payments;
begin
  select * into payment_row
  from public.payments
  where id = p_payment_id
  for update;

  if not found or payment_row.payer_id is distinct from p_payer_id then
    raise exception 'Payment attempt not found.';
  end if;

  if payment_row.status in ('success', 'failed', 'cancelled') then
    return payment_row.status;
  end if;

  if payment_row.status not in ('initiated', 'pending') then
    raise exception 'Payment attempt cannot be cancelled from its current status.';
  end if;

  update public.payments
  set status = 'cancelled'
  where id = payment_row.id;

  perform public.release_payment_fee(payment_row.id);
  return 'cancelled';
end;
$$;

revoke all on function public.cancel_payment(uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_payment(uuid, text) to service_role;
