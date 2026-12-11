-- Receipt sharing follows the payment and account-deletion migrations.
create table public.receipt_shares (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  payment_id uuid not null references public.payments(id) on delete cascade,
  payer_id text not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index receipt_shares_payment_id_active
  on public.receipt_shares(payment_id)
  where revoked_at is null;

alter table public.receipt_shares enable row level security;
revoke all on table public.receipt_shares from public, anon, authenticated;
grant all on table public.receipt_shares to service_role;
