create table if not exists public.platform_pwa_installs (
  install_id uuid primary key,
  device_type text not null check (device_type in ('mobile', 'desktop', 'tablet')),
  installed_at timestamptz not null default now()
);

alter table public.platform_pwa_installs enable row level security;
revoke all on public.platform_pwa_installs from public, anon, authenticated;

create or replace function public.record_platform_pwa_install(
  p_install_id uuid,
  p_device_type text
)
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
  if p_install_id is null then
    raise exception 'A valid installation ID is required.';
  end if;
  if p_device_type is null or p_device_type not in ('mobile', 'desktop', 'tablet') then
    raise exception 'A valid device category is required.';
  end if;

  insert into public.platform_pwa_installs (install_id, device_type)
  values (p_install_id, p_device_type)
  on conflict (install_id) do nothing;
end;
$$;

revoke all on function public.record_platform_pwa_install(uuid, text) from public, anon;
grant execute on function public.record_platform_pwa_install(uuid, text) to authenticated;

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
    'registered_total', (
      select count(*) from public.profiles where disabled_at is null
    ),
    'downloads_total', (
      select count(*) from public.platform_download_events
    ),
    'downloads_by_device', coalesce((
      select jsonb_agg(jsonb_build_object(
        'device', devices.device_type,
        'downloads', coalesce(counts.downloads, 0)
      ) order by devices.sort_order)
      from (values ('mobile', 1), ('desktop', 2), ('tablet', 3)) as devices(device_type, sort_order)
      left join (
        select device_type, count(*) as downloads
        from public.platform_download_events
        group by device_type
      ) counts on counts.device_type = devices.device_type
    ), '[]'::jsonb),
    'pwa_installs_total', (
      select count(*) from public.platform_pwa_installs
    ),
    'pwa_installs_by_device', coalesce((
      select jsonb_agg(jsonb_build_object(
        'device', devices.device_type,
        'installs', coalesce(counts.installs, 0)
      ) order by devices.sort_order)
      from (values ('mobile', 1), ('desktop', 2), ('tablet', 3)) as devices(device_type, sort_order)
      left join (
        select device_type, count(*) as installs
        from public.platform_pwa_installs
        group by device_type
      ) counts on counts.device_type = devices.device_type
    ), '[]'::jsonb),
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
    'by_location', coalesce((
      select jsonb_agg(jsonb_build_object(
        'latitude', activity.latitude,
        'longitude', activity.longitude,
        'active', activity.active
      ) order by activity.active desc)
      from (
        select presence.latitude, presence.longitude, count(*) as active
        from public.platform_presence presence
        join public.profiles profile on profile.id = presence.profile_id
        where presence.last_seen_at >= active_since
          and presence.latitude is not null
          and presence.longitude is not null
          and profile.disabled_at is null
        group by presence.latitude, presence.longitude
      ) activity
    ), '[]'::jsonb),
    'updated_at', now()
  );
end;
$$;

revoke all on function public.admin_platform_analytics() from public, anon;
grant execute on function public.admin_platform_analytics() to authenticated;
