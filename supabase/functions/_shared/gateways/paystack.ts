import { env, fetchWithTimeout, hmacHex, HttpError, safeEqual } from '../util.ts';

const BASE_URL = 'https://api.paystack.co';
export const supportsSubaccounts = true;

export const headers = () => ({
  Authorization: `Bearer ${env('PAYSTACK_SECRET_KEY')}`,
  'Content-Type': 'application/json',
});

async function request(path: string, init: RequestInit = {}, includeMeta = false, timeoutMs = 0) {
  let response: Response;
  try {
    response = timeoutMs
      ? await fetchWithTimeout(`${BASE_URL}${path}`, { ...init, headers: { ...headers(), ...init.headers } }, timeoutMs)
      : await fetch(`${BASE_URL}${path}`, { ...init, headers: { ...headers(), ...init.headers } });
  } catch {
    throw new HttpError(502, 'Paystack could not be reached. Try again.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== true) {
    console.error('Paystack request failed:', { path, httpStatus: response.status, providerMessage: result?.message });
    throw new HttpError(502, typeof result?.message === 'string' ? `Paystack: ${result.message}` : 'Paystack could not complete this request.');
  }
  return includeMeta ? result : result.data;
}

export async function listBanks() {
  const banks: { name: string; code: string }[] = [];
  let next = '';
  for (let page = 0; page < 6; page += 1) {
    const result = await request(`/bank?country=nigeria&currency=NGN&perPage=100${next ? `&next=${encodeURIComponent(next)}` : ''}`, {}, true);
    const data = result.data;
    if (!Array.isArray(data)) throw new HttpError(502, 'Paystack returned an invalid Nigerian bank list.');
    for (const bank of data) {
      if (typeof bank.name === 'string' && typeof bank.code === 'string'
        && bank.active === true && bank.supports_transfer === true && bank.is_deleted !== true) {
        banks.push({ name: bank.name, code: bank.code });
      }
    }
    next = result.meta?.next ?? '';
    if (!next) break;
  }
  if (!banks.length) throw new HttpError(502, 'Paystack returned no available Nigerian banks.');
  return banks.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export async function verifyAccount(bankCode: string, accountNumber: string) {
  const data = await request(`/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`);
  if (typeof data?.account_name !== 'string' || !data.account_name.trim()) {
    throw new HttpError(400, 'Paystack could not verify this account. Check the selected bank and account number.');
  }
  return data.account_name.trim();
}

export async function createSubaccount(body: Record<string, unknown>, subaccountCode?: string) {
  const path = subaccountCode ? `/subaccount/${encodeURIComponent(subaccountCode)}` : '/subaccount';
  const data = await request(path, { method: subaccountCode ? 'PUT' : 'POST', body: JSON.stringify(body) });
  if (typeof data?.subaccount_code !== 'string') throw new HttpError(502, 'Paystack returned no subaccount reference.');
  return data.subaccount_code;
}

export async function initialize(body: Record<string, unknown>) {
  const data = await request('/transaction/initialize', { method: 'POST', body: JSON.stringify(body) });
  if (typeof data?.authorization_url !== 'string') throw new HttpError(502, 'Paystack returned no checkout link.');
  return data.authorization_url;
}

export async function verifyTransaction(reference: string) {
  return await request(`/transaction/verify/${encodeURIComponent(reference)}`, {}, false, 8000).catch((error) => {
    if (error instanceof HttpError && error.status === 502 && error.message.includes('Paystack:')) return null;
    throw error;
  });
}

export async function verifyWebhook(rawBody: string, signature: string) {
  const secret = env('PAYSTACK_SECRET_KEY');
  if (!secret) return false;
  return safeEqual(signature, await hmacHex(secret, rawBody));
}
