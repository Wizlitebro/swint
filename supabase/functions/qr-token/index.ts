import { SignJWT } from 'npm:jose@5';
import { resolveSharedPaymentId } from '../_shared/receipt-share.ts';
import { db, handler, HttpError, json, requireUser, secretKey } from '../_shared/util.ts';

// A 40-second signed token for one paid payment. The app asks for a fresh one every 30 seconds.
Deno.serve(handler(async (req) => {
  const { payment_id, share_token } = await req.json();
  let payment;
  if (share_token) {
    const sharedPaymentId = await resolveSharedPaymentId(share_token);
    if (!sharedPaymentId) throw new HttpError(403, 'This shared receipt link is invalid or has been disabled.');
    const { data, error } = await db.from('payments').select('id,tx_code,status').eq('id', sharedPaymentId).maybeSingle();
    if (error) throw error;
    payment = data;
  } else {
    const me = await requireUser(req);
    const { data, error } = await db.from('payments').select('id,tx_code,status,payer_id').eq('id', payment_id).maybeSingle();
    if (error) throw error;
    if (data?.payer_id !== me.id) throw new HttpError(403, 'There is no paid receipt for this payment.');
    payment = data;
  }
  if (!payment || payment.status !== 'success') throw new HttpError(403, 'There is no paid receipt for this payment.');
  const issuedAt = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({ pid: payment.id }).setProtectedHeader({ alg: 'HS256' })
    .setAudience('swint-qr').setIssuedAt(issuedAt).setExpirationTime(issuedAt + 40).sign(secretKey());
  return json({ token, tx_code: payment.tx_code, expires_at: (issuedAt + 40) * 1000 });
}));
