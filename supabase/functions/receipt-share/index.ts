import { createReceiptShareToken, hashReceiptShareToken } from '../_shared/receipt-share.ts';
import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';

Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  const { action, payment_id } = await req.json();
  if (!['create', 'revoke'].includes(action) || typeof payment_id !== 'string') {
    throw new HttpError(400, 'Choose a receipt and a valid share action.');
  }

  const { data: payment, error: paymentError } = await db.from('payments')
    .select('id,payer_id,status')
    .eq('id', payment_id)
    .maybeSingle();
  if (paymentError) throw paymentError;
  if (!payment || payment.payer_id !== me.id) throw new HttpError(404, 'We could not find this receipt.');
  if (payment.status !== 'success') throw new HttpError(409, 'Only confirmed payments can be shared.');

  if (action === 'revoke') {
    const { error } = await db.from('receipt_shares')
      .update({ revoked_at: new Date().toISOString() })
      .eq('payment_id', payment.id)
      .eq('payer_id', me.id)
      .is('revoked_at', null);
    if (error) throw error;
    return json({ revoked: true });
  }

  const token = createReceiptShareToken();
  const tokenHash = await hashReceiptShareToken(token);
  const { error } = await db.from('receipt_shares').insert({
    token_hash: tokenHash,
    payment_id: payment.id,
    payer_id: me.id,
  });
  if (error) throw error;
  return json({ token });
}));
