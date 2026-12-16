alter table public.schools
  add column if not exists allow_dark_mode boolean not null default false;

update public.schools
set allow_dark_mode = true
where short_name = 'FEDPOLYNEK'
   or name ilike 'Federal Polytechnic, Nekede'
   or name ilike 'Federal Polytechnic Nekede';
