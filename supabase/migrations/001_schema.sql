-- Swint' schema. Run once in the Supabase SQL editor.
-- Users are Firebase UIDs (text). The "session" Edge Function signs a Supabase JWT whose `sub` is that UID.

create table schools (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, short_name text not null, state text,
  active boolean not null default true, created_at timestamptz not null default now());

create table departments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null, unique (school_id, name));

create table profiles (
  id text primary key, email text not null, full_name text not null,
  role text not null check (role in ('student','lecturer','super_admin')),
  school_id uuid references schools(id), department_id uuid references departments(id),
  level int, approved boolean not null default false,
  created_at timestamptz not null default now(),
  check (role = 'super_admin' or school_id is not null));

create table courses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  department_id uuid references departments(id),
  lecturer_id text not null references profiles(id),
  code text not null, title text not null, level int,
  created_at timestamptz not null default now(), unique (lecturer_id, code));

-- one course rep per course, assigned only by that course's lecturer
create table course_reps (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null unique references courses(id) on delete cascade,
  student_id text not null references profiles(id),
  assigned_by text not null references profiles(id),
  created_at timestamptz not null default now());

create table items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id),
  course_id uuid references courses(id),
  created_by text not null references profiles(id),
  payee_id text not null references profiles(id),
  title text not null, description text, image_urls text[] not null default '{}',
  amount_kobo bigint not null check (amount_kobo > 0),
  deadline timestamptz, providers text[] not null default '{paystack,opay}',
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now());

create or replace function gen_tx_code() returns text language sql as $$
  select 'SW-' || upper(substr(s,1,4)) || '-' || upper(substr(s,5,4))
  from (select translate(encode(gen_random_bytes(9),'base64'),'+/=','XYZ') as s) t $$;

create table platform_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into platform_settings values ('fee', '{"enabled": true, "percent_bps": 90}'); -- 90 bps = 0.9%

create table payments (
  id uuid primary key default gen_random_uuid(),
  tx_code text not null unique default gen_tx_code(),
  item_id uuid not null references items(id), payer_id text not null references profiles(id),
  payee_id text not null references profiles(id), school_id uuid not null references schools(id),
  course_id uuid references courses(id),
  amount_kobo bigint not null, fee_kobo bigint not null default 0, gateway_fee_kobo bigint,
  provider text not null check (provider in ('paystack','opay')), provider_ref text unique,
  status text not null default 'initiated' check (status in ('initiated','pending','success','failed')),
  checkout_started_at timestamptz not null default now(), paid_at timestamptz,
  seconds_on_gateway int, created_at timestamptz not null default now());
-- idempotency: one paid and one in-flight payment per payer per item
create unique index one_success_per_item on payments (item_id, payer_id) where status = 'success';
create unique index one_open_per_item on payments (item_id, payer_id) where status in ('initiated','pending');

create table webhook_events (provider text, event_id text, received_at timestamptz default now(), primary key (provider, event_id));

-- helpers read the signed token, never client-supplied values
create function app_uid() returns text language sql stable as $$ select auth.jwt()->>'sub' $$;
create function app_role() returns text language sql stable security definer set search_path = public as $$ select role from profiles where id = app_uid() $$;
create function app_school() returns uuid language sql stable security definer set search_path = public as $$ select school_id from profiles where id = app_uid() $$;
create function app_approved() returns boolean language sql stable security definer set search_path = public as $$ select coalesce((select approved from profiles where id = app_uid()), false) $$;

alter table schools enable row level security;      alter table departments enable row level security;
alter table profiles enable row level security;     alter table courses enable row level security;
alter table course_reps enable row level security;  alter table items enable row level security;
alter table payments enable row level security;     alter table platform_settings enable row level security;
alter table webhook_events enable row level security;

create policy schools_read on schools for select to authenticated using (true);
create policy schools_admin on schools for all to authenticated using (app_role() = 'super_admin') with check (app_role() = 'super_admin');
create policy dept_read on departments for select to authenticated using (school_id = app_school() or app_role() = 'super_admin');
create policy profiles_read on profiles for select to authenticated using (id = app_uid() or app_role() = 'super_admin');
create policy profiles_admin_update on profiles for update to authenticated using (app_role() = 'super_admin');

create policy courses_read on courses for select to authenticated using (school_id = app_school() or app_role() = 'super_admin');
create policy courses_insert on courses for insert to authenticated with check (lecturer_id = app_uid() and school_id = app_school() and app_role() = 'lecturer' and app_approved());
create policy courses_update on courses for update to authenticated using (lecturer_id = app_uid());

create policy reps_read on course_reps for select to authenticated using (student_id = app_uid() or assigned_by = app_uid() or app_role() = 'super_admin');
create policy reps_assign on course_reps for insert to authenticated with check (
  assigned_by = app_uid() and app_approved()
  and exists (select 1 from courses c where c.id = course_id and c.lecturer_id = app_uid())
  and exists (select 1 from profiles p where p.id = student_id and p.role = 'student' and p.school_id = app_school()));
create policy reps_remove on course_reps for delete to authenticated using (assigned_by = app_uid());

create policy items_read on items for select to authenticated using (school_id = app_school() or app_role() = 'super_admin');
create policy items_insert on items for insert to authenticated with check (
  created_by = app_uid() and school_id = app_school()
  and (app_role() = 'student' or (app_role() = 'lecturer' and app_approved()))
  and (payee_id = created_by or exists (select 1 from course_reps r where r.course_id = items.course_id and r.student_id = payee_id)));
create policy items_update on items for update to authenticated using (created_by = app_uid());

-- payments and webhook_events: no client write policies. Only the server (service role) writes them.
create policy payments_read on payments for select to authenticated using (payer_id = app_uid() or payee_id = app_uid() or app_role() = 'super_admin');
create policy settings_read on platform_settings for select to authenticated using (true);
create policy settings_admin on platform_settings for update to authenticated using (app_role() = 'super_admin');

-- sample schools; super admin manages the real list
insert into schools (name, short_name, state) values
 ('University of Lagos','UNILAG','Lagos'),('University of Ibadan','UI','Oyo'),
 ('Obafemi Awolowo University','OAU','Osun'),('University of Nigeria, Nsukka','UNN','Enugu'),
 ('Ahmadu Bello University','ABU','Kaduna');
