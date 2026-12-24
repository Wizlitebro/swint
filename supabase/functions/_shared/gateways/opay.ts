import { hmac } from 'npm:@noble/hashes@1.8.0/hmac';
import { sha3_512 } from 'npm:@noble/hashes@1.8.0/sha3';
import { env, fetchWithTimeout, hmacHex, HttpError, safeEqual } from '../util.ts';

export const supportsSubaccounts = false;

function config() {
  const missing = ['OPAY_MERCHANT_ID', 'OPAY_PUBLIC_KEY', 'OPAY_SECRET_KEY', 'OPAY_BASE_URL']
    .filter((name) => !env(name).trim());
  if (missing.length) throw new HttpError(503, `OPay is not configured. Add ${missing.join(', ')} to Supabase Edge Function secrets.`);
  const baseUrl = env('OPAY_BASE_URL').trim().replace(/\/+$/, '');
  if (!['https://testapi.opaycheckout.com', 'https://liveapi.opaycheckout.com'].includes(baseUrl)) {
    throw new HttpError(503, 'OPAY_BASE_URL must be the official OPay sandbox or production endpoint.');
  }
  return {
    baseUrl,
    merchantId: env('OPAY_MERCHANT_ID').trim(),
    publicKey: env('OPAY_PUBLIC_KEY').trim(),
    secretKey: env('OPAY_SECRET_KEY').trim(),
  };
}

export async function createSubaccount() {
  return { subaccountId: null, mode: 'platform_ledger_only' as const };
}

export async function initialize(body: Record<string, unknown>) {
  const settings = config();
  let response: Response;
  try {
    response = await fetch(`${settings.baseUrl}/api/v1/international/cashier/create`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.publicKey}`, MerchantId: settings.merchantId, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new HttpError(502, 'OPay could not be reached to start this payment. Try again.');
  }
  const result = await response.json().catch(() => null);
  const url = result?.data?.cashierUrl;
  if (!response.ok || typeof url !== 'string' || !url) {
    console.error('OPay cashier creation failed:', { httpStatus: response.status, code: result?.code });
    throw new HttpError(502, 'OPay could not start this payment. Check the OPay configuration or try again.');
  }
  return url;
}

export async function verifyTransaction(reference: string) {
  const settings = config();
  const body = JSON.stringify({ country: 'NG', reference });
  const signature = await hmacHex(settings.secretKey, body);
  let response: Response;
  try {
    response = await fetchWithTimeout(`${settings.baseUrl}/api/v1/international/cashier/status`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${signature}`, MerchantId: settings.merchantId, 'Content-Type': 'application/json' },
      body,
    }, 8000);
  } catch {
    throw new HttpError(502, 'OPay could not be reached to confirm this payment. Try again.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.data) {
    console.error('OPay payment status lookup failed:', { httpStatus: response.status, code: result?.code });
    throw new HttpError(502, 'OPay could not confirm this payment. Try again.');
  }
  return result.data;
}

export function verifyWebhook(event: unknown) {
  const payload = (event as any)?.payload;
  const signature = (event as any)?.sha512;
  const secret = env('OPAY_SECRET_KEY').trim();
  if ((event as any)?.type !== 'transaction-status'
    || !payload || typeof signature !== 'string' || !secret
    || typeof payload.amount !== 'string'
    || typeof payload.currency !== 'string'
    || typeof payload.reference !== 'string'
    || typeof payload.refunded !== 'boolean'
    || typeof payload.status !== 'string'
    || typeof payload.timestamp !== 'string'
    || typeof payload.token !== 'string'
    || typeof payload.transactionId !== 'string') {
    return false;
  }
  const canonical = `{Amount:"${payload.amount}",Currency:"${payload.currency}",Reference:"${payload.reference}",Refunded:${payload.refunded ? 't' : 'f'},Status:"${payload.status}",Timestamp:"${payload.timestamp}",Token:"${payload.token}",TransactionID:"${payload.transactionId}"}`;
  const digest = hmac(sha3_512, new TextEncoder().encode(secret), new TextEncoder().encode(canonical));
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return safeEqual(signature.toLowerCase(), expected);
}
