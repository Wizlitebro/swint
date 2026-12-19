import { useState } from 'react';
import { BookOpen, CalendarDays, CircleCheck } from 'lucide-react';
import { naira } from './DashShell.jsx';

export default function ItemList({ items, onClose, onReopen, onDelete, onPublish, onGatewayChange, availableGateways = [], onPay, paidIds, empty, onViewPaid, paymentStats = {}, paymentStatsLoading = false, paymentStatsError = false }) {
  const [activeId, setActiveId] = useState(null);

  if (!items.length) return <p className="empty">{empty}</p>;

  const toggleCard = (id) => {
    setActiveId((prev) => (prev === id ? null : id));
  };

  return (
    <ul className="rows items">
      {items.map((i) => {
        const isOpen = activeId === i.id;
        const late = i.deadline && new Date(i.deadline) < new Date();
        const paid = paidIds?.has(i.id);
        const course = i.course;
        const academicPath = [
          i.programme?.department?.school?.short_name || i.programme?.department?.school?.name,
          i.programme?.department?.academic_unit?.name,
          i.programme?.department?.name,
          i.programme?.name,
          i.cohort?.name,
        ].filter(Boolean).join(' · ');
        const paymentAudience = [
          i.programme?.department?.name,
          i.programme?.name,
          i.cohort?.name,
        ].filter(Boolean).join(' / ');

        return (
          <li
            key={i.id}
            className={`item-card ${isOpen ? 'is-expanded' : 'is-collapsed'}`}
          >
            <div className="items-top">
              <button
                type="button"
                className="item-avatar-btn"
                aria-expanded={isOpen}
                aria-label={isOpen ? `Collapse ${i.title}` : `Expand ${i.title}`}
                onClick={() => toggleCard(i.id)}
              >
                {i.image_urls?.[0]
                  ? <img className="thumb" src={i.image_urls[0]} alt={i.title} loading="lazy" />
                  : <span className="thumb none" aria-hidden="true" />}
              </button>

              <div className="item-body">
                <button
                  type="button"
                  className="item-trigger"
                  aria-expanded={isOpen}
                  aria-label={onViewPaid ? `View paid students for ${i.title}` : undefined}
                  onClick={() => onViewPaid ? onViewPaid(i) : toggleCard(i.id)}
                >
                  <b>{i.title}{i.archived_at ? ' · Archived' : ''}</b>
                  <span>{i.is_draft ? 'Draft' : `Pay ${i.payee_name || 'the collector'}`}{paymentAudience ? ` · ${paymentAudience}` : ''}{!i.is_draft && i.status === 'closed' ? ' · Closed' : ''}</span>
                </button>
                <div className="item-inline-details">
                  {course && <span><BookOpen size={13} aria-hidden="true" />{course.code}</span>}
                  <span><CalendarDays size={13} aria-hidden="true" />{i.deadline
                    ? late ? 'Deadline passed' : 'Due ' + new Date(i.deadline).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })
                    : 'No deadline'}</span>
                </div>
              </div>
            </div>

            <div className="side">
              <b className="currency">{naira(i.amount_kobo)}</b>
              <div className="side-actions">
                {onGatewayChange && availableGateways.length > 0 && (
                  <label className="item-gateway-switch">
                    <span>Payment gateway</span>
                    <select
                      className="input"
                      value={i.selected_gateway || i.providers?.[0] || ''}
                      onChange={(event) => onGatewayChange(i.id, event.target.value)}
                      aria-label={`Payment gateway for ${i.title}`}
                    >
                      {availableGateways.map((gateway) => (
                        <option key={gateway} value={gateway}>
                          {gateway === 'opay' ? 'OPay' : gateway === 'paystack' ? 'Paystack' : 'Flutterwave'}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {onViewPaid && (
                  <button type="button" className="btn btn-ghost btn-sm item-payment-summary" onClick={() => onViewPaid(i)}>
                    {paymentStatsError
                      ? 'Payment summary unavailable'
                      : paymentStatsLoading
                      ? 'Loading payments...'
                      : `${paymentStats[i.id]?.count || 0} paid · ${naira(paymentStats[i.id]?.amount_kobo || 0)} collected`}
                  </button>
                )}
                {onPay && (paid
                  ? <span className="paid-indicator"><CircleCheck size={17} aria-hidden="true" />Paid</span>
                  : !late && <button type="button" className="btn btn-primary btn-sm" onClick={() => onPay(i)}>Pay</button>)}
                {onClose && i.status === 'open' && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onClose(i.id)}>Close</button>
                )}
                {onReopen && i.status === 'closed' && !i.archived_at && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onReopen(i.id)}>Reopen</button>
                )}
                {onDelete && i.status === 'closed' && !i.archived_at && !i.is_draft && (
                  <button type="button" className="btn btn-ghost btn-sm item-delete-action" onClick={() => onDelete(i)}>Delete</button>
                )}
                {onPublish && i.is_draft && !i.archived_at && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onPublish(i.id)}>Publish draft</button>
                )}
                {isOpen && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveId(null)}>
                    Collapse
                  </button>
                )}
              </div>
            </div>
            <div className={`item-drawer ${isOpen ? 'is-open' : ''}`}>
              <div className="item-drawer-inner">
                {course && (
                  <p className="meta">
                    For {course.code}: {course.title}
                    {course.lecturer_name ? ` · Published by ${course.lecturer_name}` : ''}
                  </p>
                )}
                {academicPath && <p className="meta">{academicPath}</p>}
                {i.description && <p>{i.description}</p>}
                {i.image_urls?.length > 0 && (
                  <div className="imgs">
                    {i.image_urls.map((u, idx) => (
                      <a
                        key={u}
                        href={u}
                        target="_blank"
                        rel="noreferrer"
                        className="shuffle-tile"
                        style={{ '--i': idx }}
                      >
                        <img src={u} alt={i.title} loading="lazy" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}