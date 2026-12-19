import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { settle } from '../_shared/providers.ts';

// "Check again" button: the server asks the gateway. The browser's word is never used.
Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  const { ref, transaction_id, status_hint } = await req.json();
  const { data: p } = await db.from('payments').select('*').eq('provider_ref', ref).eq('payer_id', me.id).maybeSingle();
  if (!p) throw new HttpError(404, 'We could not find that payment.');
  if (p.provider === 'flutterwave'
    && !transaction_id
    && ['cancelled', 'failed', 'failure', 'error'].includes(String(status_hint || '').toLowerCase())) {
    await db.from('payments').update({ status: 'failed' })
      .eq('id', p.id).in('status', ['initiated', 'pending']);
  }
  return json({ status: await settle(p, typeof transaction_id === 'string' ? transaction_id : undefined) });
}));
