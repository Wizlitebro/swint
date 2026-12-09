import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../supabase';
import { fn } from '../api';
import { useAuth } from '../auth.jsx';
import PaymentList from './PaymentList.jsx';

function Payout() {
  const { profile } = useAuth();
  const [cur, setCur] = useState(undefined);
  const [open, setOpen] = useState(false);
  const [banks, setBanks] = useState([]);
  const [banksStatus, setBanksStatus] = useState('idle');
  const [f, setF] = useState({ bank_code: '', account_number: '' });
  const [name, setName] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [resolving, setResolving] = useState(false);
  const resolveRequest = useRef(0);
  const load = useCallback(() => sb.from('payout_accounts').select('bank_name,account_last4,account_name').eq('profile_id', profile.id).maybeSingle().then(({ data }) => setCur(data)), [profile.id]);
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
  if (cur === undefined) return null;
  return (
    <div className="panel">
      <h3>Where your money goes</h3>
      {cur && !open ? <p>{cur.account_name}, {cur.bank_name} ending {cur.account_last4}. <button className="linkbtn" onClick={show}>Change</button></p>
        : !open ? <><p>Add a bank account before anyone can pay you with Paystack.</p><button className="btn btn-primary btn-sm" onClick={show}>Add bank account</button></>
        : (
          <div className="stack">
            <label className="field"><span>Bank</span><select className="input" value={f.bank_code} onChange={change('bank_code')} disabled={banksStatus !== 'loaded'}><option value="" disabled>{banksStatus === 'loading' ? 'Loading banks...' : banksStatus === 'loaded' ? 'Choose your bank' : 'Bank list unavailable'}</option>{banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
            {banksStatus === 'error' && <button className="linkbtn" type="button" onClick={show}>Retry loading banks</button>}
            <label className="field"><span>Account number</span><input className="input" inputMode="numeric" maxLength={10} value={f.account_number} onChange={change('account_number')} disabled={banksStatus !== 'loaded'} /></label>
            {resolving && <p role="status">Confirming account name with Paystack...</p>}
            {name && <p className="ok">Account name: {name}</p>}
            {err && <p className="error" role="alert">{err}</p>}
            <div className="cta"><button className="btn btn-primary btn-sm" onClick={save} disabled={!name || busy || resolving}>{busy ? 'Saving...' : 'Save account'}</button><button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button></div>
          </div>)}
    </div>
  );
}

export default function Received() {
  const { profile } = useAuth();
  const [rows, setRows] = useState([]);
  useEffect(() => {
    sb.from('payments').select('id,tx_code,payer_name,amount_kobo,paid_at,item:items(title,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))').eq('payee_id', profile.id).eq('status', 'success').order('paid_at', { ascending: false }).then(({ data }) => setRows(data || []));
  }, [profile.id]);
  return (<><Payout /><h2>Payments received</h2><PaymentList rows={rows} mode="received" empty="No payments yet. They appear here once the bank confirms them." /></>);
}
