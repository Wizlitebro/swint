create or replace function public.invoke_incomplete_signup_cleanup_job()
returns void
language plpgsql
security definer
set search_path = public, vault, net, pg_temp
as $$
declare
  project_url text;
  cron_secret text;
begin
  select
    max(case when name = 'swint_project_url' then decrypted_secret end),
    max(case when name = 'swint_payment_reminder_cron_secret' then decrypted_secret end)
  into project_url, cron_secret
  from vault.decrypted_secrets
  where name in ('swint_project_url', 'swint_payment_reminder_cron_secret');

  if project_url is null or cron_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(project_url, '/') || '/functions/v1/cleanup-incomplete-signups',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || cron_secret,
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
end;
$$;

revoke all on function public.invoke_incomplete_signup_cleanup_job() from public, anon, authenticated;
grant execute on function public.invoke_incomplete_signup_cleanup_job() to postgres;

do $$
declare
  existing_job bigint;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'swint-incomplete-signup-cleanup'
  loop
    perform cron.unschedule(existing_job);
  end loop;
  perform cron.schedule(
    'swint-incomplete-signup-cleanup',
    '0 3 * * *',
    'select public.invoke_incomplete_signup_cleanup_job();'
  );
end;
$$;
