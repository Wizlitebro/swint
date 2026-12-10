import { SignJWT } from 'npm:jose@5';
import { db, handler, HttpError, json, requireUser, secretKey } from '../_shared/util.ts';

// A 40-second signed token for one paid payment. The app asks for a fresh one every 30 seconds.
Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  const { payment_id } = await req.json();
  const { data: p } = await db.from('payments').select('id,tx_code,status,payer_id').eq('id', payment_id).maybeSingle();
  if (!p || p.payer_id !== me.id || p.status !== 'success') throw new HttpError(403, 'There is no paid receipt for this payment.');
  const issuedAt = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({ pid: p.id }).setProtectedHeader({ alg: 'HS256' })
    .setAudience('swint-qr').setIssuedAt(issuedAt).setExpirationTime(issuedAt + 40).sign(secretKey());
  return json({ token, tx_code: p.tx_code, expires_at: (issuedAt + 40) * 1000 });
}));
