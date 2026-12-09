-- Step 5: Super Admin analytics (counts only), fee validation, student class level. Run after 003.
alter table payments add column held_settled_at timestamptz;   -- set when Swint' has paid out an OPay-held balance

-- the fee switch can never be set to something absurd, even by mistake
alter table platform_settings add constraint fee_valid check (
  key <> 'fee' or (jsonb_typeof(value->'enabled') = 'boolean'
    and (value->>'percent_bps')::int between 0 and 500 and value->>'bearer' in ('payer','payee')));

create function set_my_level(p_level int) returns void language plpgsql security definer set search_path = public as $$
begin
  if app_role() is distinct from 'student' then raise exception 'Only students have a level.'; end if;
  if p_level not in (100,200,300,400,500,600,700,800) then raise exception 'Choose a valid level.'; end if;
  update profiles set level = p_level where id = app_uid();
end $$;

create function admin_overview() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'schools', (select count(*) from schools),
    'students', (select count(*) from profiles where role = 'student'),
    'lecturers', (select count(*) from profiles where role = 'lecturer' and approved),
    'payments', (select count(*) from payments where status = 'success'),
    'volume_kobo', (select coalesce(sum(total_kobo), 0) from payments where status = 'success'),
    'fees_kobo', (select coalesce(sum(fee_kobo), 0) from payments where status = 'success'),
    'avg_seconds', (select round(avg(seconds_on_gateway)) from payments where status = 'success'),
    'held_kobo', (select coalesce(sum(total_kobo - fee_kobo), 0) from payments where status = 'success' and settlement = 'held' and held_settled_at is null),
    'flagged', (select count(*) from payments where flag is not null),
    'by_provider', (select coalesce(jsonb_object_agg(provider, c), '{}') from (select provider, count(*) c from payments where status = 'success' group by provider) x));
end $$;

create function admin_schools_stats() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return (select coalesce(jsonb_agg(row_to_json(t) order by t.payments desc, t.name), '[]') from (
    select s.id, s.name, s.short_name, s.state, s.active,
      (select count(*) from profiles p where p.school_id = s.id and p.role = 'student') as students,
      (select count(*) from profiles p where p.school_id = s.id and p.role = 'lecturer' and p.approved) as lecturers,
      (select count(*) from payments y where y.school_id = s.id and y.status = 'success') as payments,
      (select count(distinct y.payer_id) from payments y where y.school_id = s.id and y.status = 'success') as payers,
      (select coalesce(sum(y.total_kobo), 0) from payments y where y.school_id = s.id and y.status = 'success') as volume_kobo
    from schools s) t);
end $$;

-- how many different students paid for each course, per class level. Numbers only, no identities.
create function admin_course_stats() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return (select coalesce(jsonb_agg(row_to_json(t)), '[]') from (
    select sc.short_name as school, c.code, c.title, p.level, count(distinct y.payer_id) as payers
    from payments y join courses c on c.id = y.course_id join schools sc on sc.id = y.school_id left join profiles p on p.id = y.payer_id
    where y.status = 'success' group by sc.short_name, c.code, c.title, p.level order by sc.short_name, c.code, p.level) t);
end $$;

create function admin_held() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  return (select coalesce(jsonb_agg(row_to_json(t)), '[]') from (
    select payee_id, count(*) as payments, sum(total_kobo - fee_kobo) as owed_kobo
    from payments where status = 'success' and settlement = 'held' and held_settled_at is null group by payee_id order by owed_kobo desc) t);
end $$;

create function mark_held_settled(p_payee text) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if app_role() is distinct from 'super_admin' then raise exception 'Not allowed'; end if;
  update payments set held_settled_at = now() where payee_id = p_payee and status = 'success' and settlement = 'held' and held_settled_at is null;
  get diagnostics n = row_count; return n;
end $$;
