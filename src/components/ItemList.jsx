import { useState } from 'react';
import { naira } from './DashShell.jsx';

export default function ItemList({ items, onClose, onPay, paidIds, empty }) {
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
                  onClick={() => toggleCard(i.id)}
                >
                  <b>{i.title}{i.archived_at ? ' · Archived' : ''}</b>
                  <span>
                    Pay {i.payee_name || 'the collector'}{paymentAudience ? ` · ${paymentAudience}` : ''} ·{' '}
                    {i.deadline
                      ? <span className="deadline">{late ? 'Deadline passed' : 'Due ' + new Date(i.deadline).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                      : 'No deadline'}
                    {i.status === 'closed' ? ' · Closed' : ''}
                  </span>
                </button>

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
              </div>
            </div>

            <div className="side">
              <b className="currency">{naira(i.amount_kobo)}</b>
              <div className="side-actions">
                {onPay && (paid
                  ? <span className="badge ok-b bg-success/15 text-success">Paid</span>
                  : !late && <button type="button" className="btn btn-primary btn-sm" onClick={() => onPay(i)}>Pay</button>)}
                {onClose && i.status === 'open' && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onClose(i.id)}>Close</button>
                )}
                {isOpen && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveId(null)}>
                    Collapse
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}