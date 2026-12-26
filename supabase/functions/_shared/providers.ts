import { db, HttpError } from './util.ts';
import { getGateway } from './gateways/registry.ts';
import { flutterwaveAmountMatchesKobo } from '../../../shared/flutterwave-fees.ts';

async function markFailed(p: any) {
  const { error } = await db.from('payments').update({ status: 'failed' }).eq('id', p.id).in('status', ['initiated', 'pending']);
  if (error) throw error;
  const { error: releaseError } = await db.rpc('release_payment_fee', { p_payment_id: p.id });
  if (releaseError) {
    console.error('Could not release payment fee reservation:', releaseError.message);
    throw new HttpError(502, 'The payment failed, but Swint could not release its fee reservation. Contact support with your payment reference.');
  }
}

export const paystackInit = getGateway('paystack').initialize;
export const paystackVerify = getGateway('paystack').verifyTransaction;
export const flutterwaveInit = getGateway('flutterwave').initialize;
export const flutterwaveVerify = getGateway('flutterwave').verifyTransaction;
export const opayInit = getGateway('opay').initialize;
export const opayStatus = getGateway('opay').verifyTransaction;

// The only place a payment becomes "success". Never trusts the browser or the webhook body:
// it asks the gateway directly and checks the amount before calling the database function.
export async function settle(p: any, flutterwaveTransactionId?: string): Promise<string> {
  if (p.status === 'success') return 'success';
  if (p.provider === 'paystack') {
    const d = await getGateway('paystack').verifyTransaction(p.provider_ref);
    if (!d) return p.status;
    if (d.status === 'success') {
      if (d.currency !== 'NGN' || Number(d.amount) !== Number(p.total_kobo)) {
        await db.from('payments').update({ flag: 'amount_mismatch' }).eq('id', p.id);
        return p.status;
      }
      const verifiedPayerName = [d.customer?.first_name, d.customer?.last_name]
        .filter((name) => typeof name === 'string')
        .map((name) => name.trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 200);
      const { data, error } = await db.rpc('finalize_payment', {
        p_ref: p.provider_ref,
        p_gateway_fee: d.fees ?? null,
        p_paid_at: d.paid_at ?? null,
        p_payer_name: verifiedPayerName || p.payer_name || null,
      });
      if (error) {
        console.error('Could not finalize verified Paystack payment:', error.message);
        throw new HttpError(502, 'Paystack confirmed your payment, but Swint could not record it yet. Contact support with your payment reference.');
      }
      return data?.status ?? p.status;
    }
    if (d.status === 'failed') await markFailed(p);
  } else if (p.provider === 'flutterwave') {
    const transactionId = String(flutterwaveTransactionId || p.provider_tx_id || '').trim();
    if (!transactionId) return p.status;
    const d = await getGateway('flutterwave').verifyTransaction(transactionId);
    if (String(d.tx_ref || '') !== p.provider_ref) {
      console.error('Flutterwave transaction reference mismatch:', { paymentId: p.id });
      return p.status;
    }
    if (!p.provider_tx_id) {
      const { error } = await db.from('payments').update({ provider_tx_id: transactionId }).eq('id', p.id);
      if (error) {
        console.error('Could not save verified Flutterwave transaction ID:', error.message);
        throw new HttpError(502, 'Flutterwave verified the payment, but Swint could not record the transaction. Contact support with your payment reference.');
      }
    }
    const status = String(d.status || '').toLowerCase();
    if (status === 'successful') {
      if (String(d.currency || '').toUpperCase() !== 'NGN'
        || !flutterwaveAmountMatchesKobo(d.amount, Number(p.total_kobo))) {
        await db.from('payments').update({ flag: 'amount_mismatch' }).eq('id', p.id);
        return p.status;
      }
      const { data, error } = await db.rpc('finalize_payment', {
        p_ref: p.provider_ref,
        p_gateway_fee: null,
        p_paid_at: d.created_at ?? null,
        p_payer_name: (typeof d.customer?.name === 'string' ? d.customer.name.trim().slice(0, 200) : '') || p.payer_name || null,
      });
      if (error) {
        console.error('Could not finalize verified Flutterwave payment:', error.message);
        throw new HttpError(502, 'Flutterwave confirmed your payment, but Swint could not record it yet. Contact support with your payment reference.');
      }
      return data?.status ?? p.status;
    }
    if (['failed', 'cancelled'].includes(status)) {
      await markFailed(p);
    }
  } else {
    const d = await getGateway('opay').verifyTransaction(p.provider_ref);
    if (!d) return p.status;
    if (d.status === 'SUCCESS') {
      if (d.amount?.currency !== 'NGN' || Number(d.amount?.total) !== Number(p.total_kobo)) {
        await db.from('payments').update({ flag: 'amount_mismatch' }).eq('id', p.id);
        return p.status;
      }
      const { data, error } = await db.rpc('finalize_payment', { p_ref: p.provider_ref, p_gateway_fee: null, p_paid_at: null });
      if (error) {
        console.error('Could not finalize verified OPay payment:', error.message);
        throw new HttpError(502, 'OPay confirmed your payment, but Swint could not record it yet. Contact support with your payment reference.');
      }
      return data?.status ?? p.status;
    }
    if (d.status === 'FAIL' || d.status === 'CLOSE') await markFailed(p);
  }
  const { data } = await db.from('payments').select('status').eq('id', p.id).single();
  return data?.status ?? p.status;
}
