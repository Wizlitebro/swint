import { env, handler, HttpError, json, requireUser } from '../_shared/util.ts';

Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  if (me.role !== 'super_admin') throw new HttpError(403, 'Only Super Admins can view payment gateway configuration.');
  const { action } = await req.json();
  if (action !== 'status') throw new HttpError(400, 'Unknown payment gateway settings action.');

  const opayBaseUrl = env('OPAY_BASE_URL').trim().replace(/\/+$/, '');
  const validOpayBaseUrl = ['https://testapi.opaycheckout.com', 'https://liveapi.opaycheckout.com'].includes(opayBaseUrl);
  return json({
    credentials: {
      paystack: Boolean(env('PAYSTACK_SECRET_KEY').trim()),
      opay: Boolean(env('OPAY_MERCHANT_ID').trim() && env('OPAY_PUBLIC_KEY').trim() && env('OPAY_SECRET_KEY').trim() && validOpayBaseUrl),
      flutterwave: Boolean(env('FLW_SECRET_KEY').trim() && env('FLW_WEBHOOK_SECRET_HASH').trim()),
    },
    opay_environment: opayBaseUrl === 'https://liveapi.opaycheckout.com'
      ? 'live'
      : opayBaseUrl === 'https://testapi.opaycheckout.com' ? 'sandbox' : 'endpoint not configured',
    credentialStore: 'Supabase Edge Function Secrets',
  });
}));
