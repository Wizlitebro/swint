create or replace function public.admin_review_lecturer(
  p_profile_id text,
  p_decision text
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requester_role text := public.app_role();
  requester_school uuid := public.app_school();
  applicant public.profiles%rowtype;
  next_status text;
begin
  if requester_role is null or requester_role not in ('super_admin', 'institution_admin') then
    raise exception 'Only a Super Admin or institution administrator can review lecturer applications.';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject', 'revoke') then
    raise exception 'Choose approve, reject, or revoke.';
  end if;

  select * into applicant
  from public.profiles
  where id = p_profile_id
    and role in ('lecturer', 'non_academic_staff')
    and disabled_at is null
  for update;
  if not found then
    raise exception 'Active lecturer or non-academic staff application not found.';
  end if;
  if applicant.role = 'non_academic_staff' and requester_role <> 'super_admin' then
    raise exception 'Only a Super Admin can grant or revoke the non-academic staff role.';
  end if;
  if requester_role = 'institution_admin' and applicant.school_id is distinct from requester_school then
    raise exception 'You can only review lecturer applications from your institution.';
  end if;

  next_status := case p_decision
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    else 'revoked'
  end;
  if applicant.lecturer_approval_status = next_status then
    return next_status;
  end if;
  if p_decision = 'approve' and applicant.lecturer_approval_status not in ('pending', 'revoked') then
    raise exception 'This application is no longer awaiting approval.';
  elsif p_decision = 'reject' and applicant.lecturer_approval_status <> 'pending' then
    raise exception 'Only a pending application can be declined.';
  elsif p_decision = 'revoke' and applicant.lecturer_approval_status <> 'approved' then
    raise exception 'Only an approved account can have approval revoked.';
  end if;

  update public.profiles
  set approved = (next_status = 'approved'),
      lecturer_approval_status = next_status,
      lecturer_reviewed_at = now(),
      lecturer_reviewed_by = public.app_uid(),
      identity_photo_delete_after = case
        when p_decision = 'approve' and identity_photo_path is not null then now() + interval '48 hours'
        when p_decision in ('reject', 'revoke') and identity_photo_path is not null then now()
        else identity_photo_delete_after
      end
  where id = applicant.id;
  return next_status;
end;
$$;

revoke all on function public.admin_review_lecturer(text, text) from public, anon;
grant execute on function public.admin_review_lecturer(text, text) to authenticated;
