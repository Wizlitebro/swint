-- Allow longer announcements while keeping a practical per-message limit.
alter table public.platform_announcements
  drop constraint if exists platform_announcements_body_check;
alter table public.platform_announcements
  add constraint platform_announcements_body_length_check
  check (char_length(trim(body)) between 3 and 10000);

create extension if not exists pg_cron with schema pg_catalog;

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
  requester_role text;
  requester_school uuid;
  selected_school uuid;
  selected_user text;
  announcement_id uuid;
begin
  select profile.role, profile.school_id
    into requester_role, requester_school
  from public.profiles as profile
  where profile.id = public.app_uid()
    and profile.disabled_at is null;

  if requester_role is null or requester_role not in ('super_admin', 'institution_admin') then
    raise exception 'Only an administrator can publish an announcement.';
  end if;
  if p_title is null or char_length(trim(p_title)) not between 2 and 100
    or p_body is null or char_length(trim(p_body)) not between 3 and 10000 then
    raise exception 'Enter a title (2–100 characters) and message (3–10,000 characters).';
  end if;
  if p_scope not in ('all', 'institution', 'role', 'user') then
    raise exception 'Choose a valid announcement audience.';
  end if;
  if requester_role = 'institution_admin' and p_scope = 'all' then
    raise exception 'Institution administrators can only notify people in their institution.';
  end if;

  selected_school := case when requester_role = 'institution_admin' then requester_school else p_target_school_id end;
  if (
    p_scope = 'institution'
    or (p_scope = 'role' and p_target_role <> 'super_admin')
    or (p_scope = 'user' and requester_role = 'institution_admin')
  ) and selected_school is null then
    raise exception 'Choose an institution for this announcement.';
  end if;
  if p_scope = 'all' then
    selected_school := null;
  end if;
  if p_scope = 'role' and p_target_role not in ('student', 'lecturer', 'institution_admin', 'super_admin') then
    raise exception 'Choose a valid recipient role.';
  end if;
  if requester_role = 'institution_admin' and p_scope = 'role' and p_target_role = 'super_admin' then
    raise exception 'Institution administrators cannot target the Super Admin role.';
  end if;
  if p_scope = 'user' then
    select profile.id into selected_user
    from public.profiles as profile
    where lower(profile.email) = lower(trim(coalesce(p_recipient_email, '')))
      and (requester_role = 'super_admin' or profile.school_id = requester_school)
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
    public.app_uid(), trim(p_title), trim(p_body), p_scope,
    selected_school, case when p_scope = 'role' then p_target_role else null end,
    selected_user
  ) returning id into announcement_id;

  return announcement_id;
end;
$$;

revoke all on function public.create_platform_announcement(text, text, text, text, uuid, text) from public, anon;
grant execute on function public.create_platform_announcement(text, text, text, text, uuid, text) to authenticated;

do $$
declare
  existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'delete-expired-platform-announcements'
  loop
    perform cron.unschedule(existing_job);
  end loop;

  perform cron.schedule(
    'delete-expired-platform-announcements',
    '*/10 * * * *',
    $job$
      delete from public.platform_announcements
      where created_at <= now() - interval '7 days';
    $job$
  );
end;
$$;
