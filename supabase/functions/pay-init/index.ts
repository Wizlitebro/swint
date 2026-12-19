import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { getGateway } from '../_shared/gateways/registry.ts';
import { settle } from '../_shared/providers.ts';

Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  const { item_id, provider } = await req.json();
  const activeRole = me.active_role || me.role;
  const hasStudentRole = me.role === 'student'
    || me.primary_role === 'student'
    || (Array.isArray(me.available_roles) && me.available_roles.includes('student'));
  if (activeRole !== 'student' || !hasStudentRole) {
    throw new HttpError(403, 'Only student accounts can make payments.');
  }
  if (!['paystack', 'opay', 'flutterwave'].includes(provider)) throw new HttpError(400, 'Choose a payment method.');

  const { data: methods, error: settingsError } = await db.from('platform_settings')
    .select('value').eq('key', 'payments').maybeSingle();
  if (settingsError) throw settingsError;
  const enabled = provider === 'paystack'
    ? methods?.value?.paystack_enabled !== false
    : methods?.value?.[`${provider}_enabled`] === true;
  if (!enabled) throw new HttpError(409, `${provider === 'opay' ? 'OPay' : provider === 'flutterwave' ? 'Flutterwave' : 'Paystack'} payments are currently turned off.`);

  let configuredUrl: URL;
  try {
    configuredUrl = new URL(env('APP_URL').replace(/\/+$/, ''));
  } catch {
    throw new HttpError(503, 'Payments are not configured correctly. Set APP_URL to the app origin, without a path, and try again.');
  }
  if (!['http:', 'https:'].includes(configuredUrl.protocol) || configuredUrl.pathname !== '/') {
    throw new HttpError(503, 'Payments are not configured correctly. Set APP_URL to the app origin, without a path, and try again.');
  }
  const appUrl = configuredUrl.origin;

  const { data: item } = await db.from('items').select('*').eq('id', item_id).maybeSingle();
  if (!item || item.school_id !== me.school_id) throw new HttpError(404, 'We could not find this item.');
  if (item.is_draft) throw new HttpError(409, 'This item is still a draft and cannot accept payments.');
  if (item.archived_at) throw new HttpError(409, 'This item has been archived.');
  if (item.rep_approval_status === 'pending') {
    throw new HttpError(409, 'This departmental dues request is awaiting Super Admin review.');
  }
  if (item.rep_approval_status === 'rejected') {
    throw new HttpError(409, 'This departmental dues request was not approved.');
  }
  if (item.status !== 'open') throw new HttpError(409, 'This item is closed.');
  if (item.deadline && new Date(item.deadline) < new Date()) throw new HttpError(409, 'The deadline for this item has passed.');
  if (!item.providers.includes(provider)) throw new HttpError(400, 'This item does not accept that payment method.');

  if (item.rep_approval_status === 'approved') {
    if (!item.course_id || !item.programme_id || !item.cohort_id
      || item.programme_id !== me.programme_id || item.cohort_id !== me.cohort_id) {
      throw new HttpError(403, 'This payment is for a different programme or class/cohort.');
    }
  } else if (item.course_id) {
    if (!item.programme_id || !item.cohort_id
      || item.programme_id !== me.programme_id || item.cohort_id !== me.cohort_id) {
      throw new HttpError(403, 'This payment is for a different programme or class/cohort.');
    }
    const { data: enr } = await db.from('enrollments').select('student_id')
      .eq('course_id', item.course_id).eq('student_id', me.id).maybeSingle();
    if (!enr) throw new HttpError(403, 'Join this course first, then you can pay.');
  }
  if (item.created_by === me.id || item.payee_id === me.id) {
    throw new HttpError(400, 'You cannot pay for your own item.');
  }

  // Check existing payments for this item + student
  const { data: existing } = await db.from('payments')
    .select('*')
    .eq('item_id', item.id)
    .eq('payer_id', me.id)
    .in('status', ['success', 'initiated', 'pending'])
    .order('created_at', { ascending: false });

  if (existing?.some((p) => p.status === 'success')) {
    throw new HttpError(409, 'You have already paid for this item.');
  }

  // Settle any open attempts first; mark non-successful open attempts as failed so we issue a fresh link
  for (const open of existing ?? []) {
    const settledStatus = await settle(open);
    if (settledStatus === 'success') {
      throw new HttpError(409, 'You have already paid for this item.');
    }
    const { error: closeError } = await db.from('payments')
      .update({ status: 'failed' })
      .eq('id', open.id)
      .in('status', ['initiated', 'pending']);
    if (closeError) throw closeError;
  }

  const { data: setting } = await db.from('platform_settings').select('value').eq('key', 'fee').single();
  const fee = setting!.value;
  let feeKobo = 0;
  if (fee.enabled) {
    if (fee.mode === 'flat') {
      const { count: successfulSales } = await db
        .from('payments')
        .select('id', { count: 'exact', head: true })
        .eq('payee_id', item.payee_id)
        .eq('status', 'success');
      if ((successfulSales || 0) >= (fee.free_successful_sales || 100)) {
        feeKobo = Math.max(0, Number(fee.flat_fee_kobo || 5000));
      }
    } else {
      feeKobo = Math.round((item.amount_kobo * (fee.percent_bps || 10)) / 10000);
    }
  }
  const total = item.amount_kobo + (fee.bearer === 'payee' ? 0 : feeKobo);

  const { data: payout, error: payoutError } = await db.from('creator_payment_accounts')
    .select('subaccount_id,mode,is_verified,is_active')
    .eq('creator_id', item.payee_id)
    .eq('gateway', provider)
    .maybeSingle();
  if (payoutError) throw payoutError;
  if (!payout?.is_active || !payout.is_verified) {
    throw new HttpError(409, `The collector has not configured an active ${provider} payment option.`);
  }
  if (getGateway(provider).supportsSubaccounts) {
    if (payout.mode !== 'subaccount' || !payout.subaccount_id) {
      throw new HttpError(409, `The collector has not connected a ${provider} subaccount.`);
    }
  } else if (payout.mode !== 'platform_ledger_only') {
    throw new HttpError(409, 'OPay payments must use the platform ledger. Reconnect OPay from the collector payout settings.');
  }

  const id = crypto.randomUUID();
  const ref = 'swt_' + id.replaceAll('-', '');
  const { error } = await db.from('payments').insert({
    id,
    item_id: item.id,
    payer_id: me.id,
    payee_id: item.payee_id,
    school_id: item.school_id,
    course_id: item.course_id,
    amount_kobo: item.amount_kobo,
    fee_kobo: feeKobo,
    total_kobo: total,
    provider,
    provider_ref: ref,
    status: 'initiated',
    payer_name: me.full_name,
    payer_identifier: String(me.matric_number ?? '').trim() || null,
    settlement: provider === 'opay' ? 'held' : 'split',
  });
  if (error) {
    if (error.code === '23505') {
      throw new HttpError(409, 'A payment for this item is already in progress. Wait a moment and try again.');
    }
    throw error;
  }

  const returnUrl = `${appUrl}/pay/return?ref=${ref}`;
  let url: string;
  try {
    if (provider === 'paystack') {
      url = await getGateway('paystack').initialize({
          email: me.email,
          amount: total,
          currency: 'NGN',
          reference: ref,
          callback_url: returnUrl,
          subaccount: payout.subaccount_id,
          bearer: 'subaccount',
          ...(feeKobo > 0 ? {
            transaction_charge: feeKobo,
          } : {}),
          metadata: { payment_id: id, item_id: item.id },
        });
    } else if (provider === 'flutterwave') {
      url = await getGateway('flutterwave').initialize({
        tx_ref: ref,
        amount: (total / 100).toFixed(2),
        currency: 'NGN',
        redirect_url: returnUrl,
        customer: { email: me.email, name: me.full_name },
        customizations: {
          title: "Swint' payment",
          description: String(item.title).slice(0, 100),
        },
        subaccounts: [{
          id: payout.subaccount_id,
          transaction_charge_type: 'flat',
          transaction_charge: Number((feeKobo / 100).toFixed(2)),
        }],
        meta: { payment_id: id, item_id: item.id },
      });
    } else {
      url = await getGateway('opay').initialize({
          country: 'NG',
          reference: ref,
          amount: { total, currency: 'NGN' },
          returnUrl,
          cancelUrl: `${appUrl}/student`,
          callbackUrl: `${env('SUPABASE_URL')}/functions/v1/opay-webhook`,
          userClientIP: (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || '127.0.0.1',
          expireAt: 30,
          product: {
            name: String(item.title).slice(0, 100),
            description: `Payment to ${item.payee_name ?? 'collector'}`,
          },
        });
    }
  } catch (e) {
    await db.from('payments').update({ status: 'failed' }).eq('id', id);
    throw e;
  }

  const { error: checkoutError } = await db.from('payments').update({ checkout_url: url, status: 'pending' }).eq('id', id);
  if (checkoutError) {
    console.error(`Could not save ${provider} checkout URL:`, checkoutError.message);
    throw new HttpError(502, `${provider === 'opay' ? 'OPay' : provider === 'flutterwave' ? 'Flutterwave' : 'Paystack'} created a checkout, but Swint could not save it. Contact support before trying again.`);
  }
  return json({ url });
}));