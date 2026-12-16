create or replace function public.update_my_lecturer_academic_profile(
  p_school_id uuid,
  p_academic_unit_id uuid,
  p_department_id uuid,
  p_archive_items boolean
) returns void language plpgsql security definer set search_path = public as $$
declare current_profile public.profiles%rowtype;
begin
  if app_role() is distinct from 'lecturer' or not app_approved() then
    raise exception 'Only approved lecturers can update this information.';
  end if;

  select * into current_profile
  from public.profiles
  where id = app_uid()
  for update;
  if not found then raise exception 'Lecturer profile not found.'; end if;
  if p_school_id is distinct from current_profile.school_id then
    raise exception 'Institution changes require a complaint through Support for Super Admin review.';
  end if;
  if not exists (select 1 from public.schools where id = current_profile.school_id and active) then
    raise exception 'Your institution is unavailable. Contact Super Admin through Support.';
  end if;
  if not exists (
    select 1 from public.academic_units
    where id = p_academic_unit_id and school_id = current_profile.school_id and active
  ) then
    raise exception 'Choose an active faculty or school at your institution.';
  end if;
  if not exists (
    select 1 from public.departments
    where id = p_department_id
      and school_id = current_profile.school_id
      and academic_unit_id = p_academic_unit_id
  ) then
    raise exception 'Choose a department under your faculty or school.';
  end if;

  if current_profile.academic_unit_id = p_academic_unit_id
    and current_profile.department_id = p_department_id then
    return;
  end if;

  update public.profiles
  set academic_unit_id = p_academic_unit_id,
      department_id = p_department_id
  where id = app_uid();
end
$$;

revoke all on function public.change_my_lecturer_school(uuid, boolean) from public, anon, authenticated;
revoke all on function public.admin_change_lecturer_school(text, uuid, boolean) from public, anon, authenticated;

create or replace function public.admin_set_lecturer_approval(
  p_profile_id text,
  p_approved boolean
) returns void language plpgsql security definer set search_path = public as $$
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Not allowed.';
  end if;
  if p_approved is null then
    raise exception 'Choose whether to approve this lecturer.';
  end if;

  update public.profiles
  set approved = p_approved
  where id = p_profile_id
    and role = 'lecturer'
    and disabled_at is null;
  if not found then raise exception 'Active lecturer account not found.'; end if;
end
$$;

create or replace function public.admin_change_lecturer_school_from_support(
  p_profile_id text,
  p_school_id uuid,
  p_archive_items boolean,
  p_support_request_id uuid,
  p_admin_response text
) returns void language plpgsql security definer set search_path = public as $$
declare
  current_school uuid;
  complaint public.support_requests%rowtype;
  response_text text;
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Not allowed.';
  end if;

  select * into complaint
  from public.support_requests
  where id = p_support_request_id
    and sender_id = p_profile_id
    and sender_role = 'lecturer'
    and kind = 'complaint'
    and status = 'open'
  for update;
  if not found then
    raise exception 'An open lecturer complaint is required to change an institution.';
  end if;

  if not exists (select 1 from public.schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;

  select school_id into current_school
  from public.profiles
  where id = p_profile_id
    and role = 'lecturer'
    and disabled_at is null
  for update;
  if not found then raise exception 'Active lecturer account not found.'; end if;
  if current_school is not distinct from p_school_id then
    raise exception 'Choose a different institution.';
  end if;

  response_text := coalesce(
    nullif(btrim(p_admin_response), ''),
    'Your institution was updated following your Support complaint. Please select your faculty and department again in Account.'
  );
  if char_length(response_text) > 400 then
    raise exception 'The support response must be 400 characters or fewer.';
  end if;

  update public.profiles
  set school_id = p_school_id,
      academic_unit_id = null,
      department_id = null
  where id = p_profile_id;

  if p_archive_items then
    update public.items
    set archived_at = now(), status = 'closed'
    where created_by = p_profile_id and archived_at is null;
  end if;

  update public.support_requests
  set status = 'resolved',
      admin_response = response_text,
      resolved_at = now()
  where id = p_support_request_id;
end
$$;

revoke all on function public.admin_set_lecturer_approval(text, boolean) from public, anon, authenticated;
grant execute on function public.admin_set_lecturer_approval(text, boolean) to authenticated;

revoke all on function public.admin_change_lecturer_school_from_support(text, uuid, boolean, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_change_lecturer_school_from_support(text, uuid, boolean, uuid, text) to authenticated;

revoke update on table public.profiles from public, anon, authenticated;
grant update (color_mode) on table public.profiles to authenticated;
