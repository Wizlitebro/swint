-- Lightweight feedback, complaints & approval requests (single-row tickets, no chat bloat).
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete set null,
  sender_id text not null references public.profiles(id) on delete cascade,
  sender_role text not null check (sender_role in ('student', 'lecturer')),
  kind text not null check (kind in ('feedback', 'complaint', 'approval_request')),
  subject text not null check (char_length(trim(subject)) between 2 and 120),
  body text not null check (char_length(trim(body)) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'approved', 'resolved')),
  admin_response text check (admin_response is null or char_length(admin_response) <= 400),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists support_requests_sender_idx on public.support_requests (sender_id, created_at desc);
create index if not exists support_requests_status_idx on public.support_requests (status, created_at desc);

alter table public.support_requests enable row level security;

create policy support_requests_select on public.support_requests
  for select to authenticated
  using (sender_id = app_uid() or app_role() = 'super_admin');

create policy support_requests_insert on public.support_requests
  for insert to authenticated
  with check (
    sender_id = app_uid()
    and app_role() in ('student', 'lecturer')
    and sender_role = app_role()
    and (
      select count(*) from public.support_requests sr
      where sr.sender_id = app_uid() and sr.status = 'open'
    ) < 3
  );

create policy support_requests_update_admin on public.support_requests
  for update to authenticated
  using (app_role() = 'super_admin')
  with check (app_role() = 'super_admin');

-- Purge resolved/approved tickets older than 30 days whenever a new ticket is submitted
create or replace function public.prune_old_support_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.support_requests
  where status in ('approved', 'resolved')
    and coalesce(resolved_at, created_at) < now() - interval '30 days';
  return new;
end $$;

drop trigger if exists trg_prune_support_requests on public.support_requests;
create trigger trg_prune_support_requests
  after insert on public.support_requests
  for each statement execute function public.prune_old_support_requests();