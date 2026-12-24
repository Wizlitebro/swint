create table public.passkey_credentials (
  credential_id text primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  device_type text not null check (device_type in ('singleDevice', 'multiDevice')),
  backed_up boolean not null default false,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index passkey_credentials_user_id_idx on public.passkey_credentials(user_id);

alter table public.passkey_credentials enable row level security;
revoke all on public.passkey_credentials from anon, authenticated;
grant all on public.passkey_credentials to service_role;

create table public.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  purpose text not null check (purpose in ('registration', 'authentication')),
  user_id text references public.profiles(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index passkey_challenges_expires_at_idx on public.passkey_challenges(expires_at);

alter table public.passkey_challenges enable row level security;
revoke all on public.passkey_challenges from anon, authenticated;
grant all on public.passkey_challenges to service_role;
