alter table public.support_requests
  add column if not exists recipient_scope text not null default 'platform';

alter table public.support_requests
  drop constraint if exists support_requests_sender_role_check;
alter table public.support_requests
  add constraint support_requests_sender_role_check
  check (sender_role in ('student', 'lecturer', 'institution_admin', 'super_admin'));

alter table public.support_requests
  drop constraint if exists support_requests_recipient_scope_check;
alter table public.support_requests
  add constraint support_requests_recipient_scope_check
  check (recipient_scope in ('platform', 'institution'));

drop policy if exists support_requests_select on public.support_requests;
drop policy if exists support_requests_insert on public.support_requests;
drop policy if exists support_requests_update_admin on public.support_requests;
drop policy if exists support_requests_delete_admin on public.support_requests;

create policy support_requests_select on public.support_requests
  for select to authenticated
  using (
    sender_id = app_uid()
    or app_role() = 'super_admin'
    or (
      app_role() = 'institution_admin'
      and recipient_scope = 'institution'
      and school_id = app_school()
    )
  );

create policy support_requests_insert on public.support_requests
  for insert to authenticated
  with check (
    sender_id = app_uid()
    and sender_role = app_role()
    and app_role() in ('student', 'lecturer', 'institution_admin')
    and school_id is not distinct from app_school()
    and (
      recipient_scope = 'platform'
      or (recipient_scope = 'institution' and school_id is not null)
    )
    and (
      select count(*) from public.support_requests sr
      where sr.sender_id = app_uid() and sr.status = 'open'
    ) < 3
  );

create policy support_requests_update_admin on public.support_requests
  for update to authenticated
  using (
    app_role() = 'super_admin'
    or (
      app_role() = 'institution_admin'
      and recipient_scope = 'institution'
      and school_id = app_school()
    )
  )
  with check (
    app_role() = 'super_admin'
    or (
      app_role() = 'institution_admin'
      and recipient_scope = 'institution'
      and school_id = app_school()
    )
  );

create policy support_requests_delete_admin on public.support_requests
  for delete to authenticated
  using (
    app_role() = 'super_admin'
    or (
      app_role() = 'institution_admin'
      and recipient_scope = 'institution'
      and school_id = app_school()
    )
  );

create table if not exists public.platform_presence (
  profile_id text primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

alter table public.platform_presence enable row level security;
revoke all on public.platform_presence from public, anon, authenticated;

create or replace function public.touch_platform_presence()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if app_uid() is null or not exists (
    select 1 from public.profiles
    where id = app_uid() and disabled_at is null
  ) then
    raise exception 'An active Swint account is required.';
  end if;

  insert into public.platform_presence (profile_id, last_seen_at)
  values (app_uid(), now())
  on conflict (profile_id) do update set last_seen_at = excluded.last_seen_at;
end;
$$;

create or replace function public.admin_platform_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  active_since timestamptz := now() - interval '5 minutes';
begin
  if not exists (
    select 1 from public.profiles
    where id = app_uid() and role = 'super_admin' and disabled_at is null
  ) then
    raise exception 'Only a Super Admin can view platform analytics.';
  end if;

  return jsonb_build_object(
    'active_total', (
      select count(*)
      from public.platform_presence presence
      join public.profiles profile on profile.id = presence.profile_id
      where presence.last_seen_at >= active_since and profile.disabled_at is null
    ),
    'by_role', coalesce((
      select jsonb_agg(jsonb_build_object('role', activity.role, 'active', activity.active))
      from (
        select profile.role, count(*) as active
        from public.platform_presence presence
        join public.profiles profile on profile.id = presence.profile_id
        where presence.last_seen_at >= active_since and profile.disabled_at is null
        group by profile.role
      ) activity
    ), '[]'::jsonb),
    'by_institution', coalesce((
      select jsonb_agg(jsonb_build_object(
        'school_id', activity.school_id,
        'institution', activity.institution,
        'active', activity.active
      ) order by activity.active desc, activity.institution)
      from (
        select school.id as school_id, school.short_name as institution, count(*) as active
        from public.platform_presence presence
        join public.profiles profile on profile.id = presence.profile_id
        join public.schools school on school.id = profile.school_id
        where presence.last_seen_at >= active_since and profile.disabled_at is null
        group by school.id, school.short_name
      ) activity
    ), '[]'::jsonb),
    'by_region', coalesce((
      select jsonb_agg(jsonb_build_object('region', activity.region, 'active', activity.active)
        order by activity.active desc, activity.region)
      from (
        select coalesce(nullif(btrim(school.state), ''), 'Not specified') as region, count(*) as active
        from public.platform_presence presence
        join public.profiles profile on profile.id = presence.profile_id
        left join public.schools school on school.id = profile.school_id
        where presence.last_seen_at >= active_since and profile.disabled_at is null
        group by coalesce(nullif(btrim(school.state), ''), 'Not specified')
      ) activity
    ), '[]'::jsonb),
    'updated_at', now()
  );
end;
$$;

create table if not exists public.platform_announcements (
  id uuid primary key default gen_random_uuid(),
  created_by text not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 100),
  body text not null check (char_length(trim(body)) between 3 and 500),
  scope text not null check (scope in ('all', 'institution', 'role', 'user')),
  target_school_id uuid references public.schools(id) on delete cascade,
  target_role text check (target_role is null or target_role in ('student', 'lecturer', 'institution_admin', 'super_admin')),
  target_user_id text references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint platform_announcements_scope_target_check check (
    (scope = 'all' and target_school_id is null and target_role is null and target_user_id is null)
    or (scope = 'institution' and target_school_id is not null and target_role is null and target_user_id is null)
    or (scope = 'role' and target_role is not null and target_user_id is null)
    or (scope = 'user' and target_user_id is not null and target_role is null)
  )
);

