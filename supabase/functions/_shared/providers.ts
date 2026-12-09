import { db, env, hmacHex, HttpError } from './util.ts';

const PS = 'https://api.paystack.co';
export const psHeaders = () => ({ Authorization: `Bearer ${env('PAYSTACK_SECRET_KEY')}`, 'Content-Type': 'application/json' });

export async function paystackInit(body: Record<string, unknown>): Promise<string> {
  const r = await fetch(`${PS}/transaction/initialize`, { method: 'POST', headers: psHeaders(), body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.status) { console.error('paystack init', j); throw new HttpError(502, 'Paystack could not start this payment. Try again.'); }
  return j.data.authorization_url;
}
export async function paystackVerify(ref: string) {
  const r = await fetch(`${PS}/transaction/verify/${encodeURIComponent(ref)}`, { headers: psHeaders() });
  const j = await r.json();
  return j.status ? j.data : null;
}

// OPay Cashier. Sandbox by default; set OPAY_BASE_URL=https://liveapi.opaycheckout.com for live.
const OP = () => env('OPAY_BASE_URL') || 'https://testapi.opaycheckout.com';
export async function opayInit(body: Record<string, unknown>): Promise<string> {
  const r = await fetch(`${OP()}/api/v1/international/cashier/create`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('OPAY_PUBLIC_KEY')}`, MerchantId: env('OPAY_MERCHANT_ID'), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  const url = j?.data?.cashierUrl;
  if (!url) { console.error('opay init', j); throw new HttpError(502, 'OPay could not start this payment. Try again.'); }
  return url;
}
export async function opayStatus(reference: string) {
  const body = JSON.stringify({ country: 'NG', reference });
  const sig = await hmacHex(env('OPAY_SECRET_KEY'), body); // signature is over the exact body sent
  const r = await fetch(`${OP()}/api/v1/international/cashier/status`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sig}`, MerchantId: env('OPAY_MERCHANT_ID'), 'Content-Type': 'application/json' },
    body,
  });
  const j = await r.json();
  return j?.data ?? null;
}

// The only place a payment becomes "success". Never trusts the browser or the webhook body:
// it asks the gateway directly and checks the amount before calling the database function.
export async function settle(p: any): Promise<string> {
  if (p.status === 'success') return 'success';
  if (p.provider === 'paystack') {
    const d = await paystackVerify(p.provider_ref);
    if (!d) return p.status;
    if (d.status === 'success') {
      if (d.currency !== 'NGN' || Number(d.amount) !== Number(p.total_kobo)) {
        await db.from('payments').update({ flag: 'amount_mismatch' }).eq('id', p.id);
        return p.status;
      }
      const { data } = await db.rpc('finalize_payment', { p_ref: p.provider_ref, p_gateway_fee: d.fees ?? null, p_paid_at: d.paid_at ?? null });
      return data?.status ?? p.status;
    }
    if (d.status === 'failed') await db.from('payments').update({ status: 'failed' }).eq('id', p.id).in('status', ['initiated', 'pending']);
  } else {
    const d = await opayStatus(p.provider_ref);
    if (!d) return p.status;
    if (d.status === 'SUCCESS') {
      if (Number(d.amount?.total) !== Number(p.total_kobo)) {
        await db.from('payments').update({ flag: 'amount_mismatch' }).eq('id', p.id);
        return p.status;
      }
      const { data } = await db.rpc('finalize_payment', { p_ref: p.provider_ref, p_gateway_fee: null, p_paid_at: null });
      return data?.status ?? p.status;
    }
    if (d.status === 'FAIL' || d.status === 'CLOSE') await db.from('payments').update({ status: 'failed' }).eq('id', p.id).in('status', ['initiated', 'pending']);
  }
  const { data } = await db.from('payments').select('status').eq('id', p.id).single();
  return data?.status ?? p.status;
}
