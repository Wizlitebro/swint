import { db } from '../_shared/util.ts';
import { settle } from '../_shared/providers.ts';
import { verifyWebhook } from '../_shared/gateways/flutterwave.ts';

Deno.serve(async (req) => {
  const signature = req.headers.get('verif-hash') ?? '';
  if (!await verifyWebhook(signature)) {
    return new Response('unauthorized', { status: 401 });
  }

  try {
    const event = await req.json();
    const transactionId = event?.data?.id;
    const reference = event?.data?.tx_ref;
    if (transactionId && typeof reference === 'string') {
      const { data: payment, error } = await db.from('payments').select('*')
        .eq('provider', 'flutterwave').eq('provider_ref', reference).maybeSingle();
      if (error) throw error;
      if (payment) await settle(payment, String(transactionId));
    }
    return new Response('ok');
  } catch (error) {
    console.error('Flutterwave webhook processing failed:', error);
    return new Response('retry', { status: 500 });
  }
});
