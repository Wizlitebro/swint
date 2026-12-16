alter table public.schools
  add column if not exists landing_featured boolean not null default false,
  add column if not exists landing_logo_url text,
  add column if not exists landing_logo_alt text,
  add column if not exists landing_sort_order integer not null default 0;

alter table public.schools
  drop constraint if exists schools_landing_logo_https_check;

alter table public.schools
  add constraint schools_landing_logo_https_check
  check (
    landing_logo_url is null
    or landing_logo_url ~ '^https://'
  );

update public.schools
set landing_featured = true,
    landing_logo_alt = coalesce(landing_logo_alt, name),
    landing_sort_order = 10
where short_name = 'UNIUYO';

update public.schools
set landing_featured = true,
    landing_logo_alt = coalesce(landing_logo_alt, name),
    landing_sort_order = 20
where short_name = 'FPNO';
