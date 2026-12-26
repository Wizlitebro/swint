import { db, env, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { getGateway } from '../_shared/gateways/registry.ts';
import { settle } from '../_shared/providers.ts';
import { estimateProviderFeeKobo, getPaystackTransactionChargeKobo } from '../../../shared/payment-fees.ts';
import {
  calculateFlutterwaveCustomerFeeKobo,
  calculateFlutterwaveFeeBreakdown,
} from '../../../shared/flutterwave-fees.ts';
import { itemMatchesStudentAudience } from '../_shared/payment-audience.ts';

Deno.serve(handler(async (req) => {
  const requestStartedAt = performance.now();
  const me = await requireUser(req);
  const { item_id, provider, preview } = await req.json();
  const isPreview = preview === true;
  const activeRole = me.active_role || me.role;
  const hasStudentRole = me.role === 'student'
    || me.primary_role === 'student'
    || (Array.isArray(me.available_roles) && me.available_roles.includes('student'));
  if (activeRole !== 'student' || !hasStudentRole) {
    throw new HttpError(403, 'Only student accounts can make payments.');
  }
  if (!['paystack', 'opay', 'flutterwave'].includes(provider)) throw new HttpError(400, 'Choose a payment method.');

  const preflightStartedAt = performance.now();
  const [methodsResult, itemResult, feeResult] = await Promise.all([
    db.from('platform_settings').select('value').eq('key', 'payments').maybeSingle(),
    db.from('items').select('*').eq('id', item_id).maybeSingle(),
    db.from('platform_settings').select('value').eq('key', 'fee').maybeSingle(),
  ]);
  if (methodsResult.error) {
    console.error('Could not load payment settings:', methodsResult.error.message);
    throw new HttpError(500, 'Could not load payment settings. Try again.');
  }
  if (itemResult.error) {
    console.error('Could not load this payment item:', itemResult.error.message);
    throw new HttpError(500, 'Could not load this payment item. Try again.');
  }
  if (feeResult.error || !feeResult.data) {
    console.error('Could not load payment fee settings:', feeResult.error?.message ?? 'No fee configuration found.');
    throw new HttpError(500, 'Could not load payment fee settings. Try again.');
  }
  const methods = methodsResult.data;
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

  const item = itemResult.data;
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

  if (!itemMatchesStudentAudience(item, me)) {
    throw new HttpError(403, 'This payment is for a different programme or class/cohort.');
  }
  if (item.course_id && item.rep_approval_status !== 'approved') {
    const { data: enr } = await db.from('enrollments').select('student_id')
      .eq('course_id', item.course_id).eq('student_id', me.id).maybeSingle();
    if (!enr) throw new HttpError(403, 'Join this course first, then you can pay.');
  }
  if (item.created_by === me.id || item.payee_id === me.id) {
    throw new HttpError(400, 'You cannot pay for your own item.');
  }

  const { data: schoolFeePolicy, error: schoolFeeError } = await db.from('institution_fee_requests')
    .select('active_mode,active_free_successful_sales,active_percent_bps')
    .eq('school_id', item.school_id)
    .maybeSingle();
  if (schoolFeeError) {
    console.error('Could not load the institution fee policy:', schoolFeeError.message);
    throw new HttpError(500, 'Could not load this institution’s payment fee policy. Try again.');
  }
  const globalFee = feeResult.data.value;
  const fee = schoolFeePolicy?.active_mode
    ? {
      ...globalFee,
      mode: schoolFeePolicy.active_mode,
      free_successful_sales: schoolFeePolicy.active_free_successful_sales,
      percent_bps: schoolFeePolicy.active_percent_bps,
    }
    : globalFee;
  const ledgerReadStartedAt = performance.now();
  const [existingResult, payoutResult] = await Promise.all([
    db.from('payments')
      .select('*')
      .eq('item_id', item.id)
      .eq('payer_id', me.id)
      .in('status', ['success', 'initiated', 'pending'])
      .order('created_at', { ascending: false }),
    db.from('creator_payment_accounts')
      .select('subaccount_id,mode,is_verified,is_active')
      .eq('creator_id', item.payee_id)
      .eq('gateway', provider)
      .maybeSingle(),
  ]);
  if (existingResult.error) {
    console.error('Could not check existing payments:', existingResult.error.message);
    throw new HttpError(500, 'Could not check your existing payments. Try again.');
  }
  if (payoutResult.error) {
    console.error('Could not load collector payment account:', payoutResult.error.message);
    throw new HttpError(500, "Could not load the collector's payment account. Try again.");
  }
  const existing = existingResult.data;
  const payout = payoutResult.data;
  const ledgerReadMs = Math.round(performance.now() - ledgerReadStartedAt);

  if (existing?.some((p) => p.status === 'success')) {
    throw new HttpError(409, 'You have already paid for this item.');
  }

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

  if (!isPreview) {
    // Keep the same checkout reusable; switching providers cancels its open attempt atomically.
    for (const open of existing ?? []) {
      if (open.provider !== provider) {
        const { data: cancellationStatus, error: cancellationError } = await db.rpc('cancel_payment', {
          p_payment_id: open.id,
          p_payer_id: me.id,
        });
        if (cancellationError) {
          console.error('Could not cancel the previous payment attempt:', cancellationError.message);
          throw new HttpError(500, 'Could not cancel the earlier payment attempt. Try again before choosing another method.');
        }
        if (cancellationStatus === 'success') {
          throw new HttpError(409, 'Your earlier payment was confirmed. You have already paid for this item.');
        }
        if (!['cancelled', 'failed'].includes(cancellationStatus)) {
          throw new HttpError(409, 'The earlier payment could not be cancelled. Check its status before trying another method.');
        }
        continue;
      }

      const settledStatus = await settle(open);
      if (settledStatus === 'success') {
        throw new HttpError(409, 'You have already paid for this item.');
      }
      if (settledStatus !== 'failed') {
        if (open.checkout_url) return json({ url: open.checkout_url, reused: true });
        throw new HttpError(409, 'Your earlier payment is still being confirmed. Wait a moment and check its status before trying again.');
      }
    }
  }

  const id = crypto.randomUUID();
  const ref = 'swt_' + id.replaceAll('-', '');
  let feeKobo = 0;
  if (fee.enabled && fee.mode === 'flat') {
    const { data, error } = await db.rpc('reserve_payment_fee', {
      p_payment_id: id,
      p_payee_id: item.payee_id,
      p_school_id: item.school_id,
    });
    if (error) {
      console.error('Could not reserve payment fee:', error.message);
      throw new HttpError(500, 'Could not reserve the payment fee. Try again.');
    }
    feeKobo = Number(data ?? 0);
  } else if (fee.enabled) {
    feeKobo = Math.round((item.amount_kobo * (fee.percent_bps ?? 10)) / 10000);
  }
  const platformFeeBearer = item.platform_fee_bearer || fee.bearer || 'payee';
  const providerFeeBearer = item.provider_fee_bearer || 'payee';
  const gatewayFeeEstimateKobo = provider !== 'flutterwave'
    && providerFeeBearer === 'payer' && fee.provider_fee_estimates_enabled === true
    ? estimateProviderFeeKobo(
      item.amount_kobo + (platformFeeBearer === 'payer' ? feeKobo : 0),
      fee.provider_fee_estimate,
    )
    : 0;
  const configuredGatewayFeeKobo = gatewayFeeEstimateKobo ?? 0;
  const flutterwaveFeeBreakdown = provider === 'flutterwave' && feeKobo > 0
    ? calculateFlutterwaveFeeBreakdown(item.amount_kobo, feeKobo, platformFeeBearer)
    : null;
  const splitCommissionKobo = provider === 'flutterwave'
    ? flutterwaveFeeBreakdown?.splitCommissionKobo ?? feeKobo
    : feeKobo;
  const paystackTransactionCharge = splitCommissionKobo;
  if (provider === 'paystack' && getPaystackTransactionChargeKobo(paystackTransactionCharge) === null) {
    if (fee.enabled && fee.mode === 'flat') {
      const { error: releaseError } = await db.rpc('release_payment_fee', { p_payment_id: id });
      if (releaseError) {
        console.error('Could not release payment fee reservation:', releaseError.message);
      }
    }
    throw new HttpError(409, 'Paystack checkout requires a positive Swint fee. Contact the collector or try again later.');
  }
  const total = flutterwaveFeeBreakdown?.totalChargedKobo
    ?? item.amount_kobo
      + (platformFeeBearer === 'payer' ? feeKobo : 0)
      + configuredGatewayFeeKobo;
  const flutterwaveCustomerBearsFee = provider === 'flutterwave'
    && env('FLUTTERWAVE_CUSTOMER_BEARS_FEE').trim().toLowerCase() === 'true';
  const flutterwaveCustomerFeeKobo = provider === 'flutterwave'
    ? calculateFlutterwaveCustomerFeeKobo(total, flutterwaveCustomerBearsFee)
    : 0;
  const finalTotalKobo = total + flutterwaveCustomerFeeKobo;
  if (!Number.isSafeInteger(finalTotalKobo)) {
    throw new HttpError(400, 'The payment total is too large to process.');
  }

  if (isPreview) {
    if (fee.enabled && fee.mode === 'flat') {
      const { error: releaseError } = await db.rpc('release_payment_fee', { p_payment_id: id });
      if (releaseError) {
        console.error('Could not release payment fee quote reservation:', releaseError.message);
        throw new HttpError(500, 'Could not finish the payment estimate. Try again.');
      }
    }
    return json({
      quote: {
        itemPriceKobo: item.amount_kobo,
        swintFeeDisplayedKobo: feeKobo,
        payerSwintFeeKobo: platformFeeBearer === 'payer' ? feeKobo : 0,
        payerVatGrossUpKobo: platformFeeBearer === 'payer'
          ? flutterwaveFeeBreakdown?.vatGrossUpKobo ?? 0
          : 0,
        gatewayFeeKobo: provider === 'flutterwave'
          ? flutterwaveCustomerFeeKobo
          : configuredGatewayFeeKobo,
        initializedTotalKobo: total,
        finalTotalKobo,
        whoPaysSwintFee: platformFeeBearer,
      },
    });
  }

  const insertStartedAt = performance.now();
  const { error } = await db.from('payments').insert({
    id,
    item_id: item.id,
    payer_id: me.id,
    payee_id: item.payee_id,
    school_id: item.school_id,
    course_id: item.course_id,
    amount_kobo: item.amount_kobo,
    fee_kobo: feeKobo,
    swint_fee_displayed_kobo: feeKobo,
    vat_gross_up_kobo: flutterwaveFeeBreakdown?.vatGrossUpKobo ?? 0,
    split_commission_kobo: splitCommissionKobo,
    who_pays_swint_fee: platformFeeBearer,
    estimated_gateway_fee_kobo: provider === 'flutterwave'
      ? flutterwaveCustomerFeeKobo
      : gatewayFeeEstimateKobo,
    total_kobo: total,
    provider,
    provider_ref: ref,
    status: 'initiated',
    payer_name: me.full_name,
    payer_identifier: String(me.matric_number ?? '').trim() || null,
    settlement: provider === 'opay' ? 'held' : 'split',
  });
  if (error) {
    const { error: releaseError } = await db.rpc('release_payment_fee', { p_payment_id: id });
    if (releaseError) {
      console.error('Could not release payment fee reservation:', releaseError.message);
    }
    if (error.code === '23505') {
      throw new HttpError(409, 'A payment for this item is already in progress. Wait a moment and try again.');
    }
    throw error;
  }
  const paymentInsertMs = Math.round(performance.now() - insertStartedAt);

  const returnUrl = `${appUrl}/pay/return?ref=${ref}`;
  let url: string;
  const providerStartedAt = performance.now();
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
          transaction_charge: paystackTransactionCharge,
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
          transaction_charge: Number((splitCommissionKobo / 100).toFixed(2)),
        }],
        payment_options: 'card, banktransfer, ussd, opay',
        meta: { payment_id: id, item_id: item.id },
      });
    } else {
      url = await getGateway('opay').initialize({
          country: 'NG',
          reference: ref,
          amount: { total, currency: 'NGN' },
          returnUrl,
          cancelUrl: `${appUrl}/student?pay_item=${encodeURIComponent(item.id)}&ref=${encodeURIComponent(ref)}&cancelled=1`,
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
    const { error: releaseError } = await db.rpc('release_payment_fee', { p_payment_id: id });
    if (releaseError) {
      console.error('Could not release payment fee reservation:', releaseError.message);
    }
    throw e;
  }

  const providerInitMs = Math.round(performance.now() - providerStartedAt);
  const persistStartedAt = performance.now();
  const { error: checkoutError } = await db.from('payments').update({ checkout_url: url, status: 'pending' }).eq('id', id);
  if (checkoutError) {
    console.error(`Could not save ${provider} checkout URL:`, checkoutError.message);
    throw new HttpError(502, `${provider === 'opay' ? 'OPay' : provider === 'flutterwave' ? 'Flutterwave' : 'Paystack'} created a checkout, but Swint could not save it. Contact support before trying again.`);
  }
  console.info('Payment checkout latency:', {
    provider,
    preflightMs: Math.round(ledgerReadStartedAt - preflightStartedAt),
    ledgerReadMs,
    paymentInsertMs,
    providerInitMs,
    checkoutPersistMs: Math.round(performance.now() - persistStartedAt),
    totalMs: Math.round(performance.now() - requestStartedAt),
  });
  return json({ url });
}));