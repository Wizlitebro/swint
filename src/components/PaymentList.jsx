import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, MapPin, ReceiptText } from 'lucide-react';
import { naira } from './DashShell.jsx';
import PaymentProviderLogo from './PaymentProviderLogo.jsx';
import ProviderSettlementLabel from './ProviderSettlementLabel.jsx';
import { sb } from '../supabase';

// mode "paid": my receipts. mode "received": money people paid to me.
export default function PaymentList({ rows, mode, empty }) {
  const [statusEvents, setStatusEvents] = useState({});
  const [timelineError, setTimelineError] = useState('');
  const paymentKey = rows.map((payment) => `${payment.id}:${payment.status}`).join('|');

  useEffect(() => {
    let active = true;
    const paymentIds = rows.map((payment) => payment.id).filter(Boolean);
    if (!paymentIds.length) {
      setStatusEvents({});
      setTimelineError('');
      return () => { active = false; };
    }

    sb.from('payment_status_events')
      .select('payment_id,from_status,to_status,changed_at')
      .in('payment_id', paymentIds)
      .order('changed_at', { ascending: true })
      .then(({ data, error }) => {
        if (error) throw error;
        if (!active) return;
        const grouped = {};
        for (const event of data || []) {
          (grouped[event.payment_id] ||= []).push(event);
        }
        setStatusEvents(grouped);
        setTimelineError('');
      })
      .catch((error) => {
        if (active) setTimelineError(`Could not load payment progress: ${error.message}`);
      });

    return () => { active = false; };
  }, [paymentKey]);

  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <ul className="rows payment-list">
      {rows.map((p) => {
        const item = p.item;
        const programme = item?.programme;
        const academicPath = [
          programme?.department?.school?.short_name || programme?.department?.school?.name,
          programme?.department?.academic_unit?.name,
          programme?.department?.name,
          programme?.name,
          item?.cohort?.name,
        ].filter(Boolean).join(' · ');
        const events = statusEvents[p.id] || [];
        const reached = (status) => events.some((event) => event.to_status === status);
        const completed = p.status === 'success';
        const cancelled = p.status === 'cancelled';
        const processing = p.status === 'pending' || reached('pending') || completed;
        const providerKey = String(p.provider || '').toLowerCase();
        const providerClass = mode === 'received' && ['paystack', 'opay', 'flutterwave'].includes(providerKey)
          ? ` payment-progress--${providerKey}`
          : '';
        const statusLabel = {
          success: 'Paid',
          pending: 'Pending',
          initiated: 'Started',
          failed: 'Failed',
          cancelled: 'Cancelled',
        }[p.status] || p.status || 'Unknown';
        const timeline = [
          { label: 'Started', done: true, at: events.find((event) => event.to_status === 'initiated')?.changed_at || p.created_at },
          { label: 'Processing', done: processing, at: events.find((event) => event.to_status === 'pending')?.changed_at },
          { label: 'Confirmed', done: completed, at: events.find((event) => event.to_status === 'success')?.changed_at || p.paid_at },
          { label: 'Receipt ready', done: completed },
        ];
        return (
          <li key={p.id}>
            <div className="payment-copy"><b>{item?.title}</b>
              <span>{mode === 'received' ? `${p.student_name || p.payer_name || 'Student'} · ` : ''}<span className="badge">{statusLabel}</span> · <span className="mono">{p.tx_code}</span> · {p.paid_at ? new Date(p.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'No payment date'}</span>
              <ol className={`payment-progress${providerClass}`} aria-label="Payment progress">
                {timeline.map((step, index) => {
                  const stepClasses = [
                    step.done && 'is-complete',
                    timeline[index + 1]?.done && 'is-connector-complete',
                  ].filter(Boolean).join(' ');
                  return (
                    <li key={step.label} className={stepClasses}>
                      <span>{step.label}</span>
                      {step.at && <time dateTime={step.at}>{new Date(step.at).toLocaleString('en-NG', { dateStyle: 'short', timeStyle: 'short' })}</time>}
                    </li>
                  );
                })}
              </ol>
              {p.status === 'failed' && <small className="error">This attempt was marked failed. Check with your bank or Swint support before retrying if you were charged.</small>}
              {cancelled && <small className="error">Cancelled in Swint when another payment method was chosen. If you completed this provider checkout and were charged, it may still confirm; contact support if that happens.</small>}
              <div className="payment-details">
                {mode === 'received' && p.matric_number && <small>Student ID: {p.matric_number}</small>}
                {mode === 'received' && p.provider && <small className="payment-list-provider">Provider: <PaymentProviderLogo provider={p.provider} className="payment-provider-logo--compact" /></small>}
                {mode === 'received' && p.provider_ref && <small className="payment-list-ref">Ref: {p.provider_ref}</small>}
                {mode === 'received' && p.flag && <small>Review: {p.flag}</small>}
                {mode === 'received' && ['flutterwave', 'paystack'].includes(providerKey) && completed && p.paid_at && (
                  <ProviderSettlementLabel paidAt={p.paid_at} provider={providerKey} />
                )}
                {item?.course && <small><BookOpen size={13} aria-hidden="true" /><span>{item.course.code}: {item.course.title}{item.course.lecturer_name ? ` · ${item.course.lecturer_name}` : ''}</span></small>}
                {academicPath && <small><MapPin size={13} aria-hidden="true" /><span>{academicPath}</span></small>}
                {item?.deadline && <small><CalendarDays size={13} aria-hidden="true" /><span>Due {new Date(item.deadline).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</span></small>}
                {item?.description && <small className="payment-item-description">{item.description}</small>}
                {mode === 'received' && <b className="currency payment-list-amount">{naira(p.amount_kobo)}</b>}
              </div>
            </div>
            {mode === 'paid' && <div className="side payment-list-actions">
              <b className="currency">{naira(p.total_kobo)}</b>
              <Link className="btn btn-ghost btn-sm" to={`/receipt/${p.id}`}><ReceiptText size={15} aria-hidden="true" />Receipt</Link>
            </div>}
          </li>
        );
      })}
      {timelineError && <li><p className="error" role="alert">{timelineError}</p></li>}
    </ul>
  );
}
