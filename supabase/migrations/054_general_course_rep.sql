alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('student','lecturer','super_admin','institution_admin','general_course_rep'));

alter table public.profiles drop constraint if exists profiles_previous_role_check;
alter table public.profiles add constraint profiles_previous_role_check
  check (previous_role is null or previous_role in ('student','lecturer','super_admin','institution_admin','general_course_rep'));

alter table public.profiles drop constraint if exists profiles_active_role_check;
alter table public.profiles add constraint profiles_active_role_check
  check (active_role is null or active_role in ('student','lecturer','super_admin','institution_admin','general_course_rep'));

create table if not exists public.general_course_rep_assignments (
  id uuid primary key default gen_random_uuid(),
  rep_id text not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  programme_id uuid not null references public.academic_programmes(id) on delete cascade,
  cohort_id uuid not null references public.academic_cohorts(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (rep_id, school_id, department_id, programme_id, cohort_id)
);

create table if not exists public.general_course_rep_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  school_id uuid not null references public.schools(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  programme_id uuid not null references public.academic_programmes(id) on delete cascade,
  cohort_id uuid not null references public.academic_cohorts(id) on delete cascade,
  token_hash text not null,
  invited_by text not null references public.profiles(id),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by text references public.profiles(id),
  revoked_at timestamptz
);

create table if not exists public.student_cohort_transfers (
  id uuid primary key default gen_random_uuid(),
  rep_id text not null references public.profiles(id),
  student_id text not null references public.profiles(id),
  from_cohort_id uuid not null references public.academic_cohorts(id),
  to_cohort_id uuid not null references public.academic_cohorts(id),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  carryover_course_ids uuid[] not null default '{}',
  stay_in_carryover_courses boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

alter table public.general_course_rep_assignments enable row level security;
alter table public.general_course_rep_invitations enable row level security;
alter table public.student_cohort_transfers enable row level security;

drop policy if exists general_rep_assignment_read on public.general_course_rep_assignments;
create policy general_rep_assignment_read on public.general_course_rep_assignments
  for select to authenticated
  using (rep_id = app_uid() or app_role() in ('super_admin','institution_admin'));

drop policy if exists cohort_transfer_read on public.student_cohort_transfers;
create policy cohort_transfer_read on public.student_cohort_transfers
  for select to authenticated
  using (student_id = app_uid() or rep_id = app_uid() or app_role() in ('super_admin','institution_admin'));

create or replace function public.app_role()
returns text language sql stable security definer set search_path = public
as $$
  select case when disabled_at is null then coalesce(active_role, role) end
  from profiles where id = app_uid()
$$;

create or replace function public.switch_my_role(p_role text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare current_profile public.profiles%rowtype;
begin
  select * into current_profile from public.profiles where id = app_uid();
  if not found or current_profile.disabled_at is not null then raise exception 'This account cannot switch roles.'; end if;
  if p_role not in ('institution_admin','general_course_rep','student','lecturer') then raise exception 'Choose a supported role.'; end if;
  if current_profile.role not in ('institution_admin','general_course_rep') and p_role <> current_profile.role then
    raise exception 'This account cannot switch to that role.';
  end if;
  if current_profile.role in ('institution_admin','general_course_rep')
    and p_role <> current_profile.role
    and current_profile.previous_role is distinct from p_role then
    raise exception 'That previous role is not available for this account.';
  end if;
  update public.profiles set active_role = p_role where id = app_uid();
end;
$$;
revoke all on function public.switch_my_role(text) from public, anon;
grant execute on function public.switch_my_role(text) to authenticated;

create or replace function public.general_rep_students(p_cohort_id uuid)
returns table(student_id text, full_name text, email text, matric_number text)
language sql stable security definer set search_path = public
as $$
  select p.id, p.full_name, p.email, p.matric_number
  from public.profiles p
  where p.role = 'student'
    and p.cohort_id = p_cohort_id
    and exists (
      select 1 from public.general_course_rep_assignments a
      where a.rep_id = app_uid()
        and a.cohort_id = p_cohort_id
        and a.active
    )
  order by p.full_name;
$$;
revoke all on function public.general_rep_students(uuid) from public, anon;
grant execute on function public.general_rep_students(uuid) to authenticated;

create or replace function public.propose_general_rep_transfer(
  p_student_id text,
  p_from_cohort_id uuid,
  p_to_cohort_id uuid,
  p_carryover_course_ids uuid[] default '{}',
  p_stay_in_carryover_courses boolean default false
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare request_id uuid;
begin
  if app_role() <> 'general_course_rep' then raise exception 'Only a General Course Rep can propose transfers.'; end if;
  if not exists (
    select 1 from public.general_course_rep_assignments
    where rep_id = app_uid() and cohort_id = p_from_cohort_id and active
  ) then raise exception 'You are not assigned to this cohort.'; end if;
  if not exists (
    select 1 from public.profiles
    where id = p_student_id and role = 'student' and cohort_id = p_from_cohort_id
  ) then raise exception 'That student is not in the source cohort.'; end if;
  insert into public.student_cohort_transfers(
    rep_id,student_id,from_cohort_id,to_cohort_id,carryover_course_ids,stay_in_carryover_courses
  ) values (
    app_uid(),p_student_id,p_from_cohort_id,p_to_cohort_id,
    coalesce(p_carryover_course_ids,'{}'),coalesce(p_stay_in_carryover_courses,false)
  ) returning id into request_id;
  return request_id;
end;
$$;
revoke all on function public.propose_general_rep_transfer(text,uuid,uuid,uuid[],boolean) from public, anon;
grant execute on function public.propose_general_rep_transfer(text,uuid,uuid,uuid[],boolean) to authenticated;

create or replace function public.respond_to_cohort_transfer(p_request_id uuid, p_decision text)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare request public.student_cohort_transfers%rowtype;
begin
  if p_decision not in ('accepted','declined') then raise exception 'Choose accept or decline.'; end if;
  select * into request from public.student_cohort_transfers where id=p_request_id and student_id=app_uid();
  if not found then raise exception 'Transfer request not found.'; end if;
  if request.status <> 'pending' then raise exception 'This transfer request has already been answered.'; end if;
  update public.student_cohort_transfers
  set status=p_decision, decided_at=now()
  where id=p_request_id;
  if p_decision='accepted' then
    update public.profiles
    set cohort_id=request.to_cohort_id,
        programme_id=(select programme_id from public.academic_cohorts where id=request.to_cohort_id)
    where id=app_uid();
  end if;
end;
$$;
revoke all on function public.respond_to_cohort_transfer(uuid,text) from public, anon;
grant execute on function public.respond_to_cohort_transfer(uuid,text) to authenticated;

create or replace function public.accept_general_course_rep_invitation(
  p_token_hash text,
  p_profile_id text,
  p_email text,
  p_full_name text
) returns table(school_id uuid, department_id uuid, programme_id uuid, cohort_id uuid)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  invitation public.general_course_rep_invitations%rowtype;
  existing_profile public.profiles%rowtype;
  previous text;
begin
  select * into invitation from public.general_course_rep_invitations where token_hash=p_token_hash for update;
  if not found or invitation.revoked_at is not null or invitation.accepted_at is not null or invitation.expires_at <= now()
    then raise exception 'This invitation has expired or has already been used.'; end if;
  if invitation.email <> lower(btrim(p_email)) then raise exception 'Sign in with the email address this invitation was sent to.'; end if;

  select * into existing_profile from public.profiles where id=p_profile_id;
  if found then
    if lower(existing_profile.email) <> lower(btrim(p_email)) then raise exception 'This signed-in account does not match the invitation email.'; end if;
    if existing_profile.role='super_admin' then raise exception 'A Super Admin account cannot be changed through this invitation.'; end if;
    previous := case when existing_profile.role in ('student','lecturer','institution_admin') then existing_profile.role else null end;
  else
    if exists (select 1 from public.profiles where lower(email)=lower(btrim(p_email)) and id<>p_profile_id)
      then raise exception 'This email belongs to a different Swint account.'; end if;
  end if;

  if existing_profile.id is not null then
    update public.profiles
    set email=lower(btrim(p_email)), full_name=btrim(p_full_name), role='general_course_rep',
        previous_role=previous, active_role='general_course_rep',
        school_id=invitation.school_id, department_id=invitation.department_id,
        programme_id=invitation.programme_id, cohort_id=invitation.cohort_id,
        approved=true, disabled_at=null
    where id=p_profile_id;
  else
    insert into public.profiles(id,email,full_name,role,previous_role,active_role,school_id,department_id,programme_id,cohort_id,approved)
    values(p_profile_id,lower(btrim(p_email)),btrim(p_full_name),'general_course_rep',null,'general_course_rep',
      invitation.school_id,invitation.department_id,invitation.programme_id,invitation.cohort_id,true);
  end if;
  insert into public.general_course_rep_assignments(rep_id,school_id,department_id,programme_id,cohort_id)
  values(p_profile_id,invitation.school_id,invitation.department_id,invitation.programme_id,invitation.cohort_id)
  on conflict do nothing;
  update public.general_course_rep_invitations set accepted_at=now(), accepted_by=p_profile_id where id=invitation.id;
  return query select invitation.school_id, invitation.department_id, invitation.programme_id, invitation.cohort_id;
end;
$$;
revoke all on function public.accept_general_course_rep_invitation(text,text,text,text) from public,anon,authenticated;
grant execute on function public.accept_general_course_rep_invitation(text,text,text,text) to service_role;
