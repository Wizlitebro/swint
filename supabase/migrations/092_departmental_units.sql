create table public.departmental_units (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references public.departments(id),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint departmental_units_department_name_key unique (department_id, name)
);

alter table public.departmental_units enable row level security;

grant select, insert, update, delete on public.departmental_units to authenticated;

create policy departmental_units_read on public.departmental_units
  for select to authenticated
  using (
    app_role() = 'super_admin'
    or exists (
      select 1
      from public.departments d
      where d.id = departmental_units.department_id
        and d.school_id = app_school()
    )
  );

create policy departmental_units_manage on public.departmental_units
  for all to authenticated
  using (
    app_role() = 'super_admin'
    or (
      app_role() = 'lecturer'
      and app_approved()
      and exists (
        select 1
        from public.departments d
        where d.id = departmental_units.department_id
          and d.school_id = app_school()
      )
    )
  )
  with check (
    app_role() = 'super_admin'
    or (
      app_role() = 'lecturer'
      and app_approved()
      and exists (
        select 1
        from public.departments d
        where d.id = departmental_units.department_id
          and d.school_id = app_school()
      )
    )
  );
