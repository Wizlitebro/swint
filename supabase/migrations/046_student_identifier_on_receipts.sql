alter table public.payments
  add column if not exists payer_identifier text
  check (payer_identifier is null or char_length(btrim(payer_identifier)) between 1 and 64);

update public.payments payment
set payer_identifier = nullif(btrim(profile.matric_number), '')
from public.profiles profile
where profile.id = payment.payer_id
  and payment.payer_identifier is null;

create or replace function public.update_my_matric_number(p_matric_number text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare normalized_matric text := nullif(btrim(coalesce(p_matric_number, '')), '');
begin
  if app_role() is distinct from 'student' then
    raise exception 'Only students can update a student identifier.';
  end if;
  if normalized_matric is null then
    raise exception 'Enter your matric number or application number.';
  end if;
  if char_length(normalized_matric) > 64 then
    raise exception 'Your student identifier must be 64 characters or fewer.';
  end if;
  update public.profiles
  set matric_number = normalized_matric
  where id = app_uid();
  if not found then raise exception 'Student profile not found.'; end if;
end
$$;

revoke all on function public.update_my_matric_number(text) from public, anon, authenticated;
grant execute on function public.update_my_matric_number(text) to authenticated;
