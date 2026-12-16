import { db, handler, HttpError, json, requireUser } from '../_shared/util.ts';
import { psHeaders } from '../_shared/providers.ts';

const PS = 'https://api.paystack.co';
async function resolve(bank_code: string, account_number: string) {
  let r: Response;
  try {
    r = await fetch(`${PS}/bank/resolve?account_number=${encodeURIComponent(account_number)}&bank_code=${encodeURIComponent(bank_code)}`, { headers: psHeaders() });
  } catch {
    console.error('Paystack account resolution request failed:', {
      bankCode: bank_code,
      failure: 'network',
    });
    throw new HttpError(502, 'Paystack could not be reached to verify this account. Try again.');
  }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.status || typeof j.data?.account_name !== 'string' || !j.data.account_name.trim()) {
    console.error('Paystack account resolution failed:', {
      httpStatus: r.status,
      providerStatus: r.ok && j?.status === true ? 'success' : 'rejected',
      bankCode: bank_code,
      accountNameReturned: typeof j?.data?.account_name === 'string' && Boolean(j.data.account_name.trim()),
    });
    if (r.status === 401 || r.status === 403) {
      throw new HttpError(503, 'Paystack account verification is not authorized. Contact support.');
    }
    if (r.status === 429 || r.status >= 500) {
      throw new HttpError(503, 'Paystack account verification is temporarily unavailable. Try again.');
    }
    throw new HttpError(400, 'Paystack could not verify this account. Check the selected bank and 10-digit account number, or contact support if they are correct.');
  }
  return j.data.account_name.trim();
}

Deno.serve(handler(async (req) => {
  const me = await requireUser(req);
  if (me.role === 'super_admin' || !me.approved) throw new HttpError(403, 'Your account cannot receive payments.');
  const body = await req.json();
  if (!['banks', 'resolve', 'save'].includes(body.action)) throw new HttpError(400, 'Unknown request.');
  if (!Deno.env.get('PAYSTACK_SECRET_KEY')) {
    throw new HttpError(503, 'Paystack is not configured. Add PAYSTACK_SECRET_KEY to the Supabase Edge Function secrets.');
  }

  if (body.action === 'banks') {
    const banks: { name: string; code: string }[] = []; let next = '';
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${PS}/bank?country=nigeria&currency=NGN&perPage=100${next ? `&next=${encodeURIComponent(next)}` : ''}`, { headers: psHeaders() });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.status || !Array.isArray(j.data)) {
        console.error('Paystack bank list request failed:', { status: r.status, message: j?.message });
        throw new HttpError(502, 'Paystack could not load the Nigerian bank list. Check the secret key and try again.');
      }
      for (const b of j.data) {
        if (typeof b.name === 'string' && typeof b.code === 'string' && b.active === true && b.supports_transfer === true && b.is_deleted !== true) {
          banks.push({ name: b.name, code: b.code });
        }
      }
      next = j.meta?.next ?? ''; if (!next) break;
    }
    if (!banks.length) throw new HttpError(502, 'Paystack returned an empty Nigerian bank list. Try again later.');
    return json({ banks });
  }
  if (!/^\d{10}$/.test(body.account_number ?? '') || !body.bank_code) throw new HttpError(400, 'Enter a 10-digit account number and choose a bank.');
  const account_name = await resolve(body.bank_code, body.account_number);
  if (body.action === 'resolve') return json({ account_name });

  if (body.action === 'save') {
    const { data: cur, error: loadError } = await db.from('payout_accounts').select('paystack_subaccount_code').eq('profile_id', me.id).maybeSingle();
    if (loadError) throw loadError;
    const payload = { business_name: me.full_name, settlement_bank: body.bank_code, account_number: body.account_number, percentage_charge: 0 };
    const r = await fetch(cur ? `${PS}/subaccount/${cur.paystack_subaccount_code}` : `${PS}/subaccount`, { method: cur ? 'PUT' : 'POST', headers: psHeaders(), body: JSON.stringify(payload) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.status || !j.data?.subaccount_code) { console.error('Paystack subaccount request failed:', { status: r.status, message: j?.message }); throw new HttpError(502, 'Paystack could not save this account. Try again.'); }
    // Only the last 4 digits are kept here; the full number stays with Paystack.
    const { error: saveError } = await db.from('payout_accounts').upsert({
      profile_id: me.id, bank_name: body.bank_name ?? '', bank_code: body.bank_code, account_last4: body.account_number.slice(-4),
      account_name, paystack_subaccount_code: j.data.subaccount_code, updated_at: new Date().toISOString(),
    });
    if (saveError) {
      console.error('Could not save verified Paystack payout account:', saveError);
      throw new HttpError(500, 'Paystack verified the account, but Swint could not save it. Contact support before trying again.');
    }
    return json({ ok: true, account_name });
  }
  throw new HttpError(400, 'Unknown request.');
}));
