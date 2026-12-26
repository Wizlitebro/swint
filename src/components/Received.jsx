import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { Download } from 'lucide-react';
import { sb } from '../supabase';
import { fn } from '../api';
import { useAuth } from '../auth.jsx';
import PaymentList from './PaymentList.jsx';
import PaymentProviderLogo from './PaymentProviderLogo.jsx';
import SearchableBankSelect from './SearchableBankSelect.jsx';
import { downloadCsv } from '../lib/csv.js';
import { fetchAllPages } from '../lib/supabasePages.js';

export function Payout() {
  const { profile } = useAuth();
  const [cur, setCur] = useState(undefined);
  const [gatewayAccounts, setGatewayAccounts] = useState([]);
  const [open, setOpen] = useState(false);
  const [banks, setBanks] = useState([]);
  const [banksStatus, setBanksStatus] = useState('idle');
  const [f, setF] = useState({ bank_code: '', account_number: '' });
  const [flutterwaveOpen, setFlutterwaveOpen] = useState(false);
  const [flutterwaveBanks, setFlutterwaveBanks] = useState([]);
  const [flutterwaveBanksStatus, setFlutterwaveBanksStatus] = useState('idle');
  const [flutterwaveForm, setFlutterwaveForm] = useState({ bank_code: '', account_number: '' });
  const [flutterwaveVerifiedName, setFlutterwaveVerifiedName] = useState('');
  const [flutterwaveError, setFlutterwaveError] = useState('');
  const [flutterwaveBusy, setFlutterwaveBusy] = useState(false);
  const [name, setName] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [resolving, setResolving] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [accountMessage, setAccountMessage] = useState('');
  const [openProvider, setOpenProvider] = useState(null);
  const resolveRequest = useRef(0);
  const load = useCallback(async () => {
    const [legacyResult, gatewayResult] = await Promise.all([
      sb.from('payout_accounts')
        .select('bank_name,account_last4,account_name')
        .eq('profile_id', profile.id).maybeSingle(),
      sb.from('creator_payment_accounts')
        .select('gateway,mode,subaccount_id,bank_name,account_last4,account_name,is_verified,is_active')
        .eq('creator_id', profile.id),
    ]);
    if (legacyResult.error || gatewayResult.error) {
      setAccountError(`Could not load your payout accounts: ${legacyResult.error?.message || gatewayResult.error?.message}`);
      setCur(null);
      setGatewayAccounts([]);
      return;
    }
    setAccountError('');
    setCur(legacyResult.data);
    setGatewayAccounts(gatewayResult.data || []);
  }, [profile.id]);
  useEffect(() => { load(); }, [load]);
  const show = async () => {
    const shouldClose = openProvider === 'paystack';
    setOpenProvider(shouldClose ? null : 'paystack');
    setFlutterwaveOpen(false);
    setOpen(!shouldClose);
    setErr('');
    if (shouldClose) return;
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
  const showFlutterwaveSetup = async () => {
    const shouldClose = openProvider === 'flutterwave';
    setOpenProvider(shouldClose ? null : 'flutterwave');
    setOpen(false);
    setFlutterwaveOpen(!shouldClose);
    setFlutterwaveError('');
    if (shouldClose) return;
    if (flutterwaveBanksStatus === 'loading' || flutterwaveBanksStatus === 'loaded') return;
    setFlutterwaveBanksStatus('loading');
    try {
      const result = await fn('payout', { action: 'flutterwave-banks' }, { timeoutMs: 20000 });
      if (!Array.isArray(result.banks) || result.banks.length === 0) {
        throw new Error('Flutterwave returned no available Nigerian banks.');
      }
      setFlutterwaveBanks(result.banks);
      setFlutterwaveBanksStatus('loaded');
    } catch (e) {
      setFlutterwaveBanksStatus('error');
      setFlutterwaveError(`Could not load Flutterwave banks: ${e.message}`);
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
  const changeFlutterwave = (key) => (event) => {
    const next = { ...flutterwaveForm, [key]: event.target.value };
    setFlutterwaveForm(next);
    setFlutterwaveVerifiedName('');
    setFlutterwaveError('');
  };
  const verifyFlutterwave = async () => {
    setFlutterwaveError('');
    setFlutterwaveVerifiedName('');
    try {
      const result = await fn('payout', { action: 'flutterwave-resolve', ...flutterwaveForm });
      setFlutterwaveVerifiedName(result.account_name);
    } catch (e) {
      setFlutterwaveError(e.message);
    }
  };
  const saveFlutterwave = async () => {
    if (!flutterwaveForm.bank_code || !/^\d{10}$/.test(flutterwaveForm.account_number) || !flutterwaveVerifiedName) {
      setFlutterwaveError('Verify the account with Flutterwave before creating its subaccount.');
      return;
    }
    const bank = flutterwaveBanks.find((entry) => entry.code === flutterwaveForm.bank_code);
    if (!bank) {
      setFlutterwaveError('Choose a valid bank from Flutterwave’s bank list.');
      return;
    }
    setFlutterwaveBusy(true);
    setFlutterwaveError('');
    setAccountMessage('');
    try {
      const result = await fn('payout', { action: 'flutterwave-save', bank_name: bank.name, ...flutterwaveForm });
      setAccountMessage(result.message || 'Flutterwave is connected to your existing payout account.');
      setFlutterwaveOpen(false);
      setOpenProvider(null);
      setFlutterwaveForm({ bank_code: '', account_number: '' });
      setFlutterwaveVerifiedName('');
      await load();
    } catch (e) {
      setFlutterwaveError(e.message);
    } finally {
      setFlutterwaveBusy(false);
    }
  };
  const save = async () => {
    const bank = banks.find((b) => b.code === f.bank_code);
    if (!bank || !name || resolving) {
      setErr('Choose a bank and wait for the account name to be confirmed.');
      return;
    }
    setBusy(true); setErr(''); setAccountMessage('');
    try {
      const result = await fn('payout', { action: 'save', bank_name: bank.name, ...f });
      setAccountMessage(result.message || 'Paystack payout account saved.');
      setOpen(false); setOpenProvider(null); setF({ bank_code: '', account_number: '' }); setName(''); load();
    }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const saveOpay = async () => {
    setAccountError('');
    setBusy(true);
    try {
      const result = await fn('payout', { action: 'opay-save' });
      setAccountMessage(result.message);
      await load();
    } catch (e) {
      setAccountError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const activeGatewayAccount = (gateway) => gatewayAccounts.find((account) => account.gateway === gateway && account.is_active && account.is_verified);
  const paystackAccount = activeGatewayAccount('paystack');
  const flutterwaveAccount = activeGatewayAccount('flutterwave');
  const opayAccount = activeGatewayAccount('opay');
  if (cur === undefined) return <div className="panel"><p role="status">Loading payout account…</p></div>;
  return (
    <div className="panel">
      <h3>Where your money goes</h3>
      {accountError && <p className="error" role="alert">{accountError} <button type="button" className="linkbtn" onClick={load}>Try again</button></p>}
      {accountMessage && <p className="note" role="status">{accountMessage}</p>}
      <div className="gateway-account-list">
        <article className={`gateway-account-card${openProvider === 'opay' ? ' is-open' : ''}`}>
          <div><PaymentProviderLogo provider="opay" /><p>Standalone platform ledger; no creator subaccount or bank re-verification is required.</p></div>
          {opayAccount ? <span className="ok">Configured</span> : <button className="btn btn-ghost btn-sm" type="button" onClick={saveOpay} disabled={busy}>{busy ? 'Saving...' : 'Enable OPay'}</button>}
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => {
            setOpenProvider((current) => current === 'opay' ? null : 'opay');
            setOpen(false);
            setFlutterwaveOpen(false);
          }}>{openProvider === 'opay' ? 'Collapse' : 'Details'}</button>
          {openProvider === 'opay' && <p className="note">OPay payments settle through the platform ledger and are paid out manually by the Super Admin. No bank or subaccount verification is required.</p>}
        </article>
        <article className={`gateway-account-card${openProvider === 'paystack' ? ' is-open' : ''}`}>
          <div><PaymentProviderLogo provider="paystack" /><p>{paystackAccount?.account_name || cur?.account_name
            ? `${paystackAccount?.account_name || cur?.account_name}, ${paystackAccount?.bank_name || cur?.bank_name} ending ${paystackAccount?.account_last4 || cur?.account_last4}.`
            : 'Verify your bank with Paystack and create a Paystack subaccount.'}</p></div>
          {paystackAccount || cur ? <span className="ok">Subaccount connected</span> : <span className="note">Not connected</span>}
          <button className="btn btn-ghost btn-sm" type="button" onClick={show}>{paystackAccount || cur ? 'Change Paystack account' : 'Connect Paystack'}</button>
          {open && (
            <div className="gateway-account-form stack">
              <h4>Paystack account</h4>
              <label className="field"><span>Bank</span><SearchableBankSelect banks={banks} value={f.bank_code} onChange={change('bank_code')} disabled={banksStatus !== 'loaded'} loading={banksStatus === 'loading'} placeholder="Choose your bank" label="Search Paystack banks" /></label>
              {banksStatus === 'error' && <button className="linkbtn" type="button" onClick={show}>Retry loading Paystack banks</button>}
              <label className="field"><span>Account number</span><input className="input" inputMode="numeric" maxLength={10} placeholder="10-digit account number" value={f.account_number} onChange={change('account_number')} disabled={banksStatus !== 'loaded'} /></label>
              {resolving && <p role="status">Verifying the account with Paystack...</p>}
              {name && <p className="ok">Paystack-verified account name: {name}</p>}
              {err && <p className="error" role="alert">{err}</p>}
              <div className="cta"><button className="btn btn-primary btn-sm" onClick={save} disabled={!name || busy || resolving}>{busy ? 'Creating subaccount...' : 'Create Paystack subaccount'}</button><button className="btn btn-ghost btn-sm" onClick={() => { setOpen(false); setOpenProvider(null); }}>Cancel</button></div>
            </div>
          )}
        </article>
        <article className={`gateway-account-card${openProvider === 'flutterwave' ? ' is-open' : ''}`}>
          <div><PaymentProviderLogo provider="flutterwave" /><p>{flutterwaveAccount
            ? `${flutterwaveAccount.account_name}, ${flutterwaveAccount.bank_name} ending ${flutterwaveAccount.account_last4}.`
            : 'Verify a bank using Flutterwave and create a separate Flutterwave subaccount.'}</p></div>
          {flutterwaveAccount ? <span className="ok">Subaccount connected</span> : <span className="note">Not connected</span>}
          <button className="btn btn-ghost btn-sm" type="button" onClick={showFlutterwaveSetup}>{flutterwaveAccount ? 'Change Flutterwave account' : 'Connect Flutterwave'}</button>
          {flutterwaveOpen && (
            <div className="gateway-account-form stack">
              <h4>Flutterwave account</h4>
              <label className="field"><span>Flutterwave bank</span><SearchableBankSelect banks={flutterwaveBanks} value={flutterwaveForm.bank_code} onChange={changeFlutterwave('bank_code')} disabled={flutterwaveBanksStatus !== 'loaded'} loading={flutterwaveBanksStatus === 'loading'} placeholder="Choose your bank" label="Search Flutterwave banks" /></label>
              {flutterwaveBanksStatus === 'error' && <button className="linkbtn" type="button" onClick={showFlutterwaveSetup}>Retry loading Flutterwave banks</button>}
              <label className="field"><span>Account number</span><input className="input" inputMode="numeric" maxLength={10} placeholder="10-digit account number" value={flutterwaveForm.account_number} onChange={changeFlutterwave('account_number')} disabled={flutterwaveBanksStatus !== 'loaded'} /></label>
              {flutterwaveVerifiedName && <p className="ok">Flutterwave-verified account name: {flutterwaveVerifiedName}</p>}
              {flutterwaveError && <p className="error" role="alert">{flutterwaveError}</p>}
              <div className="cta"><button className="btn btn-ghost btn-sm" type="button" onClick={verifyFlutterwave} disabled={!flutterwaveForm.bank_code || !/^\d{10}$/.test(flutterwaveForm.account_number) || flutterwaveBusy}>Verify with Flutterwave</button><button className="btn btn-primary btn-sm" type="button" onClick={saveFlutterwave} disabled={!flutterwaveVerifiedName || flutterwaveBusy}>{flutterwaveBusy ? 'Creating subaccount...' : 'Create Flutterwave subaccount'}</button><button className="btn btn-ghost btn-sm" type="button" onClick={() => { setFlutterwaveOpen(false); setOpenProvider(null); }}>Cancel</button></div>
            </div>
          )}
        </article>
      </div>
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
  const loadRequest = useRef(0);

  const loadPayments = useCallback(async () => {
    const request = ++loadRequest.current;
    setError('');
    const itemIds = items.map((item) => item.id);
    const itemBatches = [];
    for (let offset = 0; offset < itemIds.length; offset += 100) itemBatches.push(itemIds.slice(offset, offset + 100));
    const selectPayments = () => sb.from('payments')
      .select('id,item_id,payer_id,payer_name,tx_code,provider,provider_ref,flag,amount_kobo,total_kobo,status,paid_at,created_at,item:items(id,title)')
      .order('paid_at', { ascending: false, nullsFirst: false });

    try {
      const [payeePayments, ownedItemBatches, students] = await Promise.all([
        fetchAllPages(() => selectPayments().eq('payee_id', profile.id)),
        Promise.all(itemBatches.map((batch) => fetchAllPages(() => selectPayments().in('item_id', batch)))),
        fetchAllPages(() => sb.rpc('lecturer_paid_student_profiles', { p_item_id: null })),
      ]);
      if (request !== loadRequest.current) return;
      const ownedItemPayments = ownedItemBatches.flat();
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
    } catch (loadError) {
      if (request === loadRequest.current) setError(`Could not load received payments: ${loadError.message}`);
    }
  }, [items, profile.id]);

  useEffect(() => {
    setRows(null);
    loadPayments();
    return () => { loadRequest.current += 1; };
  }, [loadPayments]);

  useEffect(() => {
    let hasConnected = false;
    const channel = sb
      .channel(`lecturer-received-payments:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => { loadPayments(); })
      .subscribe((channelStatus) => {
        if (channelStatus === 'SUBSCRIBED' && hasConnected) loadPayments();
        if (channelStatus === 'SUBSCRIBED') hasConnected = true;
      });
    return () => { sb.removeChannel(channel); };
  }, [loadPayments, profile.id]);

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
        <aside className="note flutterwave-settlement-note">
          <strong>Paystack and Flutterwave settlement timing</strong>
          <p>Swint shows Paid when Paystack or Flutterwave confirms a payment. Local subaccount settlements are generally expected the next Nigerian business day (T+1); weekends and public holidays move the estimate to the next business day. Check each payment’s expected date below and your provider dashboard for the actual settlement status.</p>
        </aside>
        <div className="roster-toolbar payment-toolbar">
          <input className="input" type="search" placeholder="Search student, identifier or transaction" aria-label="Search payments" value={query} onChange={(event) => setQuery(event.target.value)} />
          <PillSelect className="input" aria-label="Filter payments by status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            {['success', 'pending', 'initiated', 'failed', 'cancelled'].map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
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
