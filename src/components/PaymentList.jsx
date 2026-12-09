import { Link } from 'react-router-dom';
import { naira } from './DashShell.jsx';

// mode "paid": my receipts. mode "received": money people paid to me.
export default function PaymentList({ rows, mode, empty }) {
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <ul className="rows">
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
        return (
          <li key={p.id}>
            <div><b>{item?.title}</b>
              <span>{mode === 'received' ? `${p.payer_name} · ` : ''}<span className="mono">{p.tx_code}</span> · {p.paid_at ? new Date(p.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</span>
              {item?.course && <small>{item.course.code}: {item.course.title}{item.course.lecturer_name ? ` · ${item.course.lecturer_name}` : ''}</small>}
              {academicPath && <small>{academicPath}</small>}
            </div>
            <div className="side"><b className="currency">{naira(mode === 'received' ? p.amount_kobo : p.total_kobo)}</b>
              {mode === 'paid' && <Link className="btn btn-ghost btn-sm" to={`/receipt/${p.id}`}>Receipt</Link>}</div>
          </li>
        );
      })}
    </ul>
  );
}
