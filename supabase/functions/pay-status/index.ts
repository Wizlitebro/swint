import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { settle } from '../_shared/providers.ts';

// "Check again" button: the server asks the gateway. The browser's word is never used.
Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  const { ref, transaction_id } = await req.json();
  const { data: p } = await db.from('payments').select('*').eq('provider_ref', ref).eq('payer_id', me.id).maybeSingle();
  if (!p) throw new HttpError(404, 'We could not find that payment.');
  const status = await settle(p, typeof transaction_id === 'string' ? transaction_id : undefined);
  let txCode = p.tx_code;
  if (status === 'success' && !txCode) {
    const { data, error } = await db.from('payments').select('tx_code').eq('id', p.id).single();
    if (error) {
      console.error('Could not load the confirmed payment transaction code:', error.message);
      throw new HttpError(502, 'The payment is confirmed, but Swint could not load its receipt details yet. Try again shortly.');
    }
    txCode = data.tx_code;
  }
  return json({ id: p.id, status, tx_code: txCode });
}));