create index if not exists platform_announcements_created_idx
  on public.platform_announcements (created_at desc);
create index if not exists platform_announcements_user_idx
  on public.platform_announcements (target_user_id, created_at desc)
  where target_user_id is not null;

alter table public.platform_announcements enable row level security;
revoke all on public.platform_announcements from public, anon, authenticated;
grant select, delete on public.platform_announcements to authenticated;

create policy platform_announcements_select on public.platform_announcements
  for select to authenticated
  using (
    app_role() = 'super_admin'
    or (scope = 'all')
    or (scope = 'institution' and target_school_id = app_school())
    or (
      scope = 'role'
      and target_role = app_role()
      and (target_school_id is null or target_school_id = app_school())
    )
    or (scope = 'user' and target_user_id = app_uid())
  );

create policy platform_announcements_delete on public.platform_announcements
  for delete to authenticated
  using (
    app_role() = 'super_admin'
    or (
      app_role() = 'institution_admin'
      and created_by = app_uid()
      and target_school_id = app_school()
    )
  );

create or replace function public.create_platform_announcement(
  p_title text,
  p_body text,
  p_scope text,
  p_target_role text default null,
  p_target_school_id uuid default null,
  p_recipient_email text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_role text := app_role();
  current_school uuid := app_school();
  selected_school uuid;
  selected_user text;
  announcement_id uuid;
begin
  if current_role not in ('super_admin', 'institution_admin') or not exists (
    select 1 from public.profiles
    where id = app_uid()
      and role in ('super_admin', 'institution_admin')
      and disabled_at is null
  ) then
    raise exception 'Only an administrator can publish an announcement.';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 2 and 100
    or p_body is null or char_length(trim(p_body)) not between 3 and 500 then
    raise exception 'Enter a title (2–100 characters) and message (3–500 characters).';
  end if;
  if p_scope not in ('all', 'institution', 'role', 'user') then
    raise exception 'Choose a valid announcement audience.';
  end if;
  if current_role = 'institution_admin' and p_scope = 'all' then
    raise exception 'Institution administrators can only notify people in their institution.';
  end if;

  selected_school := case when current_role = 'institution_admin' then current_school else p_target_school_id end;
  if (
    p_scope = 'institution'
    or (p_scope = 'role' and p_target_role <> 'super_admin')
    or (p_scope = 'user' and current_role = 'institution_admin')
  ) and selected_school is null then
    raise exception 'Choose an institution for this announcement.';
  end if;
  if p_scope = 'all' then
    selected_school := null;
  end if;
  if p_scope = 'role' and p_target_role not in ('student', 'lecturer', 'institution_admin', 'super_admin') then
    raise exception 'Choose a valid recipient role.';
  end if;
  if current_role = 'institution_admin' and p_scope = 'role' and p_target_role = 'super_admin' then
    raise exception 'Institution administrators cannot target the Super Admin role.';
  end if;
  if p_scope = 'user' then
    select profile.id into selected_user
    from public.profiles profile
    where lower(profile.email) = lower(trim(coalesce(p_recipient_email, '')))
      and (current_role = 'super_admin' or profile.school_id = current_school)
      and (selected_school is null or profile.school_id = selected_school)
      and profile.disabled_at is null
    limit 1;
    if selected_user is null then
      raise exception 'No active account with that email was found in the selected institution.';
    end if;
  end if;

  insert into public.platform_announcements (
    created_by, title, body, scope, target_school_id, target_role, target_user_id
  ) values (
    app_uid(), trim(p_title), trim(p_body), p_scope,
    selected_school, case when p_scope = 'role' then p_target_role else null end,
    selected_user
  ) returning id into announcement_id;

  return announcement_id;
end;
$$;

revoke all on function public.touch_platform_presence() from public, anon;
grant execute on function public.touch_platform_presence() to authenticated;
revoke all on function public.admin_platform_analytics() from public, anon;
grant execute on function public.admin_platform_analytics() to authenticated;
revoke all on function public.create_platform_announcement(text, text, text, text, uuid, text) from public, anon;
grant execute on function public.create_platform_announcement(text, text, text, text, uuid, text) to authenticated;

alter table public.profiles add column if not exists avatar_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 3145728, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy profile_photos_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = public.app_uid()
  );

create policy profile_photos_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = public.app_uid()
  );

create or replace function public.set_my_profile_photo(p_object_path text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_object_path is null
    or split_part(p_object_path, '/', 1) <> app_uid()
    or split_part(p_object_path, '/', 2) !~ '^[A-Za-z0-9._-]+\.jpg$'
    or split_part(p_object_path, '/', 3) <> '' then
    raise exception 'The photo path is invalid.';
  end if;

  update public.profiles set avatar_path = p_object_path where id = app_uid();
  if not found then
    raise exception 'Your account profile could not be found.';
  end if;
end;
$$;

revoke all on function public.set_my_profile_photo(text) from public, anon;
grant execute on function public.set_my_profile_photo(text) to authenticated;
