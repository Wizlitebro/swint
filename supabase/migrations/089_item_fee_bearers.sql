alter table public.items
  add column platform_fee_bearer text
    check (platform_fee_bearer is null or platform_fee_bearer in ('payer', 'payee')),
  add column provider_fee_bearer text not null default 'payee'
    check (provider_fee_bearer in ('payer', 'payee'));

alter table public.payments
  add column estimated_gateway_fee_kobo bigint not null default 0
    check (estimated_gateway_fee_kobo >= 0);
