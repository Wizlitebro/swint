import { useEffect, useState } from 'react';
import { sb } from '../supabase';
import { fn } from '../api';
import { naira } from './DashShell.jsx';
import PaymentProviderLogo from './PaymentProviderLogo.jsx';

const NAMES = { paystack: 'Paystack', opay: 'OPay', flutterwave: 'Flutterwave' };
export default function PayPanel({ item, onClose }) {
  const [paymentMethods, setPaymentMethods] = useState(null);
  const [creatorGateways, setCreatorGateways] = useState([]);
  const [provider, setProvider] = useState(item.selected_gateway || item.providers[0]);
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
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
    setPaymentMethods(null);
    setCreatorGateways([]);
    if (!online) {
      setErr('');
      return () => { active = false; };
    }
    Promise.all([
      sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle(),
      sb.rpc('get_creator_payment_options', { p_creator_id: item.payee_id }),
    ]).then(([methodsResult, accountsResult]) => {
      if (!active) return;
      if (methodsResult.error || !methodsResult.data || accountsResult.error) {
        setErr(`Could not load payment settings${methodsResult.error ? `: ${methodsResult.error.message}` : accountsResult.error ? `: ${accountsResult.error.message}` : '.'}`);
        return;
      }
      setErr('');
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
  useEffect(() => {
    let active = true;
    setQuote(null);
    setQuoteError('');
    if (!online || !paymentMethods || !provider || !creatorGateways.includes(provider)) {
      setQuoteLoading(false);
      return () => { active = false; };
    }

    setQuoteLoading(true);
    fn('pay-init', { item_id: item.id, provider, preview: true })
      .then(({ quote: paymentQuote }) => {
        if (!paymentQuote || !Number.isSafeInteger(paymentQuote.finalTotalKobo)) {
          throw new Error('The server returned an invalid payment estimate.');
        }
        if (active) setQuote(paymentQuote);
      })
      .catch((quoteLoadError) => {
        if (active) setQuoteError(`Could not calculate the payment total: ${quoteLoadError.message}`);
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });

    return () => { active = false; };
  }, [creatorGateways, item.id, online, paymentMethods, provider]);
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
      {quoteLoading && <p role="status">Calculating your payment total…</p>}
      {quoteError && <p className="error" role="alert">{quoteError}</p>}
      {quote && <dl className="sum">
        <div><dt>Item price</dt><dd className="currency">{naira(quote.itemPriceKobo)}</dd></div>
        {quote.payerSwintFeeKobo > 0 && <div><dt>Swint' fee</dt><dd className="currency">{naira(quote.payerSwintFeeKobo)}</dd></div>}
        {quote.payerVatGrossUpKobo > 0 && <div><dt>VAT gross-up</dt><dd className="currency">{naira(quote.payerVatGrossUpKobo)}</dd></div>}
        {quote.gatewayFeeKobo > 0 && <div><dt>{provider === 'flutterwave' ? 'Flutterwave gateway fee' : `Estimated ${NAMES[provider] || 'provider'} fee`}</dt><dd className="currency">{naira(quote.gatewayFeeKobo)}</dd></div>}
        <div className="tot"><dt>Total student debit</dt><dd className="currency">{naira(quote.finalTotalKobo)}</dd></div>
      </dl>}
      {quote?.whoPaysSwintFee === 'payee' && quote.swintFeeDisplayedKobo > 0 && (
        <p className="note">The collector pays the Swint' fee of {naira(quote.swintFeeDisplayedKobo)}; it is not added to your total.</p>
      )}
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
      <div className="cta"><button className="btn btn-gold" onClick={go} disabled={busy || !online || !paymentMethods || !provider || quoteLoading || !quote}>{busy ? 'Opening secure checkout...' : 'Continue to payment'}</button>
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button></div>
      <p className="meta">If you start a different payment method, an earlier open attempt will be marked Cancelled in Swint. A provider checkout you already completed may still confirm.</p>
      <p className="meta">You will see "Paid" only after the bank confirms the money.</p>
    </div>
  );
}
