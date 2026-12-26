import { db, encryptSensitiveValue, env, handler, hmacHex, HttpError, json, requireUser } from '../_shared/util.ts';
import * as Paystack from '../_shared/gateways/paystack.ts';
import * as Flutterwave from '../_shared/gateways/flutterwave.ts';
import * as OPay from '../_shared/gateways/opay.ts';

function assertCanReceivePayments(profile: any) {
  if (profile.role === 'super_admin' || !profile.approved) {
    throw new HttpError(403, 'Your account cannot receive payments.');
  }
}

async function saveCreatorAccount(input: {
  creatorId: string;
  gateway: 'paystack' | 'flutterwave' | 'opay';
  subaccountId: string | null;
  mode: 'subaccount' | 'platform_ledger_only';
  bankCode?: string | null;
  bankName?: string | null;
  accountNumber?: string | null;
  accountName?: string | null;
}) {
  const { error } = await db.from('creator_payment_accounts').upsert({
    creator_id: input.creatorId,
    gateway: input.gateway,
    subaccount_id: input.subaccountId,
    mode: input.mode,
    bank_code: input.bankCode ?? null,
    bank_name: input.bankName ?? null,
    account_number: input.accountNumber ? await encryptSensitiveValue(input.accountNumber) : null,
    account_last4: input.accountNumber?.slice(-4) ?? null,
    account_name: input.accountName ?? null,
    is_verified: true,
    is_active: true,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'creator_id,gateway' });
  if (error) {
    console.error(`Could not save ${input.gateway} creator payment account:`, error.message);
    throw new HttpError(500, `${input.gateway} verified the account, but Swint could not save it. Contact support before retrying.`);
  }
}

Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  assertCanReceivePayments(me);
  const body = await req.json();
  const actions = [
    'banks', 'resolve', 'save',
    'flutterwave-banks', 'flutterwave-resolve', 'flutterwave-save',
    'opay-save',
  ];
  if (!actions.includes(body.action)) throw new HttpError(400, 'Unknown payout setup action.');

  if (body.action === 'opay-save') {
    const account = await OPay.createSubaccount();
    await saveCreatorAccount({
      creatorId: me.id,
      gateway: 'opay',
      subaccountId: account.subaccountId,
      mode: account.mode,
    });
    return json({ gateway: 'opay', mode: account.mode, message: 'OPay is saved as a platform-ledger payment option.' });
  }

  if (body.action === 'flutterwave-banks') return json({ banks: await Flutterwave.listBanks() });

  if (body.action === 'flutterwave-resolve' || body.action === 'flutterwave-save') {
    const bankCode = String(body.bank_code ?? '').trim();
    const accountNumber = String(body.account_number ?? '').trim();
    if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
      throw new HttpError(400, 'Enter a 10-digit account number and choose a Flutterwave-supported bank.');
    }
    const accountName = await Flutterwave.verifyAccount(bankCode, accountNumber);
    if (body.action === 'flutterwave-resolve') return json({ account_name: accountName });

    const { subaccountId, reused } = await Flutterwave.createOrReuseSubaccount({
      account_bank: bankCode,
      account_number: accountNumber,
      business_name: me.full_name,
      business_email: me.email,
      country: 'NG',
      split_type: 'percentage',
      split_value: 1,
    }, accountName);
    await saveCreatorAccount({
      creatorId: me.id,
      gateway: 'flutterwave',
      subaccountId,
      mode: 'subaccount',
      bankCode,
      bankName: String(body.bank_name ?? ''),
      accountNumber,
      accountName,
    });
    return json({
      gateway: 'flutterwave',
      subaccount_id: subaccountId,
      message: reused ? 'Your existing Flutterwave subaccount was recovered and connected.' : 'Flutterwave subaccount created and connected.',
    });
  }

  if (!env('PAYSTACK_SECRET_KEY').trim()) {
    throw new HttpError(503, 'Paystack is not configured. Add PAYSTACK_SECRET_KEY to Supabase Edge Function secrets.');
  }

  if (body.action === 'banks') return json({ banks: await Paystack.listBanks() });

  const bankCode = String(body.bank_code ?? '').trim();
  const accountNumber = String(body.account_number ?? '').trim();
  if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
    throw new HttpError(400, 'Enter a 10-digit account number and choose a Paystack-supported bank.');
  }
  const accountName = await Paystack.verifyAccount(bankCode, accountNumber);
  if (body.action === 'resolve') return json({ account_name: accountName });

  const { data: current, error: loadError } = await db.from('creator_payment_accounts')
    .select('subaccount_id')
    .eq('creator_id', me.id).eq('gateway', 'paystack').maybeSingle();
  if (loadError) throw loadError;
  const legacy = current?.subaccount_id
    ? null
    : await db.from('payout_accounts').select('paystack_subaccount_code').eq('profile_id', me.id).maybeSingle();
  if (legacy?.error) throw legacy.error;
  const existingSubaccount = current?.subaccount_id || legacy?.data?.paystack_subaccount_code || undefined;
  const subaccountId = await Paystack.createSubaccount({
    business_name: me.full_name,
    settlement_bank: bankCode,
    account_number: accountNumber,
    percentage_charge: 0.9,
  }, existingSubaccount);

  const accountFingerprint = await hmacHex(env('SB_JWT_SECRET'), `${bankCode}:${accountNumber}`);
  const { error: saveLegacyError } = await db.from('payout_accounts').upsert({
    profile_id: me.id,
    bank_name: String(body.bank_name ?? ''),
    bank_code: bankCode,
    account_last4: accountNumber.slice(-4),
    account_name: accountName,
    paystack_subaccount_code: subaccountId,
    account_fingerprint: accountFingerprint,
    updated_at: new Date().toISOString(),
  });
  if (saveLegacyError) {
    console.error('Could not save Paystack payout account:', saveLegacyError.message);
    throw new HttpError(500, 'Paystack verified the account, but Swint could not save it. Contact support before retrying.');
  }
  await saveCreatorAccount({
    creatorId: me.id,
    gateway: 'paystack',
    subaccountId,
    mode: 'subaccount',
    bankCode,
    bankName: String(body.bank_name ?? ''),
    accountNumber,
    accountName,
  });
  return json({ gateway: 'paystack', account_name: accountName, subaccount_id: subaccountId });
}));
