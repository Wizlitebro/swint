alter table public.departmental_units
  add constraint departmental_units_id_department_key unique (id, department_id);

alter table public.academic_programmes
  add column departmental_unit_id uuid,
  add constraint academic_programmes_departmental_unit_fkey
    foreign key (departmental_unit_id, department_id)
    references public.departmental_units(id, department_id);

create index academic_programmes_departmental_unit_id_idx
  on public.academic_programmes(departmental_unit_id);
