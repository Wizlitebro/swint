create table if not exists public.creator_payment_accounts (
  id uuid primary key default gen_random_uuid(),
  creator_id text not null references public.profiles(id) on delete cascade,
  gateway text not null check (gateway in ('opay', 'paystack', 'flutterwave')),
  subaccount_id text,
  mode text not null check (mode in ('subaccount', 'platform_ledger_only')),
  bank_code text,
  bank_name text,
  account_number text,
  account_last4 text,
  account_name text,
  is_verified boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, gateway),
  check (
    (gateway = 'opay' and mode = 'platform_ledger_only' and subaccount_id is null)
    or (gateway in ('paystack', 'flutterwave') and mode = 'subaccount')
  )
);

alter table public.creator_payment_accounts enable row level security;
drop policy if exists creator_payment_accounts_read on public.creator_payment_accounts;
create policy creator_payment_accounts_read on public.creator_payment_accounts
  for select to authenticated
  using (
    creator_id = app_uid()
    or app_role() = 'super_admin'
    or exists (
      select 1
      from public.course_reps rep
      join public.courses course on course.id = rep.course_id
      where rep.student_id = creator_payment_accounts.creator_id
        and course.lecturer_id = app_uid()
    )
  );

revoke insert, update, delete on public.creator_payment_accounts from anon, authenticated;
grant select on public.creator_payment_accounts to authenticated;
comment on column public.creator_payment_accounts.account_number is
  'AES-GCM ciphertext produced by the payout Edge Function; never store the account number in plaintext.';

create or replace view public.available_creator_payment_options as
select creator_id, gateway, mode
from public.creator_payment_accounts
where is_active and is_verified;
grant select on public.available_creator_payment_options to authenticated;

insert into public.creator_payment_accounts (
  creator_id, gateway, subaccount_id, mode, bank_code, bank_name,
  account_last4, account_name, is_verified, is_active, created_at, updated_at
)
select profile_id, 'paystack', paystack_subaccount_code, 'subaccount', bank_code, bank_name,
       account_last4, account_name, true, true, updated_at, updated_at
from public.payout_accounts
where paystack_subaccount_code is not null
on conflict (creator_id, gateway) do nothing;

insert into public.creator_payment_accounts (
  creator_id, gateway, subaccount_id, mode, bank_code, bank_name,
  account_last4, account_name, is_verified, is_active, created_at, updated_at
)
select profile_id, 'flutterwave', flutterwave_subaccount_id, 'subaccount', bank_code, bank_name,
       account_last4, account_name, true, true, updated_at, updated_at
from public.payout_accounts
where flutterwave_subaccount_id is not null
on conflict (creator_id, gateway) do nothing;

alter table public.items
  add column if not exists selected_gateway text,
  add column if not exists is_draft boolean not null default false;

update public.items
set selected_gateway = providers[1]
where selected_gateway is null and cardinality(providers) > 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'items_selected_gateway_check'
      and conrelid = 'public.items'::regclass
  ) then
    alter table public.items
      add constraint items_selected_gateway_check
      check (selected_gateway is null or selected_gateway = any(providers));
  end if;
end $$;

create index if not exists creator_payment_accounts_active_gateway_idx
  on public.creator_payment_accounts (creator_id, gateway)
  where is_active and is_verified;

do $$
declare
  existing_qual text;
begin
  select pg_get_expr(policy.polqual, policy.polrelid)
  into existing_qual
  from pg_policy policy
  join pg_class relation on relation.oid = policy.polrelid
  join pg_namespace namespace on namespace.oid = relation.relnamespace
  where namespace.nspname = 'public'
    and relation.relname = 'items'
    and policy.polname = 'items_read';

  if existing_qual is null then
    raise exception 'Could not find the existing items_read policy to protect drafts.';
  end if;

  execute 'drop policy items_read on public.items';
  execute format(
    'create policy items_read on public.items for select to authenticated using ((not is_draft or created_by = app_uid() or app_role() = ''super_admin'') and (%s))',
    existing_qual
  );
end $$;

grant update (status, is_draft, providers, selected_gateway) on public.items to authenticated;
