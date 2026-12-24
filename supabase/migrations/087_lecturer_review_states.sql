alter table public.profiles
  add column lecturer_approval_status text not null default 'pending',
  add column lecturer_reviewed_at timestamptz,
  add column lecturer_reviewed_by text references public.profiles(id) on delete set null;

alter table public.profiles
  add constraint profiles_lecturer_approval_status_check
  check (lecturer_approval_status in ('pending', 'approved', 'rejected', 'revoked'));

update public.profiles
set lecturer_approval_status = case when approved then 'approved' else 'pending' end
where role = 'lecturer';

create index profiles_lecturer_review_queue_idx
  on public.profiles(school_id, lecturer_approval_status)
  where role = 'lecturer' and disabled_at is null;

create or replace function public.admin_review_lecturer(
  p_profile_id text,
  p_decision text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester_role text := public.app_role();
  requester_school uuid := public.app_school();
  lecturer public.profiles%rowtype;
  next_status text;
begin
  if requester_role is null or requester_role not in ('super_admin', 'institution_admin') then
    raise exception 'Only a Super Admin or institution administrator can review lecturer accounts.';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject', 'revoke') then
    raise exception 'Choose approve, reject, or revoke.';
  end if;

  select * into lecturer
  from public.profiles
  where id = p_profile_id
    and role = 'lecturer'
    and disabled_at is null
  for update;
  if not found then
    raise exception 'Active lecturer account not found.';
  end if;
  if requester_role = 'institution_admin' and lecturer.school_id is distinct from requester_school then
    raise exception 'You can only review lecturers from your institution.';
  end if;

  next_status := case p_decision
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    else 'revoked'
  end;

  if lecturer.lecturer_approval_status = next_status then
    return next_status;
  end if;
  if p_decision = 'approve' and lecturer.lecturer_approval_status not in ('pending', 'revoked') then
    raise exception 'This lecturer request is no longer pending.';
  elsif p_decision = 'reject' and lecturer.lecturer_approval_status <> 'pending' then
    raise exception 'Only a pending lecturer request can be declined.';
  elsif p_decision = 'revoke' and lecturer.lecturer_approval_status <> 'approved' then
    raise exception 'Only an approved lecturer can have approval revoked.';
  end if;

  update public.profiles
  set approved = (next_status = 'approved'),
      lecturer_approval_status = next_status,
      lecturer_reviewed_at = now(),
      lecturer_reviewed_by = public.app_uid()
  where id = lecturer.id;
  return next_status;
end;
$$;

revoke all on function public.admin_review_lecturer(text, text) from public, anon;
grant execute on function public.admin_review_lecturer(text, text) to authenticated;

create or replace function public.admin_set_lecturer_approval(
  p_profile_id text,
  p_approved boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_status text;
begin
  if p_approved is null then
    raise exception 'Choose whether to approve this lecturer.';
  end if;
  if p_approved then
    perform public.admin_review_lecturer(p_profile_id, 'approve');
  else
    select lecturer_approval_status into current_status
    from public.profiles
    where id = p_profile_id and role = 'lecturer' and disabled_at is null;
    if current_status is null then raise exception 'Active lecturer account not found.'; end if;
    perform public.admin_review_lecturer(
      p_profile_id,
      case when current_status = 'approved' then 'revoke' else 'reject' end
    );
  end if;
end;
$$;

create or replace function public.institution_admin_set_lecturer_approval(
  p_profile_id text,
  p_approved boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_status text;
begin
  if p_approved is null then
    raise exception 'Choose whether to approve this lecturer.';
  end if;
  if p_approved then
    perform public.admin_review_lecturer(p_profile_id, 'approve');
  else
    select lecturer_approval_status into current_status
    from public.profiles
    where id = p_profile_id
      and role = 'lecturer'
      and school_id = public.app_school()
      and disabled_at is null;
    if current_status is null then raise exception 'Active lecturer account not found in your institution.'; end if;
    perform public.admin_review_lecturer(
      p_profile_id,
      case when current_status = 'approved' then 'revoke' else 'reject' end
    );
  end if;
end;
$$;

revoke all on function public.admin_set_lecturer_approval(text, boolean) from public, anon;
grant execute on function public.admin_set_lecturer_approval(text, boolean) to authenticated;
revoke all on function public.institution_admin_set_lecturer_approval(text, boolean) from public, anon;
grant execute on function public.institution_admin_set_lecturer_approval(text, boolean) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'profiles'
    ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end;
$$;
