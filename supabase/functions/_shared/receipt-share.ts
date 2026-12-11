import { db } from './util.ts';

export function createReceiptShareToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function hashReceiptShareToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function resolveSharedPaymentId(token: unknown) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/i.test(token)) return null;
  const tokenHash = await hashReceiptShareToken(token);
  const { data, error } = await db.from('receipt_shares')
    .select('payment_id')
    .eq('token_hash', tokenHash)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) throw error;
  return data?.payment_id || null;
}
