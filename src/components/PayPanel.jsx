import { useEffect, useState } from 'react';
import { sb } from '../supabase';
import { fn } from '../api';
import { naira } from './DashShell.jsx';
import PaymentProviderLogo from './PaymentProviderLogo.jsx';

const NAMES = { paystack: 'Paystack', opay: 'OPay' };
export default function PayPanel({ item, onClose }) {
  const [fee, setFee] = useState(null);
  const [successfulSales, setSuccessfulSales] = useState(0);
  const [paymentMethods, setPaymentMethods] = useState(null);
  const [provider, setProvider] = useState(item.providers[0]);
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
    let active = true;
    if (!online) {
      setFee(null);
      setPaymentMethods(null);
      setErr('');
      return () => { active = false; };
    }
    Promise.all([
      sb.from('platform_settings').select('value').eq('key', 'fee').maybeSingle(),
      sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle(),
      sb.from('payments').select('id', { count: 'exact', head: true }).eq('payee_id', item.payee_id).eq('status', 'success'),
    ]).then(([feeResult, methodsResult, salesResult]) => {
      if (!active) return;
      if (feeResult.error || !feeResult.data || methodsResult.error || !methodsResult.data) {
        setErr(`Could not load payment settings${feeResult.error ? `: ${feeResult.error.message}` : methodsResult.error ? `: ${methodsResult.error.message}` : '.'}`);
        return;
      }
      setErr('');
      setFee(feeResult.data.value);
      setSuccessfulSales(salesResult.error ? 0 : Number(salesResult.count || 0));
      setPaymentMethods(methodsResult.data.value);
      const available = item.providers.filter((method) => method === 'paystack' || methodsResult.data.value.opay_enabled === true);
      setProvider((current) => available.includes(current) ? current : available[0] || '');
    }).catch((loadError) => {
      if (active) setErr(`Could not load payment settings: ${loadError.message}`);
    });
    return () => { active = false; };
  }, [item.payee_id, item.providers, online]);
  // Display only. The server works out the real amount again before charging.
  const feeKobo = !fee?.enabled
    ? 0
    : fee.mode === 'flat'
      ? (successfulSales >= (fee.free_successful_sales || 100) ? Math.max(0, Number(fee.flat_fee_kobo || 5000)) : 0)
      : Math.round((item.amount_kobo * (fee.percent_bps || 10)) / 10000);
  const total = item.amount_kobo + (fee?.bearer === 'payee' ? 0 : feeKobo);
  const availableProviders = item.providers.filter((method) => method === 'paystack' || paymentMethods?.opay_enabled === true);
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
        {fee?.bearer !== 'payee' && feeKobo > 0 && <div><dt>Swint' fee</dt><dd className="currency">{naira(feeKobo)}</dd></div>}
        <div className="tot"><dt>You pay</dt><dd className="currency">{fee ? naira(total) : '...'}</dd></div>
      </dl>
      <div className="choice payment-provider-options" role="radiogroup" aria-label="Pay with">
        {availableProviders.map((p) => (
          <button type="button" key={p} role="radio" aria-label={NAMES[p]} aria-checked={provider === p} className="payment-provider-select" onClick={() => setProvider(p)}>
            <PaymentProviderLogo provider={p} />
          </button>))}
      </div>
      {!availableProviders.length && paymentMethods && <p className="error" role="alert">None of this item's payment methods are currently enabled.</p>}
      {err && <p className="error" role="alert">{err}</p>}
      <div className="cta"><button className="btn btn-gold" onClick={go} disabled={busy || !online || !fee || !paymentMethods || !provider}>{busy ? 'Opening secure checkout...' : 'Continue to payment'}</button>
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button></div>
      <p className="meta">You will see "Paid" only after the bank confirms the money.</p>
    </div>
  );
}
