import { db } from '../_shared/util.ts';
import { settle } from '../_shared/providers.ts';
import { verifyWebhook } from '../_shared/gateways/opay.ts';

// The callback body is only a hint. We read the reference, then ask OPay's status API ourselves,
// so a forged callback can do nothing except trigger a harmless status check.
Deno.serve(async (req) => {
  try {
    const body = await req.json().catch(() => ({}));
    const ref = body?.payload?.reference;
    if (verifyWebhook(body) && typeof ref === 'string') {
      const { data: p } = await db.from('payments').select('*').eq('provider_ref', ref).maybeSingle();
      if (p) await settle(p);
    }
    return new Response(JSON.stringify({ code: '00000', message: 'SUCCESSFUL' }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) { console.error(e); return new Response('retry', { status: 500 }); }
});
