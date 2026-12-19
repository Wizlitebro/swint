create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'schools', (select count(*) from schools),
    'students', (select count(*) from profiles where role = 'student'),
    'lecturers', (select count(*) from profiles where role = 'lecturer' and approved),
    'payments', (select count(*) from payments where status = 'success'),
    'volume_kobo', (select coalesce(sum(total_kobo), 0) from payments where status = 'success'),
    'fees_kobo', (select coalesce(sum(platform_fee_collected_kobo), 0) from payments where status = 'success'),
    'avg_seconds', (select round(avg(seconds_on_gateway)) from payments where status = 'success'),
    'held_kobo', (select coalesce(sum(total_kobo - fee_kobo), 0) from payments where status = 'success' and settlement = 'held' and held_settled_at is null),
    'flagged', (select count(*) from payments where flag is not null),
    'by_provider', (
      select coalesce(jsonb_object_agg(provider, c), '{}'::jsonb)
      from (
        select provider, count(*)::bigint c
        from payments
        where status = 'success'
        group by provider
      ) provider_counts
    )
  );
end $$;

revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
