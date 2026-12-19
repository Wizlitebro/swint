alter table public.support_requests
  add column if not exists recipient_id text references public.profiles(id) on delete cascade;

drop policy if exists support_requests_select on public.support_requests;
create policy support_requests_select on public.support_requests
  for select to authenticated
  using (
    app_role() = 'super_admin'
    or sender_id = app_uid()
    or recipient_id = app_uid()
  );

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
