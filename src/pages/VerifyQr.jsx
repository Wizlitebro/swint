import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Logo from '../components/Logo.jsx';
import { naira } from '../components/DashShell.jsx';
import CaptureProtection from '../components/CaptureProtection.jsx';
import PaymentProviderLogo from '../components/PaymentProviderLogo.jsx';
import { BadgeCheck, Check, CircleAlert, Copy, ShieldCheck } from 'lucide-react';

export default function VerifyQr() {
  const t = useSearchParams()[0].get('t');
  const [r, setR] = useState(null);
  const [transactionCopied, setTransactionCopied] = useState(false);
  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-qr`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_ANON_KEY }, body: JSON.stringify({ token: t }) })
      .then((x) => x.json()).then((data) => {
        if (!active) return;
        setR(data);
      }).catch(() => {
        if (active) setR({ valid: false, reason: "Could not reach Swint'. Check your connection." });
      });
    return () => {
      active = false;
    };
  }, [t]);
  const academicParts = [
    r?.receipt?.item?.programme?.department?.school?.short_name || r?.receipt?.item?.programme?.department?.school?.name,
    r?.receipt?.item?.programme?.department?.academic_unit?.name,
    r?.receipt?.item?.programme?.department?.name,
    r?.receipt?.item?.programme?.name,
    r?.receipt?.item?.cohort?.name,
  ].filter(Boolean);
  const receipt = r?.receipt;
  const institution = receipt?.item?.institution;
  const itemImage = receipt?.item?.image_urls?.[0];
  const copyTransaction = async () => {
    if (!receipt?.tx_code) return;
    try {
      await navigator.clipboard.writeText(receipt.tx_code);
      setTransactionCopied(true);
      window.setTimeout(() => setTransactionCopied(false), 1800);
    } catch (error) {
      console.error('Could not copy transaction reference:', error);
    }
  };
  return (
    <CaptureProtection label={receipt?.payer_name || "Swint' payment verification"} className="receipt-capture-protected">
      <main className="receipt-page receipt-verification-page">
        <div className="wrap receipt-page-inner">
          <header className="page-top"><Logo /><Link to="/" className="btn btn-ghost btn-sm">Back to home</Link></header>
          <header className="receipt-header">
            <div className="receipt-seal">
              <div className={`seal-circle${r && !r.valid ? ' seal-circle--invalid' : ''}`} aria-hidden="true">
                {r?.valid ? <BadgeCheck size={34} aria-hidden="true" /> : r ? <CircleAlert size={32} aria-hidden="true" /> : <ShieldCheck size={32} aria-hidden="true" />}
              </div>
              <div className="receipt-seal-copy">
                <h2>{!r ? 'Checking receipt' : r.valid ? 'Receipt verified' : 'Verification unavailable'}</h2>
                <p className="receipt-status">{!r ? "Confirming this payment with Swint'" : r.valid ? "Payment confirmed · Verified by Swint'" : 'This payment could not be verified'}</p>
              </div>
            </div>
          </header>
          {!r ? (
            <article className="receipt-card receipt-verification-card"><div className="receipt-card-inner"><p className="receipt-verification-loading" role="status">Checking this payment…</p></div></article>
          ) : !r.valid ? (
            <article className="receipt-card receipt-verification-card receipt-verification-card--unavailable">
              <div className="receipt-card-inner receipt-verification-inner">
                <div className="receipt-details-pane">
                  <div className="receipt-brand">
                    <span className="receipt-type">Swint' Payment Verification</span>
                    <span className="receipt-status-badge receipt-status-badge--unavailable">Unavailable</span>
                  </div>
                  <div className="receipt-verification-unavailable-copy">
                    <h3>Payment not verified</h3>
                    <p className="receipt-verification-error" role="alert">{r.reason || "Swint' could not verify this payment. Ask the student to refresh their receipt and try again."}</p>
                  </div>
                  <div className="receipt-divider" />
                  <div className="receipt-rows">
                    <div className="receipt-row"><span className="row-label">Student</span><span className="row-value">Not verified</span></div>
                    <div className="receipt-row"><span className="row-label">Item / course</span><span className="row-value">Not verified</span></div>
                    <div className="receipt-row"><span className="row-label">Amount</span><span className="row-value">Not verified</span></div>
                    <div className="receipt-row"><span className="row-label">Checked at</span><span className="row-value">{new Date().toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
                  </div>
                  <p className="receipt-verification-safety-note">Do not accept payment based on this screen. Ask the student to open their receipt and show a newly refreshed QR code.</p>
                </div>
                <aside className="receipt-verification-seal receipt-verification-seal--invalid">
                  <CircleAlert size={42} aria-hidden="true" />
                  <b>Verification unavailable</b>
                  <span>No payment details are shown because this QR code could not be confirmed.</span>
                </aside>
              </div>
            </article>
          ) : (
            <article className="receipt-card receipt-verification-card">
              <div className="receipt-card-inner receipt-verification-inner">
                <div className="receipt-details-pane">
                  <div className="receipt-brand">
                    <span className="receipt-type">Swint' Payment Verification</span>
                    <span className="receipt-status-badge">Verified</span>
                  </div>
                  <div className="receipt-item">
                    <div className="receipt-item-image">
                      {itemImage
                        ? <img src={itemImage} alt={`${receipt.item?.title || 'Payment item'} thumbnail`} />
                        : <BadgeCheck size={23} aria-hidden="true" />}
                    </div>
                    <div className="item-details">
                      <div className="item-title">{receipt.item?.title}</div>
                      <div className="item-subtitle">{institution?.name || institution?.short_name || "Swint' institution"}</div>
                    </div>
                    <div className="item-amount" style={{ color: 'rgb(var(--receipt-amount-color))', WebkitTextFillColor: 'rgb(var(--receipt-amount-color))' }}>{naira(receipt.total_kobo)}</div>
                  </div>
                  <div className="receipt-divider" />
                  <div className="receipt-rows">
                    <div className="receipt-row"><span className="row-label">Paid by</span><span className="row-value">{receipt.payer_name}</span></div>
                    {receipt.item?.payee_name && <div className="receipt-row"><span className="row-label">Paid to</span><span className="row-value">{receipt.item.payee_name}</span></div>}
                    {receipt.item?.course && <div className="receipt-row"><span className="row-label">Course / lecturer</span><span className="row-value">{receipt.item.course.code}: {receipt.item.course.title}{receipt.item.course.lecturer_name ? ` · ${receipt.item.course.lecturer_name}` : ''}</span></div>}
                    {academicParts.length > 0 && <div className="receipt-row receipt-row--academic"><span className="row-label">Academic group</span><div className="row-value academic-group-list">{academicParts.map((part, index) => <span className="academic-group-item" key={`${index}-${part}`}>{part}</span>)}</div></div>}
                    {receipt.provider && <div className="receipt-row"><span className="row-label">Method</span><span className="row-value receipt-provider-value"><PaymentProviderLogo provider={receipt.provider} /></span></div>}
                    {receipt.paid_at && <div className="receipt-row"><span className="row-label">Date</span><span className="row-value">{new Date(receipt.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</span></div>}
                    {receipt.tx_code && (
                      <div className="receipt-row">
                        <span className="row-label">Transaction ID</span>
                        <span className="row-value copy-value">
                          <span className="mono">{receipt.tx_code}</span>
                          <button
                            className={`copy-reference-button${transactionCopied ? ' is-copied' : ''}`}
                            type="button"
                            onClick={copyTransaction}
                            aria-label={transactionCopied ? 'Transaction reference copied' : 'Copy transaction reference'}
                            title={transactionCopied ? 'Copied' : 'Copy transaction reference'}
                          >
                            {transactionCopied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                          </button>
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="receipt-total-row"><span className="total-label">Verified amount</span><span className="total-amount" style={{ color: 'rgb(var(--receipt-amount-color))', WebkitTextFillColor: 'rgb(var(--receipt-amount-color))' }}>{naira(receipt.total_kobo)}</span></div>
                </div>
                <aside className="receipt-verification-seal">
                  <BadgeCheck size={42} aria-hidden="true" />
                  <b>Verified payment</b>
                  <span>This transaction was confirmed by Swint'.</span>
                </aside>
              </div>
            </article>
          )}
        </div>
        <p className="receipt-back-link"><Link to="/">Back to Swint'</Link></p>
      </main>
    </CaptureProtection>
  );
}
