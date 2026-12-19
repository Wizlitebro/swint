import { db } from '../_shared/util.ts';
import { settle } from '../_shared/providers.ts';
import { verifyWebhook } from '../_shared/gateways/paystack.ts';

Deno.serve(async (req) => {
  const raw = await req.text();
  const sig = req.headers.get('x-paystack-signature') ?? '';
  if (!await verifyWebhook(raw, sig)) return new Response('bad signature', { status: 401 });
  try {
    const evt = JSON.parse(raw);
    await db.from('webhook_events').upsert({ provider: 'paystack', event_id: `${evt.event}:${evt.data?.id ?? evt.data?.reference}` }, { ignoreDuplicates: true });
    if (evt.event === 'charge.success' && evt.data?.reference) {
      const { data: p } = await db.from('payments').select('*').eq('provider_ref', evt.data.reference).maybeSingle();
      if (p) await settle(p); // re-checks with Paystack; repeated deliveries are harmless
    }
    return new Response('ok');
  } catch (e) { console.error(e); return new Response('retry', { status: 500 }); } // Paystack retries on non-200
});
