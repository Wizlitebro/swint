alter table public.schools
  add column theme_id text not null default 'academic-prestige',
  add column primary_hex text,
  add column accent_hex text,
  add constraint schools_theme_config_check check (
    (theme_id = 'custom'
      and primary_hex is not null
      and accent_hex is not null
      and primary_hex ~ '^#[0-9A-Fa-f]{6}$'
      and accent_hex ~ '^#[0-9A-Fa-f]{6}$')
    or (theme_id in (
      'academic-prestige', 'fedpoly-emerald-gold', 'unilag-maroon-gold',
      'unn-lion-green', 'ui-royal-blue', 'uniben-purple-gold',
      'uniilorin-teal-amber', 'crimson-heritage', 'campus-fintech',
      'midnight-vault'
    ) and primary_hex is null and accent_hex is null)
  );

alter table public.site_settings drop constraint if exists site_settings_value_check;
update public.site_settings
set value = jsonb_set(value, '{theme}', to_jsonb(
  case value->>'theme'
    when 'classic-plum' then 'academic-prestige'
    when 'modern-plum' then 'academic-prestige'
    when 'ocean-blue' then 'ui-royal-blue'
    when 'sage-gold' then 'fedpoly-emerald-gold'
    when 'sunset-coral' then 'crimson-heritage'
    when 'night-violet' then 'uniben-purple-gold'
    when 'monochrome' then 'academic-prestige'
    else coalesce(value->>'theme', 'academic-prestige')
  end
), true);
alter table public.site_settings add constraint site_settings_value_check check (
  value->>'theme' in (
    'academic-prestige', 'fedpoly-emerald-gold', 'unilag-maroon-gold',
    'unn-lion-green', 'ui-royal-blue', 'uniben-purple-gold',
    'uniilorin-teal-amber', 'crimson-heritage', 'campus-fintech',
    'midnight-vault'
  )
);

create or replace function public.admin_schools_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return (select coalesce(jsonb_agg(row_to_json(t) order by t.payments desc, t.name), '[]') from (
    select s.id, s.name, s.short_name, s.state, s.active, s.theme_id, s.primary_hex, s.accent_hex,
      (select count(*) from profiles p where p.school_id = s.id and p.role = 'student') as students,
      (select count(*) from profiles p where p.school_id = s.id and p.role = 'lecturer' and p.approved) as lecturers,
      (select count(*) from payments y where y.school_id = s.id and y.status = 'success') as payments,
      (select count(distinct y.payer_id) from payments y where y.school_id = s.id and y.status = 'success') as payers,
      (select coalesce(sum(y.total_kobo), 0) from payments y where y.school_id = s.id and y.status = 'success') as volume_kobo
    from schools s) t);
end $$;

create or replace function public.admin_prepare_permanent_account_deletion(p_profile_id text)
returns void language plpgsql security definer set search_path = public as $$
declare target_role text;
begin
  select role into target_role
  from public.profiles
  where id = p_profile_id
  for update;
  if not found or target_role not in ('student', 'lecturer') then
    raise exception 'Student or lecturer account not found.';
  end if;
  if exists (
    select 1 from public.payments p
    where (
      p.payer_id = p_profile_id
      or p.payee_id = p_profile_id
      or p.item_id in (
        select i.id from public.items i
        where i.created_by = p_profile_id or i.payee_id = p_profile_id
      )
      or p.course_id in (
        select c.id from public.courses c where c.lecturer_id = p_profile_id
      )
    )
    and (
      p.status in ('initiated', 'pending')
      or p.flag is not null
      or (p.payee_id = p_profile_id and p.status = 'success'
        and p.settlement = 'held' and p.held_settled_at is null)
    )
  ) then
    raise exception 'Resolve pending or flagged payments and unpaid OPay payouts before permanently deleting this account.';
  end if;
  update public.profiles
  set disabled_at = coalesce(disabled_at, now())
  where id = p_profile_id;
end $$;

create or replace function public.admin_permanently_delete_account(p_profile_id text)
returns void language plpgsql security definer set search_path = public as $$
declare target_role text;
begin
  perform public.admin_prepare_permanent_account_deletion(p_profile_id);
  select role into target_role
  from public.profiles
  where id = p_profile_id
  for update;
  if not found or target_role not in ('student', 'lecturer') then
    raise exception 'Student or lecturer account not found.';
  end if;

  delete from public.payments p
  where p.payer_id = p_profile_id
    or p.payee_id = p_profile_id
    or p.item_id in (
      select i.id from public.items i
      where i.created_by = p_profile_id or i.payee_id = p_profile_id
    )
    or p.course_id in (
      select c.id from public.courses c where c.lecturer_id = p_profile_id
    );

  delete from public.course_rep_invitations i
  where i.student_id = p_profile_id
    or i.invited_by = p_profile_id
    or i.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.course_reps r
  where r.student_id = p_profile_id
    or r.assigned_by = p_profile_id
    or r.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.enrollments e
  where e.student_id = p_profile_id
    or e.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.items i
  where i.created_by = p_profile_id
    or i.payee_id = p_profile_id
    or i.course_id in (select c.id from public.courses c where c.lecturer_id = p_profile_id);
  delete from public.courses c where c.lecturer_id = p_profile_id;
  delete from public.payout_accounts a where a.profile_id = p_profile_id;
  delete from public.profiles p where p.id = p_profile_id;
end $$;

revoke all on function public.admin_prepare_permanent_account_deletion(text) from public, anon, authenticated;
grant execute on function public.admin_prepare_permanent_account_deletion(text) to service_role;
revoke all on function public.admin_permanently_delete_account(text) from public, anon, authenticated;
grant execute on function public.admin_permanently_delete_account(text) to service_role;
