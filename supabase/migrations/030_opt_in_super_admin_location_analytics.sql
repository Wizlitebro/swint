-- Store only the latest opt-in, coarse location for a short retention window.
alter table public.platform_presence
  add column if not exists latitude numeric(3, 1),
  add column if not exists longitude numeric(4, 1),
  add column if not exists location_updated_at timestamptz;

alter table public.platform_presence
  drop constraint if exists platform_presence_location_range_check;
alter table public.platform_presence
  add constraint platform_presence_location_range_check
  check (
    (latitude is null and longitude is null and location_updated_at is null)
    or (
      latitude between -90 and 90
      and longitude between -180 and 180
      and location_updated_at is not null
    )
  );

create or replace function public.share_my_platform_location(
  p_latitude double precision,
  p_longitude double precision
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
  if p_latitude is null or p_longitude is null
    or p_latitude not between -90 and 90
    or p_longitude not between -180 and 180 then
    raise exception 'A valid location is required.';
  end if;

  insert into public.platform_presence (
    profile_id, last_seen_at, latitude, longitude, location_updated_at
  ) values (
    app_uid(), now(), round(p_latitude::numeric, 1), round(p_longitude::numeric, 1), now()
  )
  on conflict (profile_id) do update set
    last_seen_at = excluded.last_seen_at,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    location_updated_at = excluded.location_updated_at;
end;
$$;

create or replace function public.clear_my_platform_location()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.platform_presence
  set latitude = null, longitude = null, location_updated_at = null
  where profile_id = app_uid();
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
          and presence.location_updated_at >= now() - interval '24 hours'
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

revoke all on function public.share_my_platform_location(double precision, double precision) from public, anon;
grant execute on function public.share_my_platform_location(double precision, double precision) to authenticated;
revoke all on function public.clear_my_platform_location() from public, anon;
grant execute on function public.clear_my_platform_location() to authenticated;
revoke all on function public.admin_platform_analytics() from public, anon;
grant execute on function public.admin_platform_analytics() to authenticated;

create extension if not exists pg_cron with schema pg_catalog;
do $$
declare existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'clear-expired-platform-locations'
  loop
    perform cron.unschedule(existing_job);
  end loop;
  perform cron.schedule(
    'clear-expired-platform-locations',
    '*/10 * * * *',
    $job$
      update public.platform_presence
      set latitude = null, longitude = null, location_updated_at = null
      where location_updated_at <= now() - interval '24 hours';
    $job$
  );
end;
$$;
