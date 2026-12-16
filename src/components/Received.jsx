import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { Download } from 'lucide-react';
import { sb } from '../supabase';
import { fn } from '../api';
import { useAuth } from '../auth.jsx';
import PaymentList from './PaymentList.jsx';
import { downloadCsv } from '../lib/csv.js';
import { fetchAllPages } from '../lib/supabasePages.js';

export function Payout() {
  const { profile } = useAuth();
  const [cur, setCur] = useState(undefined);
  const [open, setOpen] = useState(false);
  const [banks, setBanks] = useState([]);
  const [banksStatus, setBanksStatus] = useState('idle');
  const [f, setF] = useState({ bank_code: '', account_number: '' });
  const [name, setName] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [resolving, setResolving] = useState(false);
  const [accountError, setAccountError] = useState('');
  const resolveRequest = useRef(0);
  const load = useCallback(async () => {
    const { data, error } = await sb.from('payout_accounts').select('bank_name,account_last4,account_name').eq('profile_id', profile.id).maybeSingle();
    if (error) {
      setAccountError(`Could not load your payout account: ${error.message}`);
      setCur(null);
      return;
    }
    setAccountError('');
    setCur(data);
  }, [profile.id]);
  useEffect(() => { load(); }, [load]);
  const show = async () => {
    setOpen(true);
    setErr('');
    if (banksStatus === 'loading' || banksStatus === 'loaded') return;
    setBanksStatus('loading');
    try {
      const result = await fn('payout', { action: 'banks' }, { timeoutMs: 20000 });
      if (!Array.isArray(result.banks) || result.banks.length === 0) {
        throw new Error('Paystack returned no Nigerian banks. Check that the PAYSTACK_SECRET_KEY is configured in Supabase.');
      }
      setBanks(result.banks);
      setBanksStatus('loaded');
    } catch (e) {
      setBanksStatus('error');
      setErr(`Could not load banks: ${e.message}`);
    }
  };
  const resolve = async (next) => {
    setName(''); setErr('');
    const request = ++resolveRequest.current;
    if (!next.bank_code || !/^\d{10}$/.test(next.account_number)) {
      setResolving(false);
      return;
    }
    setResolving(true);
    try {
      const result = await fn('payout', { action: 'resolve', ...next });
      if (request === resolveRequest.current) setName(result.account_name);
    } catch (e) {
      if (request === resolveRequest.current) setErr(e.message);
    } finally {
      if (request === resolveRequest.current) setResolving(false);
    }
  };
  const change = (k) => (e) => { const next = { ...f, [k]: e.target.value }; setF(next); resolve(next); };
  const save = async () => {
    const bank = banks.find((b) => b.code === f.bank_code);
    if (!bank || !name || resolving) {
      setErr('Choose a bank and wait for the account name to be confirmed.');
      return;
    }
    setBusy(true); setErr('');
    try { await fn('payout', { action: 'save', bank_name: bank.name, ...f }); setOpen(false); setF({ bank_code: '', account_number: '' }); setName(''); load(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  if (cur === undefined) return <div className="panel"><p role="status">Loading payout account…</p></div>;
  return (
    <div className="panel">
      <h3>Where your money goes</h3>
      {accountError && <p className="error" role="alert">{accountError} <button type="button" className="linkbtn" onClick={load}>Try again</button></p>}
      {cur && !open ? <p>{cur.account_name}, {cur.bank_name} ending {cur.account_last4}. <button className="linkbtn" onClick={show}>Change</button></p>
        : !open ? <><p>Add a bank account before anyone can pay you with Paystack.</p><button className="btn btn-primary btn-sm" onClick={show}>Add bank account</button></>
        : (
          <div className="stack">
            <label className="field"><span>Bank</span><PillSelect className="input" value={f.bank_code} onChange={change('bank_code')} disabled={banksStatus !== 'loaded'}><option value="" disabled>{banksStatus === 'loading' ? 'Loading banks...' : banksStatus === 'loaded' ? 'Choose your bank' : 'Bank list unavailable'}</option>{banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}</PillSelect></label>
            {banksStatus === 'error' && <button className="linkbtn" type="button" onClick={show}>Retry loading banks</button>}
            <label className="field"><span>Account number</span><input className="input" inputMode="numeric" maxLength={10} placeholder="10-digit account number" value={f.account_number} onChange={change('account_number')} disabled={banksStatus !== 'loaded'} /></label>
            {resolving && <p role="status">Confirming account name with Paystack...</p>}
            {name && <p className="ok">Account name: {name}</p>}
            {err && <p className="error" role="alert">{err}</p>}
            <div className="cta"><button className="btn btn-primary btn-sm" onClick={save} disabled={!name || busy || resolving}>{busy ? 'Saving...' : 'Save account'}</button><button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button></div>
          </div>)}
    </div>
  );
}

export default function Received({ items = [] }) {
  const { profile } = useAuth();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [itemId, setItemId] = useState('all');

  useEffect(() => {
    let active = true;
    setRows(null);
    setError('');
    const itemIds = items.map((item) => item.id);
    const itemBatches = [];
    for (let offset = 0; offset < itemIds.length; offset += 100) itemBatches.push(itemIds.slice(offset, offset + 100));
    const selectPayments = () => sb.from('payments')
      .select('id,item_id,payer_id,payer_name,tx_code,provider,provider_ref,flag,amount_kobo,total_kobo,status,paid_at,created_at,item:items(id,title)')
      .order('paid_at', { ascending: false, nullsFirst: false });

    Promise.all([
      fetchAllPages(() => selectPayments().eq('payee_id', profile.id)),
      Promise.all(itemBatches.map((batch) => fetchAllPages(() => selectPayments().in('item_id', batch)))).then((batches) => batches.flat()),
      fetchAllPages(() => sb.rpc('lecturer_paid_student_profiles', { p_item_id: null })),
    ]).then(([payeePayments, ownedItemPayments, students]) => {
      if (!active) return;
      const byPaymentId = new Map([...payeePayments, ...ownedItemPayments].map((payment) => [payment.id, payment]));
      const studentsByPayment = new Map(students.map((student) => [`${student.item_id}:${student.payer_id}`, student]));
      setRows([...byPaymentId.values()].map((payment) => {
        const student = studentsByPayment.get(`${payment.item_id}:${payment.payer_id}`);
        return {
          ...payment,
          student_name: student?.student_name || payment.payer_name || 'Student',
          matric_number: student?.matric_number || '',
        };
      }).sort((a, b) => new Date(b.paid_at || b.created_at) - new Date(a.paid_at || a.created_at)));
    }).catch((loadError) => {
      if (active) setError(`Could not load received payments: ${loadError.message}`);
    });
    return () => { active = false; };
  }, [items, profile.id]);

  const filteredRows = useMemo(() => (rows || []).filter((payment) => {
    if (status !== 'all' && payment.status !== status) return false;
    if (itemId !== 'all' && payment.item_id !== itemId) return false;
    const text = `${payment.student_name} ${payment.matric_number} ${payment.payer_name || ''} ${payment.payer_id} ${payment.tx_code} ${payment.provider_ref || ''} ${payment.item?.title || ''}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  }), [itemId, query, rows, status]);

  const exportRows = () => downloadCsv(
    'received-payments.csv',
    ['Item', 'Student Name', 'Matric / Application Number', 'Payment Date', 'Amount Received (NGN)', 'Total Paid (NGN)', 'Status', 'Provider', 'Transaction Code', 'Provider Reference', 'Verification Details'],
    filteredRows.map((payment) => [
      payment.item?.title,
      payment.student_name,
      payment.matric_number,
      payment.paid_at || '',
      (Number(payment.amount_kobo || 0) / 100).toFixed(2),
      (Number(payment.total_kobo || 0) / 100).toFixed(2),
      payment.status,
      payment.provider,
      payment.tx_code,
      payment.provider_ref,
      payment.flag,
    ]),
  );

  return (
    <>
      <Payout />
      <section className="lecturer-received-section" aria-labelledby="lecturer-received-heading">
        <h2 id="lecturer-received-heading">Payments received</h2>
        <div className="roster-toolbar payment-toolbar">
          <input className="input" type="search" placeholder="Search student, identifier or transaction" aria-label="Search payments" value={query} onChange={(event) => setQuery(event.target.value)} />
          <PillSelect className="input" aria-label="Filter payments by status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            {['success', 'pending', 'initiated', 'failed'].map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
          </PillSelect>
          <PillSelect className="input" aria-label="Filter payments by item" value={itemId} onChange={(event) => setItemId(event.target.value)}>
            <option value="all">All items</option>
            {items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </PillSelect>
          <button className="btn btn-primary btn-sm" type="button" onClick={exportRows} disabled={!filteredRows.length}>
            <Download size={15} aria-hidden="true" />Export CSV
          </button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {rows === null && !error
          ? <p role="status">Loading payments...</p>
          : error
            ? null
            : <PaymentList rows={filteredRows} mode="received" empty={rows.length ? 'No payments match these filters.' : 'No payments yet. They appear here once the bank confirms them.'} />}
      </section>
    </>
  );
}
