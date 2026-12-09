insert into public.platform_settings (key, value)
values ('payments', '{"opay_enabled": true}'::jsonb)
on conflict (key) do nothing;
