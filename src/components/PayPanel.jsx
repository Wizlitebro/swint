import { useEffect, useState } from 'react';
import { sb } from '../supabase';
import { fn } from '../api';
import { naira } from './DashShell.jsx';
import PaymentProviderLogo from './PaymentProviderLogo.jsx';
import { estimateProviderFeeKobo } from '../../shared/payment-fees.ts';

const NAMES = { paystack: 'Paystack', opay: 'OPay', flutterwave: 'Flutterwave' };
export default function PayPanel({ item, onClose }) {
  const [fee, setFee] = useState(null);
  const [successfulSales, setSuccessfulSales] = useState(0);
  const [paymentMethods, setPaymentMethods] = useState(null);
  const [creatorGateways, setCreatorGateways] = useState([]);
  const [provider, setProvider] = useState(item.selected_gateway || item.providers[0]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);
  useEffect(() => {
    const resetAfterReturn = () => setBusy(false);
    window.addEventListener('pageshow', resetAfterReturn);
    return () => window.removeEventListener('pageshow', resetAfterReturn);
  }, []);
  useEffect(() => {
    let active = true;
    setFee(null);
    setPaymentMethods(null);
    setCreatorGateways([]);
    if (!online) {
      setErr('');
      return () => { active = false; };
    }
    Promise.all([
      sb.from('platform_settings').select('value').eq('key', 'fee').maybeSingle(),
      sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle(),
      sb.from('payments').select('id', { count: 'exact', head: true }).eq('payee_id', item.payee_id).eq('status', 'success'),
      sb.rpc('get_creator_payment_options', { p_creator_id: item.payee_id }),
    ]).then(([feeResult, methodsResult, salesResult, accountsResult]) => {
      if (!active) return;
      if (feeResult.error || !feeResult.data || methodsResult.error || !methodsResult.data || accountsResult.error) {
        setErr(`Could not load payment settings${feeResult.error ? `: ${feeResult.error.message}` : methodsResult.error ? `: ${methodsResult.error.message}` : accountsResult.error ? `: ${accountsResult.error.message}` : '.'}`);
        return;
      }
      setErr('');
      setFee(feeResult.data.value);
      setSuccessfulSales(salesResult.error ? 0 : Number(salesResult.count || 0));
      setPaymentMethods(methodsResult.data.value);
      setCreatorGateways((accountsResult.data || []).map((account) => account.gateway));
      const configured = (Array.isArray(item.providers) ? item.providers : []).filter((gateway) => (
        accountsResult.data?.some((account) => account.gateway === gateway)
        && (
          (gateway === 'paystack' && methodsResult.data.value.paystack_enabled !== false)
          || (gateway === 'opay' && methodsResult.data.value.opay_enabled === true)
          || (gateway === 'flutterwave' && methodsResult.data.value.flutterwave_enabled === true)
        )
      ));
      setProvider((current) => configured.includes(current) ? current : configured.includes(item.selected_gateway) ? item.selected_gateway : configured[0] || '');
    }).catch((loadError) => {
      if (active) setErr(`Could not load payment settings: ${loadError.message}`);
    });
    return () => { active = false; };
  }, [item.payee_id, item.providers, item.selected_gateway, online]);
  // Display only. The server works out the real amount again before charging.
  const feeKobo = !fee?.enabled
    ? 0
    : fee.mode === 'flat'
      ? (successfulSales >= (fee.free_successful_sales || 100) ? Math.max(0, Number(fee.flat_fee_kobo || 5000)) : 0)
      : Math.round((item.amount_kobo * (fee.percent_bps || 10)) / 10000);
  const platformFeeBearer = item.platform_fee_bearer || fee?.bearer || 'payee';
  const providerFeeBearer = item.provider_fee_bearer || 'payee';
  const payerPlatformFeeKobo = platformFeeBearer === 'payer' ? feeKobo : 0;
  const providerFeeEstimate = providerFeeBearer === 'payer' && fee?.provider_fee_estimates_enabled === true
    ? estimateProviderFeeKobo(
      item.amount_kobo + payerPlatformFeeKobo,
      fee?.provider_fee_estimate,
    )
    : null;
  const providerFeeEstimateKobo = providerFeeEstimate ?? 0;
  const providerFeePayer = providerFeeBearer === 'payer' && providerFeeEstimate !== null;
  const total = item.amount_kobo + payerPlatformFeeKobo + (providerFeeEstimateKobo || 0);
  const availableProviders = (Array.isArray(item.providers) ? item.providers : []).filter((method) => (
    creatorGateways.includes(method)
    && ((method === 'paystack' && paymentMethods?.paystack_enabled !== false)
    || (method === 'opay' && paymentMethods?.opay_enabled === true)
    || (method === 'flutterwave' && paymentMethods?.flutterwave_enabled === true))
  ));
  const audience = [
    item.programme?.department?.name,
    item.programme?.name,
    item.cohort?.name,
  ].filter(Boolean).join(' / ');
  const go = async () => {
    if (!navigator.onLine) {
      setErr('You need an internet connection to open secure checkout and confirm a payment.');
      return;
    }
    if (!provider) {
      setErr('No payment methods are currently available for this item.');
      return;
    }
    setErr(''); setBusy(true);
    try { const { url } = await fn('pay-init', { item_id: item.id, provider }); window.location.href = url; }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <div className="panel paypanel" role="dialog" aria-label={`Pay for ${item.title}`}>
      <h3>{item.title}</h3>
      {item.course && <p className="meta">{item.course.code}: {item.course.title}{item.course.lecturer_name ? ` · Published by ${item.course.lecturer_name}` : ''}</p>}
      {audience && <p className="meta">For {audience} · Pay to {item.payee_name || 'the collector'}</p>}
      {!online && <p className="note" role="status">Payments need an internet connection. Your saved receipts and transaction references remain available offline.</p>}
      <dl className="sum">
        <div><dt>Price</dt><dd className="currency">{naira(item.amount_kobo)}</dd></div>
        {payerPlatformFeeKobo > 0 && <div><dt>Swint' fee</dt><dd className="currency">{naira(payerPlatformFeeKobo)}</dd></div>}
        {providerFeePayer && <div><dt>Estimated {NAMES[provider] || 'provider'} fee</dt><dd className="currency">{naira(providerFeeEstimateKobo)}</dd></div>}
        <div className="tot"><dt>You pay</dt><dd className="currency">{fee ? naira(total) : '...'}</dd></div>
      </dl>
      {providerFeePayer && <p className="note">The provider fee is an estimate. The collector absorbs any difference from the gateway's actual fee.</p>}
      <section className="payment-options-card" aria-labelledby="checkout-payment-options-title">
        <h4 id="checkout-payment-options-title">Payment Options</h4>
        <p>Select an online payment option to get paid</p>
        <div className="payment-option-list" role="radiogroup" aria-label="Payment Options">
        {availableProviders.map((p) => (
          <label className="payment-option-row" key={p}>
            <span className="payment-option-brand"><PaymentProviderLogo provider={p} /><span>{NAMES[p]}</span></span>
            <input type="radio" name={`payment-provider-${item.id}`} value={p} checked={provider === p} onChange={() => setProvider(p)} />
          </label>))}
        </div>
      </section>
      {!availableProviders.length && paymentMethods && <p className="error" role="alert">No configured gateway is available for this item. Ask the collector to connect a payment option.</p>}
      {err && <p className="error" role="alert">{err}</p>}
      <div className="cta"><button className="btn btn-gold" onClick={go} disabled={busy || !online || !fee || !paymentMethods || !provider}>{busy ? 'Opening secure checkout...' : 'Continue to payment'}</button>
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button></div>
      <p className="meta">You will see "Paid" only after the bank confirms the money.</p>
    </div>
  );
}
