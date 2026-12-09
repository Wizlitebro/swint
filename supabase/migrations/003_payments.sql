-- Step 4: payments, payout accounts, fee settings. Run after 002.
alter table payments
  add column total_kobo bigint not null default 0,      -- what the student is charged
  add column payer_name text, add column checkout_url text, add column flag text,
  add column settlement text not null default 'split' check (settlement in ('split','held'));
alter table payments alter column total_kobo drop default;

-- fee_bearer: 'payer' = student pays price + Swint' fee; 'payee' = fee is taken out of what the collector receives
update platform_settings set value = value || '{"bearer":"payer"}'::jsonb where key = 'fee';

create table payout_accounts (
  profile_id text primary key references profiles(id),
  bank_name text not null, bank_code text not null, account_last4 text not null, account_name text not null,
  paystack_subaccount_code text not null, updated_at timestamptz not null default now());
alter table payout_accounts enable row level security;
create policy payout_read on payout_accounts for select to authenticated using (profile_id = app_uid());

-- Only the server may mark a payment paid. Safe to call twice; a second paid attempt for the same
-- item is flagged for refund instead of being recorded as a second success.
create function finalize_payment(p_ref text, p_gateway_fee bigint, p_paid_at timestamptz) returns payments
language plpgsql security definer set search_path = public as $$
declare r payments; t timestamptz;
begin
  select * into r from payments where provider_ref = p_ref for update;
  if not found then raise exception 'unknown reference'; end if;
  if r.status = 'success' then return r; end if;
  t := coalesce(p_paid_at, now());
  begin
    update payments set status = 'success', paid_at = t, gateway_fee_kobo = p_gateway_fee,
      seconds_on_gateway = greatest(0, extract(epoch from (t - checkout_started_at))::int)
    where id = r.id returning * into r;
  exception when unique_violation then
    update payments set flag = 'duplicate_payment_needs_refund' where id = r.id returning * into r;
  end;
  return r;
end $$;
revoke execute on function finalize_payment(text, bigint, timestamptz) from public, anon, authenticated;
grant execute on function finalize_payment(text, bigint, timestamptz) to service_role;
