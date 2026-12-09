-- Course reps can only be appointed by accepting an invitation sent to an existing student.
create table course_rep_invitations (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  student_id text not null references profiles(id) on delete cascade,
  invited_by text not null references profiles(id),
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index course_rep_invitations_pending_idx
  on course_rep_invitations (course_id, student_id, expires_at)
  where accepted_at is null;
alter table course_rep_invitations enable row level security;

drop policy if exists reps_assign on course_reps;
revoke all on function assign_course_rep(uuid, text) from public, anon, authenticated;
drop function if exists assign_course_rep(uuid, text);

create function accept_course_rep_invitation(p_token_hash text, p_student_id text)
returns table(course_code text, course_title text)
language plpgsql
security definer
set search_path = public
as $$
declare
  invitation course_rep_invitations%rowtype;
  target_course courses%rowtype;
  invited_student profiles%rowtype;
  old_rep text;
begin
  select * into invitation
  from course_rep_invitations
  where token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'This invitation link is invalid or has expired.';
  end if;

  if invitation.student_id <> p_student_id then
    raise exception 'Sign in with the student account this invitation was sent to.';
  end if;

  select * into target_course
  from courses
  where id = invitation.course_id
  for update;
  if not found
    or target_course.lecturer_id <> invitation.invited_by
    or not exists (
      select 1 from profiles lecturer
      where lecturer.id = invitation.invited_by
        and lecturer.role = 'lecturer'
        and lecturer.approved
        and lecturer.school_id = target_course.school_id
    )
  then
    raise exception 'This course invitation is no longer valid.';
  end if;

  if invitation.accepted_at is not null then
    if exists (
      select 1 from course_reps
      where course_id = invitation.course_id
        and student_id = p_student_id
    ) then
      return query select target_course.code, target_course.title;
      return;
    end if;
    raise exception 'This invitation was already accepted and is no longer active.';
  end if;

  if invitation.expires_at <= now() then
    raise exception 'This invitation link has expired. Ask your lecturer to send another.';
  end if;

  select * into invited_student from profiles where id = p_student_id;
  if not found
    or invited_student.role <> 'student'
    or invited_student.school_id <> target_course.school_id
    or lower(invited_student.email) <> invitation.email
  then
    raise exception 'This invitation is no longer valid for your student account.';
  end if;

  select student_id into old_rep
  from course_reps
  where course_id = invitation.course_id
  for update;

  if old_rep is not null and old_rep <> p_student_id then
    update items
    set status = 'closed'
    where course_id = invitation.course_id
      and status = 'open'
      and payee_id = old_rep;
  end if;

  insert into course_reps (course_id, student_id, assigned_by)
  values (invitation.course_id, p_student_id, invitation.invited_by)
  on conflict (course_id) do update
    set student_id = excluded.student_id,
        assigned_by = excluded.assigned_by,
        created_at = now();

  insert into enrollments (course_id, student_id)
  values (invitation.course_id, p_student_id)
  on conflict do nothing;

  update course_rep_invitations
  set accepted_at = now()
  where id = invitation.id;

  return query select target_course.code, target_course.title;
end;
$$;

revoke all on function accept_course_rep_invitation(text, text) from public, anon, authenticated;
grant execute on function accept_course_rep_invitation(text, text) to service_role;
