alter table public.profiles
  add column matric_number text
  check (matric_number is null or length(btrim(matric_number)) between 1 and 64);

create or replace function public.update_my_matric_number(p_matric_number text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare normalized_matric text := nullif(btrim(coalesce(p_matric_number, '')), '');
begin
  if app_role() is distinct from 'student' then
    raise exception 'Only students can update a matric number.';
  end if;
  if normalized_matric is not null and length(normalized_matric) > 64 then
    raise exception 'Matric number must be 64 characters or fewer.';
  end if;
  update public.profiles set matric_number = normalized_matric where id = app_uid();
  if not found then raise exception 'Student profile not found.'; end if;
end
$$;

revoke all on function public.update_my_matric_number(text) from public, anon;
grant execute on function public.update_my_matric_number(text) to authenticated;

create or replace function public.lecturer_owns_item(p_item_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app_role() = 'lecturer'
    and app_approved()
    and exists (
      select 1 from public.items i
      where i.id = p_item_id
        and i.created_by = app_uid()
        and i.school_id = app_school()
    )
$$;

revoke all on function public.lecturer_owns_item(uuid) from public, anon;
grant execute on function public.lecturer_owns_item(uuid) to authenticated;

drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated using (
  app_role() is not null and (
    payer_id = app_uid()
    or payee_id = app_uid()
    or app_role() = 'super_admin'
    or (
      app_role() = 'lecturer'
      and app_approved()
      and public.lecturer_owns_item(payments.item_id)
    )
  )
);

create or replace function public.lecturer_paid_student_profiles(p_item_id uuid default null)
returns table(item_id uuid, payer_id text, student_name text, matric_number text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select pay.item_id, student.id, student.full_name, student.matric_number
  from public.payments pay
  join public.items i on i.id = pay.item_id
  join public.profiles student on student.id = pay.payer_id
  where app_role() = 'lecturer'
    and app_approved()
    and i.created_by = app_uid()
    and i.school_id = app_school()
    and student.role = 'student'
    and student.school_id = app_school()
    and pay.status = 'success'
    and (p_item_id is null or i.id = p_item_id)
$$;

revoke all on function public.lecturer_paid_student_profiles(uuid) from public, anon;
grant execute on function public.lecturer_paid_student_profiles(uuid) to authenticated;
