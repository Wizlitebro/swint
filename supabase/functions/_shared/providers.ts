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
function opayConfig() {
  const missing = ['OPAY_MERCHANT_ID', 'OPAY_PUBLIC_KEY', 'OPAY_SECRET_KEY']
    .filter((name) => !env(name).trim());
  if (missing.length) {
    throw new HttpError(503, `OPay is not configured. Add ${missing.join(', ')} to Supabase Edge Function secrets.`);
  }
  return {
    baseUrl: OP().replace(/\/+$/, ''),
    merchantId: env('OPAY_MERCHANT_ID').trim(),
    publicKey: env('OPAY_PUBLIC_KEY').trim(),
    secretKey: env('OPAY_SECRET_KEY').trim(),
  };
}

export async function opayInit(body: Record<string, unknown>): Promise<string> {
  const config = opayConfig();
  const r = await fetch(`${config.baseUrl}/api/v1/international/cashier/create`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.publicKey}`, MerchantId: config.merchantId, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => null);
  const url = j?.data?.cashierUrl;
  if (!r.ok || typeof url !== 'string' || !url) {
    console.error('OPay cashier creation failed:', { httpStatus: r.status, code: j?.code });
    throw new HttpError(502, 'OPay could not start this payment. Check the merchant configuration or try again.');
  }
  return url;
}
export async function opayStatus(reference: string) {
  const config = opayConfig();
  const body = JSON.stringify({ country: 'NG', reference });
  const sig = await hmacHex(config.secretKey, body); // signature is over the exact body sent
  const r = await fetch(`${config.baseUrl}/api/v1/international/cashier/status`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sig}`, MerchantId: config.merchantId, 'Content-Type': 'application/json' },
    body,
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.data) {
    console.error('OPay payment status lookup failed:', { httpStatus: r.status, code: j?.code });
    throw new HttpError(502, 'OPay could not confirm this payment. Try again.');
  }
  return j.data;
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
