import { useEffect, useMemo, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { ArrowLeft, Download } from 'lucide-react';
import { sb } from '../supabase';
import { downloadCsv } from '../lib/csv.js';
import { fetchAllPages } from '../lib/supabasePages.js';
import PaymentProviderLogo from './PaymentProviderLogo.jsx';
import { naira } from './DashShell.jsx';
import ProviderSettlementLabel from './ProviderSettlementLabel.jsx';

const STATUSES = ['success', 'pending', 'initiated', 'failed', 'cancelled'];
const PAYMENT_COLUMNS = 'id,item_id,payer_id,payer_name,tx_code,provider,provider_ref,flag,amount_kobo,total_kobo,status,paid_at,created_at';

const dateLabel = (value) => value
  ? new Date(value).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })
  : '—';

const csvFilename = (title) => `paid-students-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'}.csv`;

export default function ItemPaidStudents({ item, onBack }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('success');
  const [targetCount, setTargetCount] = useState(null);
  const [targetError, setTargetError] = useState('');

  useEffect(() => {
    let active = true;
    setRows(null);
    setError('');
    setTargetCount(item.course_id ? null : undefined);
    setTargetError('');
    if (item.course_id) {
      sb.from('enrollments').select('student_id', { count: 'exact', head: true }).eq('course_id', item.course_id)
        .then(({ count, error: countError }) => {
          if (!active) return;
          if (countError) setTargetError(`Could not load the course target count: ${countError.message}`);
          else setTargetCount(count);
        })
        .catch((countError) => {
          if (active) setTargetError(`Could not load the course target count: ${countError.message}`);
        });
    }
    Promise.all([
      fetchAllPages(() => sb.from('payments')
        .select(PAYMENT_COLUMNS)
        .eq('item_id', item.id)
        .order('paid_at', { ascending: false, nullsFirst: false })),
      fetchAllPages(() => sb.rpc('lecturer_paid_student_profiles', { p_item_id: item.id })),
    ]).then(([payments, students]) => {
      if (!active) return;
      const byPayer = new Map(students.map((student) => [student.payer_id, student]));
      setRows(payments.map((payment) => {
        const student = byPayer.get(payment.payer_id);
        return {
          ...payment,
          student_name: student?.student_name || payment.payer_name || 'Student',
          matric_number: student?.matric_number || '',
        };
      }));
    }).catch((loadError) => {
      if (active) setError(`Could not load this item's paid students: ${loadError.message}`);
    });
    return () => { active = false; };
  }, [item.course_id, item.id]);

  const paidRows = rows?.filter((payment) => payment.status === 'success') || [];
  const paidCount = new Set(paidRows.map((payment) => payment.payer_id)).size;
  const amountCollected = paidRows.reduce((total, payment) => total + Number(payment.amount_kobo || 0), 0);
  const filteredRows = useMemo(() => (rows || []).filter((payment) => {
    if (status !== 'all' && payment.status !== status) return false;
    const text = `${payment.student_name} ${payment.matric_number} ${payment.payer_id} ${payment.tx_code} ${payment.provider_ref || ''}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  }), [query, rows, status]);

  const exportRows = () => downloadCsv(
    csvFilename(item.title),
    ['Item', 'Student Name', 'Matric / Application Number', 'Payment Date', 'Amount (NGN)', 'Status', 'Provider', 'Transaction Code', 'Provider Reference', 'Verification Details'],
    filteredRows.map((payment) => [
      item.title,
      payment.student_name,
      payment.matric_number,
      payment.paid_at || '',
      (Number(payment.total_kobo || 0) / 100).toFixed(2),
      payment.status,
      payment.provider,
      payment.tx_code,
      payment.provider_ref,
      payment.flag,
    ]),
  );

  return (
    <section className="paid-roster stack" aria-labelledby="paid-roster-title">
      <div className="roster-heading">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Items</button>
        <div>
          <p className="eyebrow">ITEM PAID STUDENTS</p>
          <h2 id="paid-roster-title">{item.title}</h2>
        </div>
      </div>
      <div className="roster-stats">
        <div className="panel"><span>Students paid</span><b>{rows === null ? '—' : paidCount}</b></div>
        <div className="panel"><span>Amount collected</span><b className="currency">{rows === null ? '—' : naira(amountCollected)}</b></div>
        {item.course_id && <div className="panel"><span>Target students</span><b>{targetCount == null ? '—' : targetCount}</b></div>}
      </div>
      <p className="note">{item.course?.code ? `${item.course.code}: ${item.course.title} · ` : ''}Item price: {naira(item.amount_kobo)}. Student identifiers may be a matric or application number; older accounts may not have one.</p>
      {targetError && <p className="error" role="alert">{targetError}</p>}
      <div className="roster-toolbar">
        <input
          className="input"
          type="search"
          placeholder="Search student name or identifier"
          aria-label="Search paid students by name or identifier"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <PillSelect className="input" aria-label="Filter payments by status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="success">Paid</option>
          <option value="all">All statuses</option>
          {STATUSES.filter((value) => value !== 'success').map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
        </PillSelect>
        <button className="btn btn-primary btn-sm" type="button" onClick={exportRows} disabled={!filteredRows.length}>
          <Download size={15} aria-hidden="true" />Export CSV
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {rows === null && !error ? <p role="status">Loading paid students...</p> : error ? null : filteredRows.length === 0 ? (
        <p className="empty">{rows.length ? 'No students match these search and status filters.' : 'No payment records for this item yet.'}</p>
      ) : (
        <div className="tablewrap">
          <table>
            <thead><tr><th>Student Name</th><th>Matric / Application Number</th><th>Payment Date</th><th>Amount</th><th>Status</th><th>Proof / verification</th></tr></thead>
            <tbody>{filteredRows.map((payment) => (
              <tr key={payment.id}>
                <td>{payment.student_name}</td>
                <td>{payment.matric_number || 'Not provided'}</td>
                <td>{dateLabel(payment.paid_at)}{['flutterwave', 'paystack'].includes(String(payment.provider || '').toLowerCase()) && payment.status === 'success' && <ProviderSettlementLabel paidAt={payment.paid_at} provider={payment.provider} />}</td>
                <td className="currency">{naira(payment.total_kobo)}</td>
                <td><span className="badge">{payment.status === 'success' ? 'Paid' : payment.status[0].toUpperCase() + payment.status.slice(1)}</span></td>
                <td className="payment-proof-cell">
                  <div className="payment-list-provider">
                    {payment.provider
                      ? <PaymentProviderLogo provider={payment.provider} className="payment-provider-logo--compact" />
                      : 'Provider unavailable'}
                  </div>
                  {payment.tx_code && <small className="payment-proof-reference">Tx {payment.tx_code}</small>}
                  {payment.provider_ref && <small className="payment-list-ref">Ref {payment.provider_ref}</small>}
                  {payment.flag && <small className="payment-proof-reference">Review: {payment.flag}</small>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
