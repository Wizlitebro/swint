drop trigger if exists profiles_lock_primary_role on public.profiles;

with role_invites as (
  select accepted_by, accepted_at, 'institution_admin'::text as invited_role
  from public.institution_admin_invitations
  where accepted_by is not null and accepted_at is not null
  union all
  select accepted_by, accepted_at, 'general_course_rep'::text as invited_role
  from public.general_course_rep_invitations
  where accepted_by is not null and accepted_at is not null
),
first_invites as (
  select distinct on (accepted_by) accepted_by, accepted_at, invited_role
  from role_invites
  order by accepted_by, accepted_at, invited_role
)
update public.profiles profile
set primary_role = case
  when profile.role = 'super_admin' then 'super_admin'
  when profile.created_at = invitation.accepted_at then invitation.invited_role
  when profile.matric_number is not null
    or exists (select 1 from public.enrollments enrollment where enrollment.student_id = profile.id)
    or exists (select 1 from public.course_reps rep where rep.student_id = profile.id)
    or exists (select 1 from public.student_cohort_transfers transfer where transfer.student_id = profile.id)
    then 'student'
  when 'student' = any(profile.available_roles)
    and 'lecturer' <> all(profile.available_roles)
    and 'non_academic_staff' <> all(profile.available_roles)
    then 'student'
  when 'lecturer' = any(profile.available_roles) then 'lecturer'
  when 'non_academic_staff' = any(profile.available_roles) then 'non_academic_staff'
  else profile.primary_role
end
from first_invites invitation
where profile.id = invitation.accepted_by;

create trigger profiles_lock_primary_role
before insert or update on public.profiles
for each row execute function public.lock_profile_primary_role();
