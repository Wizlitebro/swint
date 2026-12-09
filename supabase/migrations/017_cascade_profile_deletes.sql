-- 1. Convert all foreign keys pointing to public.profiles(id) to ON DELETE CASCADE
do $$
declare
  fk record;
begin
  for fk in
    select
      c.conname as constraint_name,
      n.nspname as schema_name,
      t.relname as table_name,
      a.attname as column_name
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_attribute a on a.attrelid = t.oid and a.attnum = any(c.conkey)
    where c.contype = 'f'
      and c.confrelid = 'public.profiles'::regclass
      and n.nspname = 'public'
      and c.confdeltype <> 'c'
  loop
    execute format(
      'alter table %I.%I drop constraint %I, add constraint %I foreign key (%I) references public.profiles(id) on delete cascade',
      fk.schema_name,
      fk.table_name,
      fk.constraint_name,
      fk.constraint_name,
      fk.column_name
    );
  end loop;
end $$;

-- 2. Now delete ofiahappiness140@gmail.com (all linked payments, enrollments, etc. cascade automatically)
delete from public.profiles
where id = 'n07smvg8d3YKDUKYknY6I2XmXLD3';