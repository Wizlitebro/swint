alter table public.payments
  add column if not exists swint_fee_displayed_kobo bigint not null default 0
    check (swint_fee_displayed_kobo >= 0),
  add column if not exists vat_gross_up_kobo bigint not null default 0
    check (vat_gross_up_kobo >= 0),
  add column if not exists split_commission_kobo bigint not null default 0
    check (split_commission_kobo >= 0),
  add column if not exists who_pays_swint_fee text
    check (who_pays_swint_fee is null or who_pays_swint_fee in ('payer', 'payee'));

update public.payments
set swint_fee_displayed_kobo = fee_kobo,
    split_commission_kobo = fee_kobo
where swint_fee_displayed_kobo = 0
  and split_commission_kobo = 0
  and fee_kobo > 0;
