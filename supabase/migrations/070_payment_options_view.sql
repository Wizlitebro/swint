-- This view is intentionally limited to creator_id, gateway and mode.
-- It lets authenticated users discover which of a collector's payment
-- options are active without exposing bank details or account numbers.
drop view if exists public.available_creator_payment_options;

create view public.available_creator_payment_options
with (security_invoker = false)
as
select creator_id, gateway, mode
from public.creator_payment_accounts
where is_active and is_verified;

grant select on public.available_creator_payment_options to authenticated;
