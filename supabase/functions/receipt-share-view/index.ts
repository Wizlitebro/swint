import { resolveSharedPaymentId } from '../_shared/receipt-share.ts';
import { db, handler, HttpError, json } from '../_shared/util.ts';

Deno.serve(handler(async (req) => {
  const { token } = await req.json();
  const paymentId = await resolveSharedPaymentId(token);
  if (!paymentId) throw new HttpError(404, 'This shared receipt link is invalid or has been disabled.');

  const { data: payment, error } = await db.from('payments')
    .select('tx_code,status,total_kobo,amount_kobo,fee_kobo,swint_fee_displayed_kobo,vat_gross_up_kobo,split_commission_kobo,who_pays_swint_fee,estimated_gateway_fee_kobo,payer_name,paid_at,provider,item:items(title,image_urls,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))')
    .eq('id', paymentId)
    .maybeSingle();
  if (error) throw error;
  if (!payment || payment.status !== 'success') {
    throw new HttpError(404, 'This shared receipt is no longer available.');
  }
  return json({ receipt: payment });
}));
