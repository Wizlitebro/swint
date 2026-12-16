create or replace function public.featured_institutions()
returns table(
  id uuid,
  name text,
  short_name text,
  landing_logo_url text,
  landing_logo_alt text,
  landing_sort_order integer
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
    s.landing_sort_order
  from public.schools s
  where s.active
    and s.landing_featured
  order by s.landing_sort_order asc, s.short_name asc;
$$;

revoke all on function public.featured_institutions() from public, anon;
grant execute on function public.featured_institutions() to anon, authenticated;
