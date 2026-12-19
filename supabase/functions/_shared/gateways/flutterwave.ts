import { env, HttpError, safeEqual } from '../util.ts';

const BASE_URL = 'https://api.flutterwave.com/v3';
export const supportsSubaccounts = true;

async function request(path: string, init: RequestInit = {}) {
  const secret = env('FLW_SECRET_KEY').trim();
  if (!secret) throw new HttpError(503, 'Flutterwave is not configured. Add FLW_SECRET_KEY to Supabase Edge Function secrets.');
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json', ...init.headers },
    });
  } catch {
    throw new HttpError(502, 'Flutterwave could not be reached. Try again.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== 'success') {
    const providerMessage = [result?.message, result?.data?.message]
      .find((message) => typeof message === 'string' && message.trim());
    const safeMessage = typeof providerMessage === 'string'
      ? providerMessage.replace(/\s+/g, ' ').replace(/\b\d{10,}\b/g, '[redacted number]').slice(0, 180)
      : '';
    console.error('Flutterwave request failed:', {
      path,
      httpStatus: response.status,
      providerCode: result?.code,
      providerMessage: safeMessage || undefined,
    });
    throw new HttpError(502, `Flutterwave could not complete this request.${safeMessage ? ` ${safeMessage}` : ''}`);
  }
  return result.data;
}

export async function listBanks() {
  const data = await request('/banks/NG');
  if (!Array.isArray(data)) throw new HttpError(502, 'Flutterwave returned an invalid Nigerian bank list.');
  const banks = data
    .filter((bank) => bank && (typeof bank.code === 'string' || typeof bank.code === 'number')
      && typeof bank.name === 'string' && bank.active !== false)
    .map((bank) => ({ code: String(bank.code), name: bank.name.trim() }));
  if (!banks.length) throw new HttpError(502, 'Flutterwave returned no available Nigerian banks.');
  return banks.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export async function verifyAccount(bankCode: string, accountNumber: string) {
  const data = await request('/accounts/resolve', {
    method: 'POST',
    body: JSON.stringify({ account_number: accountNumber, account_bank: bankCode }),
  });
  if (typeof data?.account_name !== 'string' || !data.account_name.trim()) {
    throw new HttpError(400, 'Flutterwave could not verify this account. Check its Nigerian bank code and account number.');
  }
  return data.account_name.trim();
}

export async function createSubaccount(body: Record<string, unknown>) {
  const data = await request('/subaccounts', { method: 'POST', body: JSON.stringify(body) });
  const id = data?.subaccount_id ?? data?.id;
  if (typeof id !== 'string' && typeof id !== 'number') throw new HttpError(502, 'Flutterwave returned no subaccount reference.');
  return String(id);
}

export async function initialize(body: Record<string, unknown>) {
  const data = await request('/payments', { method: 'POST', body: JSON.stringify(body) });
  if (typeof data?.link !== 'string' || !data.link) throw new HttpError(502, 'Flutterwave returned no checkout link.');
  return data.link;
}

export async function verifyTransaction(transactionId: string) {
  return await request(`/transactions/${encodeURIComponent(transactionId)}/verify`).catch((error) => {
    if (error instanceof HttpError && error.status === 502 && error.message.startsWith('Flutterwave could not')) return null;
    throw error;
  });
}

export async function verifyWebhook(signature: string) {
  const secretHash = env('FLW_WEBHOOK_SECRET_HASH').trim();
  return Boolean(secretHash && safeEqual(signature, secretHash));
}
