-- Admin-managed account access, lecturer institution changes, and archived collections.
alter table public.profiles add column disabled_at timestamptz;
alter table public.items add column archived_at timestamptz;
create index items_archived_at_idx on public.items (archived_at) where archived_at is not null;

-- A lecturer may reuse a course code after moving to another institution.
alter table public.courses drop constraint if exists courses_lecturer_id_code_key;
alter table public.courses add constraint courses_lecturer_school_code_key unique (lecturer_id, school_id, code);

create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select case when disabled_at is null then role end from profiles where id = app_uid()
$$;

create or replace function public.app_school() returns uuid
language sql stable security definer set search_path = public as $$
  select case when disabled_at is null then school_id end from profiles where id = app_uid()
$$;

create or replace function public.app_approved() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select approved and disabled_at is null from profiles where id = app_uid()), false)
$$;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (
  app_role() = 'super_admin' or (id = app_uid() and app_role() is not null)
);

drop policy if exists profiles_rep_read on public.profiles;
create policy profiles_rep_read on public.profiles for select to authenticated using (
  app_role() = 'lecturer' and app_approved()
  and id in (select student_id from course_reps where assigned_by = app_uid())
);

drop policy if exists courses_update on public.courses;
create policy courses_update on public.courses for update to authenticated using (
  lecturer_id = app_uid() and app_role() = 'lecturer' and app_approved()
);

drop policy if exists reps_read on public.course_reps;
create policy reps_read on public.course_reps for select to authenticated using (
  app_role() is not null and (student_id = app_uid() or assigned_by = app_uid() or app_role() = 'super_admin')
);

drop policy if exists reps_remove on public.course_reps;
create policy reps_remove on public.course_reps for delete to authenticated using (
  assigned_by = app_uid() and app_role() = 'lecturer' and app_approved()
);

drop policy if exists items_update on public.items;
create policy items_update on public.items for update to authenticated using (
  created_by = app_uid() and app_role() in ('student', 'lecturer')
  and (app_role() = 'student' or app_approved())
);

drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated using (
  app_role() is not null and (payer_id = app_uid() or payee_id = app_uid() or app_role() = 'super_admin')
);

drop policy if exists payout_read on public.payout_accounts;
create policy payout_read on public.payout_accounts for select to authenticated using (
  profile_id = app_uid() and app_role() is not null
);

drop policy if exists enr_read on public.enrollments;
create policy enr_read on public.enrollments for select to authenticated using (
  app_role() is not null and (
    student_id = app_uid() or app_role() = 'super_admin'
    or exists (select 1 from courses c where c.id = course_id and c.lecturer_id = app_uid())
  )
);

drop policy if exists enr_leave on public.enrollments;
create policy enr_leave on public.enrollments for delete to authenticated using (
  student_id = app_uid() and app_role() = 'student'
);

drop policy if exists items_read on public.items;
create policy items_read on public.items for select to authenticated using (
  app_role() is not null and (
    app_role() = 'super_admin'
    or (archived_at is null and (school_id = app_school() or created_by = app_uid()))
    or (created_by = app_uid() and app_role() = 'lecturer')
  )
);

