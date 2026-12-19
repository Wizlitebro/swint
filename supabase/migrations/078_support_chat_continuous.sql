create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  support_request_id uuid not null references public.support_requests(id) on delete cascade,
  sender_id text not null references public.profiles(id) on delete cascade,
  sender_role text not null,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.support_requests
  add column if not exists recipient_id text references public.profiles(id) on delete cascade;

create index if not exists support_messages_thread_idx
  on public.support_messages (support_request_id, created_at);

alter table public.support_messages enable row level security;

drop policy if exists support_messages_select on public.support_messages;
create policy support_messages_select on public.support_messages
  for select to authenticated
  using (
    app_role() = 'super_admin'
    or exists (
      select 1
      from public.support_requests r
      where r.id = support_request_id
        and (r.sender_id = app_uid() or r.recipient_id = app_uid())
    )
  );

drop policy if exists support_messages_insert on public.support_messages;
create policy support_messages_insert on public.support_messages
  for insert to authenticated
  with check (
    sender_id = app_uid()
    and (
      app_role() = 'super_admin'
      or exists (
        select 1
        from public.support_requests r
        where r.id = support_request_id
          and (r.sender_id = app_uid() or r.recipient_id = app_uid())
      )
    )
  );

drop policy if exists support_messages_delete_admin on public.support_messages;
create policy support_messages_delete_admin on public.support_messages
  for delete to authenticated
  using (app_role() = 'super_admin');

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'support_requests'
  ) then
    alter publication supabase_realtime add table public.support_requests;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'support_messages'
  ) then
    alter publication supabase_realtime add table public.support_messages;
  end if;
end $$;

drop policy if exists support_requests_insert on public.support_requests;
create policy support_requests_insert on public.support_requests
  for insert to authenticated
  with check (
    sender_id = app_uid()
    and sender_role = app_role()
    and app_role() in ('student', 'lecturer', 'institution_admin', 'super_admin')
    and (
      app_role() = 'super_admin'
      or school_id is not distinct from app_school()
    )
    and (
      recipient_scope = 'platform'
      or (recipient_scope = 'institution' and school_id is not null)
    )
    and (
      app_role() = 'super_admin'
      or (
        select count(*) from public.support_requests sr
        where sr.sender_id = app_uid() and sr.status = 'open'
      ) < 3
    )
  );

drop policy if exists support_requests_delete_admin on public.support_requests;
create policy support_requests_delete_admin on public.support_requests
  for delete to authenticated
  using (app_role() = 'super_admin');

drop policy if exists support_requests_select on public.support_requests;
create policy support_requests_select on public.support_requests
  for select to authenticated
  using (
    app_role() = 'super_admin'
    or sender_id = app_uid()
    or recipient_id = app_uid()
  );
