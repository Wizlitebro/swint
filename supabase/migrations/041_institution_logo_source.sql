alter table public.schools
  add column if not exists landing_logo_source text not null default 'code',
  add column if not exists landing_logo_path text;

alter table public.schools
  drop constraint if exists schools_landing_logo_source_check;

alter table public.schools
  add constraint schools_landing_logo_source_check
  check (landing_logo_source in ('url', 'code'));

alter table public.schools
  drop constraint if exists schools_landing_logo_path_check;

alter table public.schools
  add constraint schools_landing_logo_path_check
  check (
    landing_logo_path is null
    or landing_logo_path like '/institution-logos/%'
    or landing_logo_path like '/bank-logos/%'
  );

update public.schools
set landing_logo_source = 'code',
    landing_logo_path = case
      when short_name = 'FEDPOLYNEK' then '/bank-logos/fpno-crest.png'
      when short_name = 'UNIUYO' then '/institution-logos/uniuyo.svg'
      else null
    end
where short_name in ('FEDPOLYNEK', 'UNIUYO');

drop function if exists public.featured_institutions();
create or replace function public.featured_institutions()
returns table(
  id uuid,
  name text,
  short_name text,
  landing_logo_url text,
  landing_logo_alt text,
  landing_sort_order integer,
  landing_logo_source text,
  landing_logo_path text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id,
    s.name,
    s.short_name,
    s.landing_logo_url,
    coalesce(s.landing_logo_alt, s.name),
    s.landing_sort_order,
    s.landing_logo_source,
    s.landing_logo_path
  from public.schools s
  where s.active
    and s.landing_featured
  order by s.landing_sort_order asc, s.short_name asc;
$$;

grant execute on function public.featured_institutions() to anon, authenticated;
