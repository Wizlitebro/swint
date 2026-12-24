alter table public.schools
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by text references public.profiles(id) on delete set null;

alter table public.schools
  drop constraint if exists schools_name_key;

create unique index if not exists schools_name_active_unique
  on public.schools(name)
  where deleted_at is null;

create or replace function public.delete_institution(
  p_school_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester text := public.app_uid();
begin
  if public.app_role() is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can delete an institution.';
  end if;

  update public.schools
  set active = false,
      deleted_at = coalesce(deleted_at, now()),
      deleted_by = coalesce(deleted_by, requester)
  where id = p_school_id
    and deleted_at is null;

  if not found then
    raise exception 'Institution not found or already deleted.';
  end if;
end;
$$;

revoke all on function public.delete_institution(uuid) from public, anon, authenticated;
grant execute on function public.delete_institution(uuid) to authenticated;

create or replace function public.admin_schools_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Not allowed';
  end if;

  return (
    select coalesce(jsonb_agg(row_to_json(t) order by t.payments desc, t.name), '[]')
    from (
      select
        s.id,
        s.name,
        s.short_name,
        s.state,
        s.active,
        (select count(*) from profiles p where p.school_id = s.id and p.role = 'student') as students,
        (select count(*) from profiles p where p.school_id = s.id and p.role = 'lecturer' and p.approved) as lecturers,
        (select count(*) from payments y where y.school_id = s.id and y.status = 'success') as payments,
        (select count(distinct y.payer_id) from payments y where y.school_id = s.id and y.status = 'success') as payers,
        (select coalesce(sum(y.total_kobo), 0) from payments y where y.school_id = s.id and y.status = 'success') as volume_kobo
      from schools s
      where s.deleted_at is null
    ) t
  );
end;
$$;