create or replace function public.change_my_lecturer_school(p_school_id uuid, p_archive_items boolean)
returns void language plpgsql security definer set search_path = public as $$
declare current_school uuid;
begin
  if app_role() is distinct from 'lecturer' or not app_approved() then
    raise exception 'Only approved lecturers can change their institution.';
  end if;
  if not exists (select 1 from schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;
  select school_id into current_school from profiles where id = app_uid() for update;
  if current_school = p_school_id then raise exception 'Choose a different institution.'; end if;
  update profiles set school_id = p_school_id, department_id = null where id = app_uid();
  if p_archive_items then
    update items set archived_at = now(), status = 'closed'
    where created_by = app_uid() and archived_at is null;
  end if;
end $$;

create or replace function public.admin_change_lecturer_school(
  p_profile_id text, p_school_id uuid, p_archive_items boolean
) returns void language plpgsql security definer set search_path = public as $$
declare current_school uuid;
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed.'; end if;
  if not exists (select 1 from schools where id = p_school_id and active) then
    raise exception 'Choose an active institution.';
  end if;
  select school_id into current_school from profiles
  where id = p_profile_id and role = 'lecturer' and disabled_at is null
  for update;
  if not found then raise exception 'Active lecturer account not found.'; end if;
  if current_school = p_school_id then raise exception 'Choose a different institution.'; end if;
  update profiles set school_id = p_school_id, department_id = null where id = p_profile_id;
  if p_archive_items then
    update items set archived_at = now(), status = 'closed'
    where created_by = p_profile_id and archived_at is null;
  end if;
end $$;

create or replace function public.admin_set_account_enabled(p_profile_id text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
declare target_role text;
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed.'; end if;
  if p_profile_id = app_uid() then raise exception 'You cannot disable your own account.'; end if;
  select role into target_role from profiles where id = p_profile_id for update;
  if not found or target_role not in ('student', 'lecturer') then
    raise exception 'Student or lecturer account not found.';
  end if;
  update profiles set disabled_at = case
    when p_enabled then null
    else coalesce(disabled_at, now())
  end where id = p_profile_id;
end $$;

create or replace function public.admin_permanently_delete_archived_item(
  p_item_id uuid, p_confirmation text
) returns void language plpgsql security definer set search_path = public as $$
declare item_row public.items%rowtype;
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed.'; end if;
  if p_confirmation is distinct from 'DELETE PERMANENTLY' then raise exception 'Confirmation phrase does not match.'; end if;
  select * into item_row from items where id = p_item_id for update;
  if not found or item_row.archived_at is null then raise exception 'Archived item not found.'; end if;
  if exists (select 1 from payments where item_id = p_item_id) then
    raise exception 'This item has payment history and cannot be permanently deleted.';
  end if;
  delete from items where id = p_item_id;
end $$;

revoke all on function public.change_my_lecturer_school(uuid, boolean) from public, anon;
revoke all on function public.admin_change_lecturer_school(text, uuid, boolean) from public, anon;
revoke all on function public.admin_set_account_enabled(text, boolean) from public, anon;
revoke all on function public.admin_permanently_delete_archived_item(uuid, text) from public, anon;
grant execute on function public.change_my_lecturer_school(uuid, boolean) to authenticated;
grant execute on function public.admin_change_lecturer_school(text, uuid, boolean) to authenticated;
grant execute on function public.admin_set_account_enabled(text, boolean) to authenticated;
grant execute on function public.admin_permanently_delete_archived_item(uuid, text) to authenticated;

-- Custom illustrations are public to render on the site, but only admins can manage them.
insert into storage.buckets (id, name, public)
values ('site-assets', 'site-assets', true)
on conflict (id) do update set public = excluded.public;

create policy site_assets_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'site-assets');
create policy site_assets_admin_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets' and public.app_role() = 'super_admin');
create policy site_assets_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'site-assets' and public.app_role() = 'super_admin');
drop policy if exists item_images_upload on storage.objects;
create policy item_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and public.app_role() in ('student', 'lecturer')
    and (storage.foldername(name))[1] = public.app_uid());
drop policy if exists item_images_delete on storage.objects;
create policy item_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and public.app_role() in ('student', 'lecturer')
    and (storage.foldername(name))[1] = public.app_uid());
create policy item_images_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and public.app_role() = 'super_admin');

alter table public.site_settings drop constraint if exists site_settings_value_check;
alter table public.site_settings add constraint site_settings_value_check check (
  value->>'theme' in (
    'classic-plum', 'modern-plum', 'ocean-blue', 'sage-gold',
    'sunset-coral', 'night-violet', 'monochrome'
  )
);
