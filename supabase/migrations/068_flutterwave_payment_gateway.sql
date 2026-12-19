alter table public.payments
  drop constraint if exists payments_provider_check;

alter table public.payments
  add constraint payments_provider_check
  check (provider in ('paystack', 'opay', 'flutterwave'));

alter table public.payments
  add column if not exists provider_tx_id text;

alter table public.payout_accounts
  add column if not exists flutterwave_subaccount_id text;

alter table public.payout_accounts
  add column if not exists account_fingerprint text;

insert into public.platform_settings (key, value)
values ('payments', '{"paystack_enabled": true, "opay_enabled": true, "flutterwave_enabled": false}'::jsonb)
on conflict (key) do nothing;

update public.platform_settings
set value = value || jsonb_build_object(
  'paystack_enabled', coalesce(value->'paystack_enabled', 'true'::jsonb),
  'flutterwave_enabled', coalesce(value->'flutterwave_enabled', 'false'::jsonb)
), updated_at = now()
where key = 'payments';
