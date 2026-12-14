alter table public.items
  add column rep_approval_status text
    check (rep_approval_status in ('pending', 'approved', 'rejected')),
  add column rep_reviewed_by text references public.profiles(id),
  add column rep_reviewed_at timestamptz,
  add column rep_review_note text
    check (rep_review_note is null or length(btrim(rep_review_note)) <= 500),
  add constraint items_rep_approval_state_check check (
    (rep_approval_status is null and rep_reviewed_by is null and rep_reviewed_at is null and rep_review_note is null)
    or (rep_approval_status = 'pending' and rep_reviewed_by is null and rep_reviewed_at is null and rep_review_note is null)
    or (rep_approval_status in ('approved', 'rejected') and rep_reviewed_by is not null and rep_reviewed_at is not null)
  );

create index items_rep_approval_status_created_idx
  on public.items (rep_approval_status, created_at desc)
  where rep_approval_status is not null;

drop policy if exists items_insert on public.items;
create policy items_insert on public.items for insert to authenticated with check (
  created_by = app_uid()
  and school_id = app_school()
  and (
    (
      app_role() = 'lecturer'
      and app_approved()
      and rep_approval_status is null
      and exists (
        select 1 from public.courses c
        where c.id = items.course_id
          and c.lecturer_id = app_uid()
          and c.school_id = items.school_id
          and c.programme_id is not null
          and c.cohort_id is not null
          and items.programme_id = c.programme_id
          and items.cohort_id = c.cohort_id
      )
      and (
        payee_id = created_by
        or exists (
          select 1 from public.course_reps r
          where r.course_id = items.course_id
            and r.student_id = items.payee_id
        )
      )
    )
    or (
      app_role() = 'student'
      and payee_id = app_uid()
      and title = 'Departmental dues'
      and description is not null
      and length(btrim(description)) between 10 and 500
      and amount_kobo >= 10000
      and (deadline is null or deadline > now())
      and cardinality(image_urls) = 0
      and providers = array['paystack']::text[]
      and status = 'closed'
      and rep_approval_status = 'pending'
      and rep_reviewed_by is null
      and rep_reviewed_at is null
      and rep_review_note is null
      and course_id is not null
      and exists (
        select 1
        from public.course_reps r
        join public.courses c on c.id = r.course_id
        join public.profiles rep on rep.id = r.student_id
        where r.course_id = items.course_id
          and r.student_id = app_uid()
          and c.school_id = app_school()
          and c.programme_id = items.programme_id
          and c.cohort_id = items.cohort_id
          and rep.school_id = c.school_id
          and rep.programme_id = c.programme_id
          and rep.cohort_id = c.cohort_id
      )
    )
  )
);

drop policy if exists items_update on public.items;
create policy items_update on public.items for update to authenticated
using (
  created_by = app_uid()
  and app_role() in ('student', 'lecturer')
  and (app_role() = 'student' or app_approved())
)
with check (
  created_by = app_uid()
  and (
    (app_role() = 'lecturer' and app_approved())
    or (
      app_role() = 'student'
      and (
        (rep_approval_status = 'pending' and status = 'closed')
        or (
          rep_approval_status = 'approved'
          and exists (
            select 1 from public.course_reps r
            where r.course_id = items.course_id and r.student_id = app_uid()
          )
        )
      )
    )
  )
);

drop policy if exists items_read on public.items;
create policy items_read on public.items for select to authenticated using (
  app_role() = 'super_admin'
  or (
    school_id = app_school()
    and (
      rep_approval_status is null
      or rep_approval_status = 'approved'
      or created_by = app_uid()
    )
    and (
      created_by = app_uid()
      or payee_id = app_uid()
      or exists (
        select 1 from public.payments y
        where y.item_id = items.id and y.payer_id = app_uid()
      )
      or (
        course_id is null
        and (programme_id is null or exists (
          select 1 from public.profiles p
          where p.id = app_uid()
            and p.programme_id = items.programme_id
            and p.cohort_id = items.cohort_id
        ))
      )
      or exists (
        select 1 from public.enrollments e
        join public.profiles p on p.id = e.student_id
        where e.course_id = items.course_id
          and e.student_id = app_uid()
          and p.programme_id = items.programme_id
          and p.cohort_id = items.cohort_id
      )
      or (
        rep_approval_status = 'approved'
        and app_role() = 'student'
        and exists (
          select 1 from public.profiles p
          where p.id = app_uid()
            and p.programme_id = items.programme_id
            and p.cohort_id = items.cohort_id
        )
      )
      or exists (
        select 1 from public.courses c
        where c.id = items.course_id and c.lecturer_id = app_uid()
      )
    )
  )
);

create or replace function public.review_course_rep_dues(
  p_item_id uuid,
  p_decision text,
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  dues public.items%rowtype;
  review_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if app_role() is distinct from 'super_admin' then
    raise exception 'Only a Super Admin can review course-rep dues.';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Choose approve or reject.';
  end if;
  if p_decision = 'reject' and (review_note is null or length(review_note) < 5) then
    raise exception 'Enter at least 5 characters explaining why this request was rejected.';
  end if;

  select * into dues
  from public.items
  where id = p_item_id and rep_approval_status = 'pending'
  for update;
  if not found then
    raise exception 'This request is no longer waiting for review.';
  end if;

  if p_decision = 'approve' then
    if dues.deadline is not null and dues.deadline <= now() then
      raise exception 'The payment deadline has passed. Ask the course rep to submit a new request.';
    end if;
    if not exists (
      select 1 from public.payout_accounts pa
      where pa.profile_id = dues.payee_id
    ) then
      raise exception 'The course rep must add a Paystack payout account before this request can be approved.';
    end if;
    if not exists (
      select 1 from public.course_reps r
      join public.courses c on c.id = r.course_id
      join public.profiles rep on rep.id = r.student_id
      where r.course_id = dues.course_id
        and r.student_id = dues.created_by
        and c.school_id = dues.school_id
        and c.programme_id = dues.programme_id
        and c.cohort_id = dues.cohort_id
        and rep.programme_id = c.programme_id
        and rep.cohort_id = c.cohort_id
    ) then
      raise exception 'The requester is no longer the course rep for this cohort.';
    end if;
  end if;

  update public.items
  set rep_approval_status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      status = case when p_decision = 'approve' then 'open' else 'closed' end,
      rep_reviewed_by = app_uid(),
      rep_reviewed_at = now(),
      rep_review_note = review_note
  where id = dues.id;
end
$$;

revoke all on function public.review_course_rep_dues(uuid, text, text) from public, anon;
grant execute on function public.review_course_rep_dues(uuid, text, text) to authenticated;
