-- Keep only the user's latest rounded location while sharing remains enabled.
-- The user-facing stop action deletes it through clear_my_platform_location().
do $$
declare existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'clear-expired-platform-locations'
  loop
    perform cron.unschedule(existing_job);
  end loop;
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
