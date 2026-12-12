import { useCallback, useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { invokeFunction, sb } from '../supabase';
import DashShell, { naira } from '../components/DashShell.jsx';
import { Bars, Candlesticks } from '../components/Charts.jsx';
import { DEFAULT_SITE_SETTINGS, THEMES, useSiteSettings } from '../siteSettings.jsx';
import FilePicker from '../components/FilePicker.jsx';
import InstitutionThemePicker from '../components/InstitutionThemePicker.jsx';
import { DEFAULT_THEME_ID, themeConfig } from '../lib/themes.ts';
import SupportInbox from '../components/SupportInbox.jsx';
import HamburgerMenu from '../components/HamburgerMenu.jsx';
import Notification from '../components/Notification.jsx';

const rpc = async (name, args) => { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; };
const when = (t) => (t ? new Date(t).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const Empty = ({ children }) => <p className="empty">{children}</p>;
const Table = ({ head, children }) => (<div className="tablewrap"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>);

function Overview() {
  const [o, setO] = useState(null); const [schools, setSchools] = useState([]); const [payments, setPayments] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const since = new Date();
    since.setDate(since.getDate() - 14);
    Promise.all([
      rpc('admin_overview'),
      rpc('admin_schools_stats'),
      sb.from('payments')
        .select('paid_at,total_kobo')
        .eq('status', 'success')
        .gte('paid_at', since.toISOString())
        .order('paid_at', { ascending: false })
        .limit(1000),
    ])
      .then(([overview, schoolRows, paymentResult]) => {
        if (!active) return;
        if (paymentResult.error) throw paymentResult.error;
        setO(overview);
        setSchools(schoolRows);
        setPayments((paymentResult.data || []).reverse());
      })
      .catch((loadError) => {
        console.error('Could not load Super Admin analytics:', loadError);
        if (active) setError(`Could not load Super Admin analytics: ${loadError.message}`);
      });
    return () => { active = false; };
  }, []);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!o) return <p role="status">Loading dashboard analytics...</p>;
  const tiles = [['Schools', o.schools], ['Students', o.students], ['Lecturers', o.lecturers], ['Paid payments', o.payments], ['Collected', naira(o.volume_kobo)], ["Swint' fees earned", naira(o.fees_kobo)], ['Avg seconds on payment page', o.avg_seconds ?? '-']];
  const byDay = new Map();
  payments.forEach((payment) => {
    if (!payment.paid_at) return;
    const paidAt = new Date(payment.paid_at);
    if (Number.isNaN(paidAt.getTime())) return;
    const day = `${paidAt.getFullYear()}-${String(paidAt.getMonth() + 1).padStart(2, '0')}-${String(paidAt.getDate()).padStart(2, '0')}`;
    const amount = Number(payment.total_kobo) || 0;
    const candle = byDay.get(day);
    if (candle) {
      candle.high = Math.max(candle.high, amount);
      candle.low = Math.min(candle.low, amount);
      candle.close = amount;
      candle.count += 1;
    } else {
      byDay.set(day, { label: day, open: amount, high: amount, low: amount, close: amount, count: 1 });
    }
  });
  const candles = [...byDay.values()].map((candle) => ({
    ...candle,
    shortLabel: new Date(`${candle.label}T12:00:00`).toLocaleDateString('en-NG', { day: '2-digit', month: 'short' }),
  }));
  const providers = Object.entries(o.by_provider || {});
  return (
    <div className="admin-overview">
      <div className="tiles">{tiles.map(([l, v], index) => <div key={l} style={{ '--tile-index': index }}><b>{v}</b><span>{l}</span></div>)}</div>
      {(o.flagged > 0 || o.held_kobo > 0) && <div className="panel warn"><h3>Needs your attention</h3>
        {o.flagged > 0 && <p>{o.flagged} flagged payment{o.flagged > 1 ? 's' : ''}, see Payments.</p>}
        {o.held_kobo > 0 && <p><span className="currency">{naira(o.held_kobo)}</span> collected through OPay is waiting to be paid out, see Payments.</p>}</div>}
      <section className="panel admin-chart-panel">
        <div className="admin-section-heading">
          <div><p className="eyebrow">PAYMENT ACTIVITY · LAST 14 DAYS</p><h2>Daily payment values</h2></div>
          <span className="admin-chart-note">Open · high · low · close</span>
        </div>
        <p className="note">Each candle uses the first, highest, lowest and last successful payment amount recorded that day. Showing up to the latest 1,000 payments.</p>
        <Candlesticks rows={candles} />
      </section>
      <div className="admin-overview-lower">
        <section className="panel">
          <div className="admin-section-heading"><div><p className="eyebrow">CAMPUS BREAKDOWN</p><h2>Student payers by school</h2></div></div>
          <Bars rows={schools.map((school) => ({ label: school.short_name, description: school.name, value: Number(school.payers) }))} empty="No payments yet." />
        </section>
        <section className="panel">
          <div className="admin-section-heading"><div><p className="eyebrow">PAYMENT CHANNELS</p><h2>Payments by method</h2></div></div>
          {providers.length ? <ul className="provider-summary">{providers.map(([provider, count]) => (
            <li key={provider}><span>{provider === 'paystack' ? 'Paystack' : provider === 'opay' ? 'OPay' : provider}</span><b>{Number(count).toLocaleString('en-NG')}</b></li>
          ))}</ul> : <Empty>No payments yet.</Empty>}
        </section>
      </div>
    </div>
  );
}

function Schools() {
  const blank = { name: '', short_name: '', state: '', themeId: DEFAULT_THEME_ID, primaryHex: '#132A46', accentHex: '#E3A845' };
  const [rows, setRows] = useState(null); const [f, setF] = useState(blank); const [themeEdits, setThemeEdits] = useState({});
  const [err, setErr] = useState(''); const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    const data = await rpc('admin_schools_stats');
    setRows(data);
    setThemeEdits(Object.fromEntries(data.map((school) => [school.id, {
      themeId: school.theme_id || DEFAULT_THEME_ID,
      primaryHex: school.primary_hex || '#132A46',
      accentHex: school.accent_hex || '#E3A845',
    }])));
  }, []);
  useEffect(() => { load(); }, [load]);
  const add = async (e) => {
    e.preventDefault(); setErr(''); setMessage('');
    try {
      const { error } = await sb.from('schools').insert({
        name: f.name.trim(),
        short_name: f.short_name.trim().toUpperCase(),
        state: f.state.trim() || null,
        ...themeConfig(f.themeId, f.primaryHex, f.accentHex),
      });
      if (error) throw error;
      setF(blank);
      setMessage('Institution added with its selected theme.');
      await load();
    } catch (error) {
      setErr(error.code === '23505' ? 'An institution with this name already exists.' : `Could not add the institution: ${error.message}`);
    }
  };
  const toggle = async (school) => {
    setErr(''); setMessage('');
    const { error } = await sb.from('schools').update({ active: !school.active }).eq('id', school.id);
    if (error) setErr(`Could not update institution access: ${error.message}`);
    else await load();
  };
  const saveTheme = async (school) => {
    setErr(''); setMessage('');
    try {
      const config = themeConfig(
        themeEdits[school.id]?.themeId || DEFAULT_THEME_ID,
        themeEdits[school.id]?.primaryHex || '#132A46',
        themeEdits[school.id]?.accentHex || '#E3A845',
      );
      const { error } = await sb.from('schools').update(config).eq('id', school.id);
      if (error) throw error;
      setMessage(`${school.name}'s institutional theme was saved.`);
      await load();
    } catch (error) {
      setErr(`Could not save ${school.name}'s theme: ${error.message}`);
    }
  };
  return (
    <>
      <form onSubmit={add} className="stack">
        <div className="inline-form">
          <input className="input" placeholder="Institution name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          <input className="input" placeholder="Short name, e.g. UNIZIK" value={f.short_name} onChange={(e) => setF({ ...f, short_name: e.target.value })} required />
          <input className="input" placeholder="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} />
          <button className="btn btn-primary">Add institution</button>
        </div>
        <section className="panel institution-theme-form">
          <h3>Institution registration theme</h3>
          <p className="note">Students and lecturers at this institution will see this identity after sign-in.</p>
          <InstitutionThemePicker value={f} onChange={(theme) => setF({ ...f, ...theme })} />
        </section>
      </form>
      {err && <p className="error" role="alert">{err}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {!rows ? <p>Loading...</p> : <Table head={['Institution', 'Students', 'Lecturers', 'Payers', 'Payments', 'Collected', 'Open for signup', 'Theme settings']}>
        {rows.map((s) => (<tr key={s.id}><td><b>{s.short_name}</b><br /><small>{s.name}</small></td><td>{s.students}</td><td>{s.lecturers}</td><td>{s.payers}</td><td>{s.payments}</td><td className="currency">{naira(s.volume_kobo)}</td>
          <td><button className={'btn btn-sm ' + (s.active ? 'btn-primary' : 'btn-ghost')} onClick={() => toggle(s)}>{s.active ? 'Open' : 'Closed'}</button></td>
          <td><details><summary className="theme-settings-summary">Configure theme</summary>
            <div className="school-theme-settings">
              {themeEdits[s.id] && <InstitutionThemePicker
                value={themeEdits[s.id]}
                onChange={(theme) => setThemeEdits({ ...themeEdits, [s.id]: theme })}
              />}
              <button className="btn btn-primary btn-sm" type="button" onClick={() => saveTheme(s)}>Save institution theme</button>
            </div>
          </details></td></tr>))}
      </Table>}
    </>
  );
}

function AcademicDirectory() {
  const [schools, setSchools] = useState([]);
  const [schoolId, setSchoolId] = useState('');
  const [units, setUnits] = useState(null);
  const [unitId, setUnitId] = useState('');
  const [departments, setDepartments] = useState(null);
  const [departmentId, setDepartmentId] = useState('');
  const [programmes, setProgrammes] = useState(null);
  const [programmeId, setProgrammeId] = useState('');
  const [cohorts, setCohorts] = useState(null);
  const [unitForm, setUnitForm] = useState({ name: '', unit_type: 'faculty' });
  const [departmentName, setDepartmentName] = useState('');
  const [programmeName, setProgrammeName] = useState('');
  const [cohortName, setCohortName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    sb.from('schools').select('id,name,short_name').eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load institutions: ${loadError.message}`);
        else {
          setSchools(data || []);
          if (data?.length) setSchoolId(data[0].id);
        }
      })
      .catch((loadError) => {
        if (active) setError(`Could not load institutions: ${loadError.message}`);
      });
    return () => { active = false; };
  }, []);

  const loadUnits = useCallback(async () => {
    if (!schoolId) { setUnits([]); setUnitId(''); return; }
    setUnits(null);
    setDepartments(null);
    const { data, error: loadError } = await sb.from('academic_units')
      .select('id,name,unit_type,active').eq('school_id', schoolId).order('name');
    if (loadError) {
      setError(`Could not load faculties and schools: ${loadError.message}`);
      setUnits([]);
      return;
    }
    const rows = data || [];
    setUnits(rows);
    setUnitId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || '');
  }, [schoolId]);

  useEffect(() => { loadUnits(); }, [loadUnits]);

  const loadDepartments = useCallback(async () => {
    if (!unitId) { setDepartments([]); return; }
    setDepartments(null);
    const { data, error: loadError } = await sb.from('departments')
      .select('id,name').eq('academic_unit_id', unitId).eq('active', true).order('name');
    if (loadError) {
      setError(`Could not load departments: ${loadError.message}`);
      setDepartments([]);
    } else {
      const rows = data || [];
      setDepartments(rows);
      setDepartmentId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || '');
    }
  }, [unitId]);

  useEffect(() => { loadDepartments(); }, [loadDepartments]);

  const loadProgrammes = useCallback(async () => {
    if (!departmentId) { setProgrammes([]); setProgrammeId(''); return; }
    setProgrammes(null);
    setCohorts(null);
    const { data, error: loadError } = await sb.from('academic_programmes')
      .select('id,name,active').eq('department_id', departmentId).order('name');
    if (loadError) {
      setError(`Could not load programmes: ${loadError.message}`);
      setProgrammes([]);
      return;
    }
    const rows = data || [];
    setProgrammes(rows);
    setProgrammeId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || '');
  }, [departmentId]);

  useEffect(() => { loadProgrammes(); }, [loadProgrammes]);

  const loadCohorts = useCallback(async () => {
    if (!programmeId) { setCohorts([]); return; }
    setCohorts(null);
    const { data, error: loadError } = await sb.from('academic_cohorts')
      .select('id,name,active').eq('programme_id', programmeId).order('name');
    if (loadError) {
      setError(`Could not load classes or cohorts: ${loadError.message}`);
      setCohorts([]);
    } else setCohorts(data || []);
  }, [programmeId]);

  useEffect(() => { loadCohorts(); }, [loadCohorts]);

  const addUnit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: insertError } = await sb.from('academic_units').insert({
        school_id: schoolId,
        unit_type: unitForm.unit_type,
        name: unitForm.name.trim(),
      });
      if (insertError) throw insertError;
      setUnitForm({ ...unitForm, name: '' });
      setMessage('Faculty or school added to the institution directory.');
      await loadUnits();
    } catch (insertError) {
      setError(insertError.code === '23505'
        ? 'That faculty or school is already listed for this institution.'
        : `Could not add faculty or school: ${insertError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const addDepartment = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: insertError } = await sb.from('departments').insert({
        school_id: schoolId,
        academic_unit_id: unitId,
        name: departmentName.trim(),
      });
      if (insertError) throw insertError;
      setDepartmentName('');
      setMessage('Department added to the selected faculty or school.');
      await loadDepartments();
    } catch (insertError) {
      setError(insertError.code === '23505'
        ? 'That department is already listed under this faculty or school.'
        : `Could not add department: ${insertError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const addProgramme = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: insertError } = await sb.from('academic_programmes').insert({
        department_id: departmentId,
        name: programmeName.trim(),
      });
      if (insertError) throw insertError;
      setProgrammeName('');
      setMessage('Programme added to the selected department.');
      await loadProgrammes();
    } catch (insertError) {
      setError(insertError.code === '23505'
        ? 'That programme is already listed under this department.'
        : `Could not add programme: ${insertError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const addCohort = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: insertError } = await sb.from('academic_cohorts').insert({
        programme_id: programmeId,
        name: cohortName.trim(),
      });
      if (insertError) throw insertError;
      setCohortName('');
      setMessage('Class or cohort added to the selected programme.');
      await loadCohorts();
    } catch (insertError) {
      setError(insertError.code === '23505'
        ? 'That class or cohort is already listed under this programme.'
        : `Could not add class or cohort: ${insertError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const selectedUnit = units?.find((unit) => unit.id === unitId);
  const selectedDepartment = departments?.find((department) => department.id === departmentId);
  const selectedProgramme = programmes?.find((programme) => programme.id === programmeId);
  return (
    <section className="panel academic-directory">
      <h2>Institution academic directory</h2>
      <p className="note">Maintain Institution → Faculty or School → Department → Programme → Class/Cohort. Students select their programme and cohort; lecturers select the target cohort when publishing a course. Use names such as “ND II · 2026/27” for a cohort.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {!schools.length ? <Empty>Add an active institution in Schools before creating its academic directory.</Empty> : (
        <>
          <label className="field"><span>Institution</span>
            <select className="input" value={schoolId} onChange={(event) => { setError(''); setMessage(''); setSchoolId(event.target.value); setUnitId(''); setDepartmentId(''); setProgrammeId(''); }}>
              {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} — {school.name}</option>)}
            </select>
          </label>
          <form className="inline-form academic-directory-form" onSubmit={addUnit}>
            <input className="input" placeholder="Faculty or school name" value={unitForm.name} onChange={(event) => setUnitForm({ ...unitForm, name: event.target.value })} required />
            <select className="input" aria-label="Unit type" value={unitForm.unit_type} onChange={(event) => setUnitForm({ ...unitForm, unit_type: event.target.value })}>
              <option value="faculty">Faculty</option><option value="school">School</option>
            </select>
            <button className="btn btn-primary" disabled={busy || !schoolId}>Add unit</button>
          </form>
          {units === null ? <p role="status">Loading faculties and schools...</p> : units.length === 0 ? <Empty>No faculties or schools have been added for this institution.</Empty> : (
            <Table head={['Faculty / school', 'Type', 'Status']}>
              {units.map((unit) => <tr key={unit.id}>
                <td><button className="linkbtn" type="button" onClick={() => { setError(''); setUnitId(unit.id); setDepartmentId(''); setProgrammeId(''); }}>{unit.name}</button></td>
                <td>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'}</td>
                <td>{unit.active ? 'Active' : 'Inactive'}</td>
              </tr>)}
            </Table>
          )}
          {selectedUnit && (
            <>
              <h3>{selectedUnit.name} departments</h3>
              <form className="inline-form directory-entry-form" onSubmit={addDepartment}>
                <input className="input" placeholder="Department name" value={departmentName} onChange={(event) => setDepartmentName(event.target.value)} required />
                <button className="btn btn-primary" disabled={busy}>Add department</button>
              </form>
              {departments === null ? <p role="status">Loading departments...</p> : departments.length === 0 ? <Empty>No departments have been added under this unit.</Empty> : (
                <ul className="rows">{departments.map((department) => <li key={department.id}><button className="linkbtn" type="button" onClick={() => { setDepartmentId(department.id); setProgrammeId(''); }}>{department.name}</button></li>)}</ul>
              )}
            </>
          )}
          {selectedDepartment && (
            <>
              <h3>{selectedDepartment.name} programmes</h3>
              <form className="inline-form directory-entry-form" onSubmit={addProgramme}>
                <input className="input" placeholder="Programme name" value={programmeName} onChange={(event) => setProgrammeName(event.target.value)} required />
                <button className="btn btn-primary" disabled={busy}>Add programme</button>
              </form>
              {programmes === null ? <p role="status">Loading programmes...</p> : programmes.length === 0 ? <Empty>No programmes have been added under this department.</Empty> : (
                <ul className="rows">{programmes.map((programme) => <li key={programme.id}><button className="linkbtn" type="button" onClick={() => setProgrammeId(programme.id)}>{programme.name}</button></li>)}</ul>
              )}
            </>
          )}
          {selectedProgramme && (
            <>
              <h3>{selectedProgramme.name} classes / cohorts</h3>
              <form className="inline-form directory-entry-form" onSubmit={addCohort}>
                <input className="input" placeholder="Class / cohort, e.g. ND II · 2026/27" value={cohortName} onChange={(event) => setCohortName(event.target.value)} required />
                <button className="btn btn-primary" disabled={busy}>Add class / cohort</button>
              </form>
              {cohorts === null ? <p role="status">Loading classes and cohorts...</p> : cohorts.length === 0 ? <Empty>No classes or cohorts have been added under this programme.</Empty> : (
                <ul className="rows">{cohorts.map((cohort) => <li key={cohort.id}>{cohort.name}</li>)}</ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function Classes() {
  const [rows, setRows] = useState(null);
  useEffect(() => { rpc('admin_course_stats').then(setRows); }, []);
  if (!rows) return <p>Loading...</p>;
  if (!rows.length) return <Empty>No course payments yet. Counts appear once students pay for course items.</Empty>;
  return (<><p className="note">How many different students paid for each course and target cohort. Numbers only, no names.</p>
    <Table head={['School', 'Course', 'Programme', 'Class / cohort', 'Students who paid']}>{rows.map((r, i) => (<tr key={i}><td>{r.school}</td><td><b>{r.code}</b><br /><small>{r.title}</small></td><td>{r.programme || 'Not set'}</td><td>{r.cohort || 'Not set'}</td><td>{r.payers}</td></tr>))}</Table></>);
}

function Payments() {
  const [log, setLog] = useState(null); const [flagged, setFlagged] = useState([]); const [held, setHeld] = useState([]); const [confirm, setConfirm] = useState('');
  const load = useCallback(() => {
    sb.from('payments').select('tx_code,payer_id,payee_id,provider,total_kobo,fee_kobo,seconds_on_gateway,paid_at').eq('status', 'success').order('paid_at', { ascending: false }).limit(50).then(({ data }) => setLog(data || []));
    sb.from('payments').select('tx_code,status,flag,payer_id,total_kobo,provider').not('flag', 'is', null).then(({ data }) => setFlagged(data || []));
    rpc('admin_held').then(setHeld);
  }, []);
  useEffect(() => { load(); }, [load]);
  const settle = async (id) => { await rpc('mark_held_settled', { p_payee: id }); setConfirm(''); load(); };
  const FLAG = { amount_mismatch: 'Amount did not match', duplicate_payment_needs_refund: 'Paid twice, refund needed' };
  return (
    <>
      <h2>Flagged payments</h2>
      {flagged.length === 0 ? <Empty>Nothing flagged.</Empty> : <Table head={['Transaction', 'Reason', 'Method', 'Amount', 'Payer ID']}>{flagged.map((p) => <tr key={p.tx_code}><td className="mono">{p.tx_code}</td><td>{FLAG[p.flag] || p.flag}</td><td>{p.provider}</td><td className="currency">{naira(p.total_kobo)}</td><td className="mono">{p.payer_id}</td></tr>)}</Table>}
      <h2>OPay money waiting to be paid out</h2>
      {held.length === 0 ? <Empty>Nothing waiting.</Empty> : <Table head={['Collector ID', 'Payments', 'You owe them', '']}>{held.map((h) => (
        <tr key={h.payee_id}><td className="mono">{h.payee_id}</td><td>{h.payments}</td><td><b className="currency">{naira(h.owed_kobo)}</b></td>
          <td>{confirm === h.payee_id ? <><button className="btn btn-primary btn-sm" onClick={() => settle(h.payee_id)}>Yes, I paid them</button> <button className="linkbtn" onClick={() => setConfirm('')}>Cancel</button></> : <button className="btn btn-ghost btn-sm" onClick={() => setConfirm(h.payee_id)}>Mark as paid out</button>}</td></tr>))}</Table>}
      <h2>Latest payments</h2>
      {log === null ? <p>Loading...</p> : log.length === 0 ? <Empty>No payments yet.</Empty> : <Table head={['Transaction', 'Paid', 'Payer ID', 'Paid to (ID)', 'Method', 'Amount', 'Fee', 'Seconds on page']}>{log.map((p) => (
        <tr key={p.tx_code}><td className="mono">{p.tx_code}</td><td>{when(p.paid_at)}</td><td className="mono">{p.payer_id}</td><td className="mono">{p.payee_id}</td><td>{p.provider}</td><td className="currency">{naira(p.total_kobo)}</td><td className="currency">{naira(p.fee_kobo)}</td><td>{p.seconds_on_gateway ?? '-'}</td></tr>))}</Table>}
    </>
  );
}

function Fees() {
  const [fee, setFee] = useState(null); const [pct, setPct] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { sb.from('platform_settings').select('value').eq('key', 'fee').single().then(({ data }) => { setFee(data.value); setPct(String(data.value.percent_bps / 100)); }); }, []);
  const save = async (next, note) => {
    setMsg('');
    const { error } = await sb.from('platform_settings').update({ value: next, updated_at: new Date().toISOString() }).eq('key', 'fee');
    if (error) setMsg('Could not save. The rate must be between 0% and 5%.'); else { setFee(next); setMsg(note); }
  };
  if (!fee) return <p>Loading...</p>;
  const bps = Math.round(parseFloat(pct || '0') * 100);
  return (
    <div className="panel feebox">
      <div className="switch-row"><div><h3>Swint' fee</h3><p>{fee.enabled ? `Charging ${fee.percent_bps / 100}% on every payment.` : 'Switched off. Students are not charged a Swint\' fee.'}</p></div>
        <button role="switch" aria-checked={fee.enabled} className={'fee-toggle' + (fee.enabled ? ' on' : '')} onClick={() => save({ ...fee, enabled: !fee.enabled }, fee.enabled ? 'Fee switched off for new payments.' : 'Fee switched on for new payments.')}><span className="knob" /><span className="sr">Charge the Swint' fee</span></button></div>
      <div className="form-grid">
        <label className="field"><span>Fee rate (%)</span><input className="input" type="number" min="0" max="5" step="0.1" value={pct} onChange={(e) => setPct(e.target.value)} /></label>
        <label className="field"><span>Who pays the fee</span><select className="input" value={fee.bearer} onChange={(e) => setFee({ ...fee, bearer: e.target.value })}><option value="payer">The student, on top of the price</option><option value="payee">The collector, taken from what they receive</option></select></label>
      </div>
      <p className="note">Example: on a ₦10,000 item the fee is <span className="currency">{naira(Math.round((10000 * 100 * bps) / 10000))}</span>. A new rate applies to payments started from now on. Past payments keep the fee they were charged.</p>
      <div><button className="btn btn-primary" onClick={() => save({ ...fee, percent_bps: bps }, 'Fee settings saved.')}>Save rate and payer</button></div>
      {msg && <p className="ok" role="status">{msg}</p>}
    </div>
  );
}

function PaymentMethods() {
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle()
      .then(({ data, error: loadError }) => {
        if (loadError || !data) setError(`Could not load payment methods${loadError ? `: ${loadError.message}` : '. Apply migration 016 first.'}`);
        else setSettings(data.value);
      });
  }, []);

  const toggleOpay = async () => {
    const next = { ...settings, opay_enabled: !settings.opay_enabled };
    setBusy(true);
    setError('');
    setMessage('');
    const { data, error: saveError } = await sb.from('platform_settings').update({
      value: next,
      updated_at: new Date().toISOString(),
    }).eq('key', 'payments').select('value').single();
    if (saveError) setError(`Could not update OPay availability: ${saveError.message}`);
    else {
      setSettings(data.value);
      setMessage(next.opay_enabled
        ? 'OPay is enabled for new payment checkouts.'
        : 'OPay is disabled for new payment checkouts. Existing payment attempts can still settle.');
    }
    setBusy(false);
  };

  return (
    <div className="panel feebox">
      <div className="switch-row">
        <div>
          <h3>Paystack</h3>
          <p>Available for new payments. Paystack subaccounts route each payment to the selected collector.</p>
        </div>
        <img className="provider-logo-small" src="/bank-logos/paystack.svg" alt="Paystack" />
      </div>
      <div className="switch-row">
        <div>
          <h3>OPay</h3>
          <p>{settings?.opay_enabled ? 'Enabled for new payment checkouts.' : 'Disabled for new payment checkouts.'} Existing attempts and callbacks can still settle.</p>
        </div>
        <button type="button" role="switch" aria-label="Enable OPay payments" aria-checked={settings?.opay_enabled === true}
          className={'fee-toggle' + (settings?.opay_enabled ? ' on' : '')} onClick={toggleOpay} disabled={busy || !settings}>
          <span className="knob" />
        </button>
      </div>
      <p className="note">Turning OPay off prevents students from starting OPay checkouts, even for items that previously accepted it. You can turn it back on here at any time.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
    </div>
  );
}

function SiteSettings() {
  const { settings, settingsReady, settingsError, saveSettings } = useSiteSettings();
  const [form, setForm] = useState(settings);
  const [bankText, setBankText] = useState(settings.banks.join('\n'));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [testimonials, setTestimonials] = useState(null);
  const [testimonialError, setTestimonialError] = useState('');
  const [testimonialMessage, setTestimonialMessage] = useState('');
  const [story, setStory] = useState({ quote: '', display_name: '', role: 'Student', institution: '', consent_confirmed: false });

  useEffect(() => {
    setForm(settings);
    setBankText(settings.banks.join('\n'));
  }, [settings]);

  const loadTestimonials = useCallback(() => {
    sb.from('site_testimonials').select('id,quote,display_name,role,institution,consent_confirmed,published')
      .order('created_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (loadError) {
          setTestimonialError(`Could not load testimonials: ${loadError.message}`);
          setTestimonials([]);
        } else {
          setTestimonialError('');
          setTestimonials(data || []);
        }
      })
      .catch((loadError) => {
        setTestimonialError(`Could not load testimonials: ${loadError.message}`);
        setTestimonials([]);
      });
  }, []);

  useEffect(() => { loadTestimonials(); }, [loadTestimonials]);

  const updateSocial = (key, value) => setForm((current) => ({ ...current, socials: { ...current.socials, [key]: value } }));
  const uploadIllustration = async (slot, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Illustrations must be JPG, PNG or WebP images.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Illustrations must be 5 MB or smaller.');
      return;
    }
    setError('');
    setMessage('');
    setUploading(slot);
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const path = `site-illustrations/${slot}/${crypto.randomUUID()}.${extension}`;
    let uploaded = false;
    try {
      const { error: uploadError } = await sb.storage.from('site-assets').upload(path, file, {
        contentType: file.type,
        cacheControl: '3600',
      });
      if (uploadError) throw uploadError;
      uploaded = true;
      const url = sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
      const next = {
        ...form,
        illustrations: { ...form.illustrations, [slot]: url },
      };
      await saveSettings(next);
      setForm(next);
      const labels = {
        landing: 'Landing page',
        auth: 'Sign-in',
        registration: 'Registration',
        courseRepInvite: 'Course-rep invitation',
      };
      setMessage(`${labels[slot]} illustration uploaded and saved.`);
    } catch (uploadError) {
      let cleanupWarning = '';
      if (uploaded) {
        try {
          const { error: cleanupError } = await sb.storage.from('site-assets').remove([path]);
          if (cleanupError) {
            console.error('Could not clean up an unused illustration upload:', cleanupError);
            cleanupWarning = ' The unused upload could not be removed.';
          }
        } catch (cleanupError) {
          console.error('Could not clean up an unused illustration upload:', cleanupError);
          cleanupWarning = ' The unused upload could not be removed.';
        }
      }
      setError(`Could not upload illustration: ${uploadError.message}.${cleanupWarning}`);
    } finally {
      setUploading('');
    }
  };
  const uploadFavicon = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Favicons must be JPG, PNG or WebP images.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Favicons must be 5 MB or smaller.');
      return;
    }
    setError('');
    setMessage('');
    setUploading('favicon');
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const path = `site-favicon/${crypto.randomUUID()}.${extension}`;
    let uploaded = false;
    try {
      const { error: uploadError } = await sb.storage.from('site-assets').upload(path, file, {
        contentType: file.type,
        cacheControl: '3600',
      });
      if (uploadError) throw uploadError;
      uploaded = true;
      const url = sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
      const next = { ...form, faviconUrl: url };
      await saveSettings(next);
      setForm(next);
      setMessage('Site favicon uploaded and saved. It will update in visitors’ browser tabs.');
    } catch (uploadError) {
      let cleanupWarning = '';
      if (uploaded) {
        try {
          const { error: cleanupError } = await sb.storage.from('site-assets').remove([path]);
          if (cleanupError) {
            console.error('Could not clean up an unused favicon upload:', cleanupError);
            cleanupWarning = ' The unused upload could not be removed.';
          }
        } catch (cleanupError) {
          console.error('Could not clean up an unused favicon upload:', cleanupError);
          cleanupWarning = ' The unused upload could not be removed.';
        }
      }
      setError(`Could not upload favicon: ${uploadError.message}.${cleanupWarning}`);
    } finally {
      setUploading('');
    }
  };
  const resetFavicon = async () => {
    setError('');
    setMessage('');
    setUploading('favicon');
    try {
      const next = { ...form, faviconUrl: DEFAULT_SITE_SETTINGS.faviconUrl };
      await saveSettings(next);
      setForm(next);
      setMessage('The default Swint favicon has been restored.');
    } catch (resetError) {
      setError(`Could not restore the default favicon: ${resetError.message}`);
    } finally {
      setUploading('');
    }
  };
  const save = async (event) => {
    event.preventDefault();
    setMessage('');
    setError('');
    const banks = [...new Set(bankText.split(/[\n,]/).map((name) => name.trim()).filter(Boolean))];
    if (banks.length < 4 || banks.length > 36) {
      setError('Enter between 4 and 36 marquee brand names.');
      return;
    }
    if (form.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.supportEmail.trim())) {
      setError('Enter a valid support email or leave it blank.');
      return;
    }
    const whatsapp = form.whatsapp.replace(/\D/g, '');
    if (form.whatsapp.trim() && whatsapp.length < 10) {
      setError('Enter a WhatsApp number with its country code or leave it blank.');
      return;
    }
    for (const [platform, url] of Object.entries(form.socials)) {
      if (!url) continue;
      try {
        if (new URL(url).protocol !== 'https:') throw new Error();
      } catch {
        setError(`${platform} must be a complete HTTPS profile URL.`);
        return;
      }
    }
    setSaving(true);
    try {
      await saveSettings({ ...form, supportEmail: form.supportEmail.trim(), whatsapp, banks });
      setMessage('Site settings saved and applied across the site.');
    } catch (saveError) {
      setError(`Could not save site settings: ${saveError.message}`);
    } finally {
      setSaving(false);
    }
  };

  const addTestimonial = async (event) => {
    event.preventDefault();
    setTestimonialError('');
    setTestimonialMessage('');
    if (!story.consent_confirmed) {
      setTestimonialError('Confirm that you have permission to publish this quote.');
      return;
    }
    try {
      const { error: insertError } = await sb.from('site_testimonials').insert({
        ...story,
        quote: story.quote.trim(),
        display_name: story.display_name.trim(),
        role: story.role.trim(),
        institution: story.institution.trim(),
        published: false,
        sort_order: testimonials?.length || 0,
      });
      if (insertError) {
        setTestimonialError(`Could not add testimonial: ${insertError.message}`);
        return;
      }
    } catch (insertError) {
      setTestimonialError(`Could not add testimonial: ${insertError.message || 'Check your connection and try again.'}`);
      return;
    }
    setStory({ quote: '', display_name: '', role: 'Student', institution: '', consent_confirmed: false });
    setTestimonialMessage('Testimonial saved as a draft. Publish it when it is ready.');
    loadTestimonials();
  };

  const toggleTestimonial = async (row) => {
    setTestimonialError('');
    if (!row.consent_confirmed) {
      setTestimonialError('This quote cannot be published without confirmed permission.');
      return;
    }
    try {
      const { error: updateError } = await sb.from('site_testimonials').update({ published: !row.published }).eq('id', row.id);
      if (updateError) setTestimonialError(`Could not update testimonial: ${updateError.message}`);
      else loadTestimonials();
    } catch (updateError) {
      setTestimonialError(`Could not update testimonial: ${updateError.message || 'Check your connection and try again.'}`);
    }
  };

  const deleteTestimonial = async (id) => {
    setTestimonialError('');
    try {
      const { error: deleteError } = await sb.from('site_testimonials').delete().eq('id', id);
      if (deleteError) setTestimonialError(`Could not delete testimonial: ${deleteError.message}`);
      else loadTestimonials();
    } catch (deleteError) {
      setTestimonialError(`Could not delete testimonial: ${deleteError.message || 'Check your connection and try again.'}`);
    }
  };

  return (
    <div className="site-settings">
      <section className="panel">
        <h2>Global site appearance and content</h2>
        <p className="note">Changes apply to every visitor. Payment secrets stay in Supabase Edge Function secrets and are never editable here.</p>
        {(settingsError || !settingsReady) && <p className={settingsError ? 'error' : 'note'} role={settingsError ? 'alert' : 'status'}>{settingsError || 'Loading saved site settings...'}</p>}
        <form className="stack site-settings-form" onSubmit={save}>
          <label className="field"><span>Site theme</span>
            <select className="input" value={form.theme} onChange={(event) => setForm({ ...form, theme: event.target.value })}>
              {THEMES.map((theme) => <option key={theme.id} value={theme.id}>{theme.name} — {theme.heading} / {theme.body}</option>)}
            </select>
            <span className="theme-swatches" aria-label="Theme color preview">
              {THEMES.find((theme) => theme.id === form.theme)?.colors.map((color) => <i key={color} style={{ backgroundColor: color }} />)}
            </span>
          </label>
          <label className="field"><span>Landing headline</span><input className="input" value={form.heroTitle} maxLength={140} onChange={(event) => setForm({ ...form, heroTitle: event.target.value })} required /></label>
          <label className="field"><span>Landing introduction</span><textarea className="input area" rows="3" value={form.heroLead} maxLength={360} onChange={(event) => setForm({ ...form, heroLead: event.target.value })} required /></label>
          <label className="field"><span>Footer description</span><textarea className="input area" rows="2" value={form.footerBlurb} maxLength={240} onChange={(event) => setForm({ ...form, footerBlurb: event.target.value })} required /></label>
          <div className="field">
            <span>Seasonal site favicon</span>
            <img className="admin-favicon-preview" src={form.faviconUrl} alt="Current site favicon" />
            <div className="favicon-actions">
              <FilePicker
                accept="image/jpeg,image/png,image/webp"
                onChange={uploadFavicon}
                selectedFiles={[]}
                buttonLabel={uploading === 'favicon' ? 'Uploading...' : 'Choose favicon'}
                disabled={!settingsReady || Boolean(uploading)}
              />
              <button className="btn btn-ghost btn-sm" type="button" onClick={resetFavicon} disabled={!settingsReady || Boolean(uploading)}>Use default</button>
            </div>
            <small className="note">Square JPG, PNG or WebP; maximum 5 MB. Uploading updates browser tabs. Installed PWA icons use the install-time icon.</small>
          </div>
          <div className="form-grid">
            {[
              ['landing', 'Landing page illustration'],
              ['auth', 'Sign-in illustration'],
              ['registration', 'Registration illustration'],
              ['courseRepInvite', 'Course-rep invitation illustration'],
            ].map(([slot, label]) => (
              <div className="field" key={slot}>
                <span>{label}</span>
                <img className="admin-illustration-preview" src={form.illustrations[slot]} alt={`Current ${label.toLowerCase()}`} />
                <FilePicker
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => uploadIllustration(slot, event)}
                  selectedFiles={[]}
                  buttonLabel={uploading === slot ? 'Uploading...' : 'Choose image'}
                  disabled={!settingsReady || Boolean(uploading)}
                />
                <small className="note">JPG, PNG or WebP; maximum 5 MB. Uploading applies it to the whole site.</small>
              </div>
            ))}
          </div>
          <div className="form-grid">
            <label className="field"><span>Public support email</span><input className="input" type="email" value={form.supportEmail} onChange={(event) => setForm({ ...form, supportEmail: event.target.value })} /></label>
            <label className="field"><span>WhatsApp number (with country code)</span><input className="input" type="tel" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} /></label>
          </div>
          <div className="form-grid">
            {['x', 'instagram', 'facebook', 'github'].map((platform) => (
              <label className="field" key={platform}><span>{platform} profile URL</span><input className="input" type="url" placeholder="Leave blank until the account is ready" value={form.socials[platform]} onChange={(event) => updateSocial(platform, event.target.value)} /></label>
            ))}
          </div>
          <label className="field"><span>Marquee brands and logos (one name per line)</span><textarea className="input area" rows="4" value={bankText} onChange={(event) => setBankText(event.target.value)} /><small className="note">The same lineup appears on both rows; the second row moves in the opposite direction. Repeated names are removed when saved.</small></label>
          <label className="checks"><input type="checkbox" checked={form.banksEnabled} onChange={(event) => setForm({ ...form, banksEnabled: event.target.checked })} /><span>Show the two moving bank and partner-brand rows</span></label>
          <label className="checks"><input type="checkbox" checked={form.dashboardReceiptBackground} onChange={(event) => setForm({ ...form, dashboardReceiptBackground: event.target.checked })} /><span>Use the receipt background on all dashboards</span></label>
          <small className="note">Applies to student, lecturer and Super Admin dashboards. Save site settings to apply the change.</small>
          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="ok" role="status">{message}</p>}
          <button className="btn btn-primary" disabled={saving || !settingsReady}>{saving ? 'Saving...' : 'Save site settings'}</button>
        </form>
      </section>

      <section className="panel">
        <h2>Campus testimonials</h2>
        <p className="note">Add real quotes only. New entries stay unpublished until you choose to publish them.</p>
        <form className="stack testimonial-admin-form" onSubmit={addTestimonial}>
          <label className="field"><span>Quote</span><textarea className="input area" rows="3" value={story.quote} maxLength={800} onChange={(event) => setStory({ ...story, quote: event.target.value })} required /></label>
          <div className="form-grid">
            <label className="field"><span>Name to display</span><input className="input" value={story.display_name} maxLength={100} onChange={(event) => setStory({ ...story, display_name: event.target.value })} required /></label>
            <label className="field"><span>Role</span><input className="input" value={story.role} maxLength={100} onChange={(event) => setStory({ ...story, role: event.target.value })} required /></label>
            <label className="field wide"><span>Institution</span><input className="input" value={story.institution} maxLength={160} onChange={(event) => setStory({ ...story, institution: event.target.value })} required /></label>
          </div>
          <label className="checks"><input type="checkbox" checked={story.consent_confirmed} onChange={(event) => setStory({ ...story, consent_confirmed: event.target.checked })} /><span>I have permission to publish this quote with the name and details above.</span></label>
          <button className="btn btn-primary" type="submit">Add testimonial draft</button>
        </form>
        {testimonialError && <p className="error" role="alert">{testimonialError}</p>}
        {testimonialMessage && <p className="ok" role="status">{testimonialMessage}</p>}
        {testimonials === null ? <p>Loading testimonials...</p> : testimonials.length === 0 ? <Empty>No testimonials yet.</Empty> : (
          <ul className="rows testimonial-admin-list">
            {testimonials.map((row) => (
              <li key={row.id}>
                <div><b>{row.display_name} · {row.role}</b><span>{row.institution}</span><span>{row.quote}</span></div>
                <div className="testimonial-admin-actions">
                  <button className={'btn btn-sm ' + (row.published ? 'btn-primary' : 'btn-ghost')} disabled={!row.consent_confirmed} onClick={() => toggleTestimonial(row)}>{row.published ? 'Unpublish' : 'Publish'}</button>
                  <button className="linkbtn" onClick={() => deleteTestimonial(row.id)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function UserManagement() {
  const [people, setPeople] = useState(null);
  const [schools, setSchools] = useState([]);
  const [schoolChoices, setSchoolChoices] = useState({});
  const [archiveChoices, setArchiveChoices] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setError('');
    const [peopleResult, schoolResult] = await Promise.all([
      sb.from('profiles').select('id,full_name,email,role,approved,disabled_at,school_id,school:schools(short_name,name)')
        .in('role', ['student', 'lecturer']).order('full_name'),
      sb.from('schools').select('id,short_name,name').eq('active', true).order('short_name'),
    ]);
    if (peopleResult.error || schoolResult.error) {
      const loadError = peopleResult.error || schoolResult.error;
      console.error('Could not load account administration:', loadError);
      setError(`Could not load accounts: ${loadError.message}`);
      setPeople([]);
      return;
    }
    const rows = peopleResult.data || [];
    setPeople(rows);
    setSchools(schoolResult.data || []);
    setSchoolChoices(Object.fromEntries(rows.filter((row) => row.role === 'lecturer').map((row) => [row.id, row.school_id])));
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleAccount = async (person) => {
    const enabled = Boolean(person.disabled_at);
    setBusy(person.id);
    setError('');
    setMessage('');
    try {
      await rpc('admin_set_account_enabled', { p_profile_id: person.id, p_enabled: enabled });
      setMessage(`${person.full_name}'s account is ${enabled ? 'enabled' : 'disabled'}.`);
      await load();
    } catch (actionError) {
      setError(`Could not ${enabled ? 'enable' : 'disable'} the account: ${actionError.message}`);
    } finally {
      setBusy('');
    }
  };

  const moveLecturer = async (person) => {
    const schoolId = schoolChoices[person.id];
    if (!schoolId || schoolId === person.school_id) {
      setError('Choose a different institution before transferring this lecturer.');
      return;
    }
    setBusy(person.id);
    setError('');
    setMessage('');
    try {
      await rpc('admin_change_lecturer_school', {
        p_profile_id: person.id,
        p_school_id: schoolId,
        p_archive_items: Boolean(archiveChoices[person.id]),
      });
      setMessage(`${person.full_name}'s institution was updated. Their faculty/school and department were cleared; ask them to select the correct entries in Account. ${archiveChoices[person.id] ? 'Their unarchived items were archived.' : 'Their existing items remain active at the previous institution.'}`);
      await load();
    } catch (actionError) {
      setError(`Could not change the lecturer's institution: ${actionError.message}`);
    } finally {
      setBusy('');
    }
  };

  const permanentlyDeleteAccount = async (person) => {
    const confirmed = window.confirm(
      `Permanently remove ${person.full_name} (${person.email}) and their linked Swint courses, items, payout details, and payment history from Supabase? This cannot be undone. Delete their Firebase Authentication account separately before continuing.`,
    );
    if (!confirmed) return;
    setError('');
    setMessage('');
    setBusy(person.id);
    try {
      await invokeFunction('admin-delete-account', { profile_id: person.id });
      setMessage(`${person.full_name}'s profile and linked Swint data were permanently deleted from Supabase. Firebase Authentication is managed separately.`);
      await load();
    } catch (deleteError) {
      try {
        await load();
      } catch (refreshError) {
        console.error('Could not refresh account state after a failed deletion:', refreshError);
      }
      setError(`Could not permanently delete the account: ${deleteError.message}`);
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="panel">
      <h2>Student and lecturer accounts</h2>
      <p className="note">Disabling blocks new sessions while retaining data. Permanent deletion removes the Supabase profile, payout details, linked courses, items, photos, and Swint payment records. Delete the user's Firebase Authentication account separately. Deletion is blocked while payments are pending or flagged, or an OPay payout is unpaid. It does not reverse payments or erase records held by payment providers.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {people === null ? <p role="status">Loading accounts...</p> : people.length === 0 ? <Empty>No student or lecturer accounts were found.</Empty> : (
        <Table head={['Person', 'Institution', 'Access', 'Lecturer institution management', 'Permanent deletion']}>
          {people.map((person) => (
            <tr key={person.id}>
              <td><b>{person.full_name}</b><br /><small>{person.email}</small><br /><small>{person.role}{person.role === 'lecturer' && !person.approved ? ' · awaiting approval' : ''}</small></td>
              <td>{person.school?.short_name || 'No institution'}<br /><small>{person.school?.name}</small></td>
              <td><button className={`btn btn-sm ${person.disabled_at ? 'btn-ghost' : 'btn-primary'}`} disabled={busy === person.id} onClick={() => toggleAccount(person)}>{person.disabled_at ? 'Enable access' : 'Disable access'}</button></td>
              <td>{person.role !== 'lecturer' ? '—' : (
                <div className="stack">
                  <select className="input" aria-label={`Institution for ${person.full_name}`} value={schoolChoices[person.id] || ''} onChange={(event) => setSchoolChoices({ ...schoolChoices, [person.id]: event.target.value })}>
                    {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} — {school.name}</option>)}
                  </select>
                  <label className="checks"><input type="checkbox" checked={Boolean(archiveChoices[person.id])} onChange={(event) => setArchiveChoices({ ...archiveChoices, [person.id]: event.target.checked })} /><span>Archive their active items at the old institution</span></label>
                  <button className="btn btn-ghost btn-sm" disabled={busy === person.id || !schoolChoices[person.id] || schoolChoices[person.id] === person.school_id} onClick={() => moveLecturer(person)}>Update institution</button>
                </div>
              )}</td>
              <td><button className="btn btn-ghost btn-sm danger-button" disabled={Boolean(busy)} onClick={() => permanentlyDeleteAccount(person)}>{busy === person.id ? 'Deleting...' : 'Permanently delete'}</button></td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}

function itemImagePath(url) {
  try {
    const path = new URL(url).pathname;
    const prefix = '/storage/v1/object/public/item-images/';
    return path.startsWith(prefix) ? decodeURIComponent(path.slice(prefix.length)) : null;
  } catch {
    return null;
  }
}

function ArchivedItems() {
  const [items, setItems] = useState(null);
  const [paymentCounts, setPaymentCounts] = useState({});
  const [paymentCheckReady, setPaymentCheckReady] = useState(false);
  const [confirmItem, setConfirmItem] = useState(null);
  const [answers, setAnswers] = useState({ title: '', id: '', phrase: '' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setPaymentCheckReady(false);
    const { data, error: loadError } = await sb.from('items')
      .select('id,title,created_by,school_id,archived_at,image_urls')
      .not('archived_at', 'is', null)
      .order('archived_at', { ascending: false });
    if (loadError) {
      console.error('Could not load archived items:', loadError);
      setError(`Could not load archived items: ${loadError.message}`);
      setItems([]);
      return;
    }
    const rows = data || [];
    setItems(rows);
    if (!rows.length) {
      setPaymentCounts({});
      setPaymentCheckReady(true);
      return;
    }
    setPaymentCheckReady(false);
    const { data: payments, error: paymentError } = await sb.from('payments')
      .select('item_id').in('item_id', rows.map((row) => row.id));
    if (paymentError) {
      console.error('Could not check archived-item payment history:', paymentError);
      setError(`Could not check payment history: ${paymentError.message}`);
      return;
    }
    setPaymentCounts((payments || []).reduce((counts, payment) => {
      counts[payment.item_id] = (counts[payment.item_id] || 0) + 1;
      return counts;
    }, {}));
    setPaymentCheckReady(true);
  }, []);

  useEffect(() => { load(); }, [load]);

  const beginDelete = (item) => {
    setError('');
    setMessage('');
    setAnswers({ title: '', id: '', phrase: '' });
    setConfirmItem(item);
  };

  const deleteArchivedItem = async (event) => {
    event.preventDefault();
    if (!confirmItem) return;
    if (!paymentCheckReady) {
      setError('Wait until payment history has been checked before deleting.');
      return;
    }
    if (paymentCounts[confirmItem.id]) {
      setError('This item has payment history and cannot be permanently deleted.');
      return;
    }
    if (answers.title !== confirmItem.title || answers.id !== confirmItem.id || answers.phrase !== 'DELETE PERMANENTLY') {
      setError('All three answers must match the requested confirmation values.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await rpc('admin_permanently_delete_archived_item', {
        p_item_id: confirmItem.id,
        p_confirmation: 'DELETE PERMANENTLY',
      });
      const paths = (confirmItem.image_urls || []).map(itemImagePath).filter(Boolean);
      let cleanupMessage = '';
      if (paths.length) {
        const { error: storageError } = await sb.storage.from('item-images').remove(paths);
        if (storageError) {
          console.error('Item was deleted but its stored images could not be removed:', storageError);
          cleanupMessage = ' The item was deleted, but image cleanup failed; review Storage manually.';
        }
      }
      setConfirmItem(null);
      setMessage(`Archived item permanently deleted.${cleanupMessage}`);
      await load();
    } catch (deleteError) {
      setError(`Could not permanently delete the archived item: ${deleteError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>Archived items</h2>
      <p className="note">Items with payment history are retained so receipts remain valid. Only archived items with no payments can be permanently deleted.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {items === null ? <p role="status">Loading archived items...</p> : items.length === 0 ? <Empty>No archived items.</Empty> : (
        <Table head={['Item', 'Owner ID', 'Archived', 'Payments', '']}>
          {items.map((item) => (
            <tr key={item.id}>
              <td><b>{item.title}</b><br /><small className="mono">{item.id}</small></td>
              <td className="mono">{item.created_by}</td>
              <td>{when(item.archived_at)}</td>
              <td>{paymentCounts[item.id] || 0}</td>
              <td><button className="btn btn-ghost btn-sm danger-button" disabled={!paymentCheckReady || Boolean(paymentCounts[item.id])} onClick={() => beginDelete(item)}>Permanently delete</button></td>
            </tr>
          ))}
        </Table>
      )}
      {confirmItem && (
        <form className="panel danger-zone" onSubmit={deleteArchivedItem}>
          <h3>Confirm permanent deletion</h3>
          <p>This cannot be undone. An item with payment history cannot be deleted.</p>
          <div className="delete-steps">
            <label><span>1. Enter the exact item title: <b>{confirmItem.title}</b></span><input className="input" value={answers.title} onChange={(event) => setAnswers({ ...answers, title: event.target.value })} required /></label>
            <label><span>2. Enter the item's ID: <b className="mono">{confirmItem.id}</b></span><input className="input mono" value={answers.id} onChange={(event) => setAnswers({ ...answers, id: event.target.value })} required /></label>
            <label><span>3. Type DELETE PERMANENTLY</span><input className="input" value={answers.phrase} onChange={(event) => setAnswers({ ...answers, phrase: event.target.value })} required /></label>
          </div>
          <button className="btn btn-primary danger-button" disabled={busy || !paymentCheckReady || Boolean(paymentCounts[confirmItem.id])}>{busy ? 'Deleting...' : 'Confirm permanent deletion'}</button>{' '}
          <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setConfirmItem(null)}>Cancel</button>
        </form>
      )}
    </section>
  );
}

function ActivityCleanup() {
  const [since, setSince] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const wipe = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const start = new Date(since);
    if (!since || Number.isNaN(start.getTime())) {
      setError('Choose a valid start date and time.');
      return;
    }
    if (start > new Date()) {
      setError('The start time cannot be in the future.');
      return;
    }
    const startLabel = start.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
    if (!window.confirm(`Permanently delete Swint activity created from ${startLabel} through now? Payment records will be removed from this database, but payments will not be reversed with providers. Accounts, institutions, academic directory entries, site settings and testimonials will be kept. This cannot be undone.`)) return;

    setBusy(true);
    try {
      const result = await invokeFunction('admin-wipe-activity', { since: start.toISOString() });
      const totals = [
        ['payments', result.payments_deleted],
        ['receipt links', result.receipt_shares_deleted],
        ['items', result.items_deleted],
        ['courses', result.courses_deleted],
        ['course reps', result.course_reps_deleted],
        ['invitations', result.invitations_deleted],
        ['enrollments', result.enrollments_deleted],
        ['support requests', result.support_requests_deleted],
      ].filter(([, count]) => Number(count) > 0).map(([label, count]) => `${count} ${label}`);
      const summary = totals.length ? totals.join(', ') : 'no matching activity records';
      const retained = Number(result.items_retained_for_payment_history) || 0;
      setMessage(`Cleanup complete (${summary}).${retained ? ` ${retained} item${retained === 1 ? '' : 's'} retained because older payment history still refers to them.` : ''}${result.image_cleanup_warning ? ` ${result.image_cleanup_warning}` : ''}`);
      setSince('');
    } catch (wipeError) {
      setError(`Could not clear activity: ${wipeError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel danger-zone activity-cleanup">
      <h2>Clear test activity</h2>
      <p>Choose a start date and time. Matching activity from that moment through now will be permanently removed from Supabase.</p>
      <p className="note">This removes payment records and receipt links, course items and courses without older payment history, course-rep assignments and invitations, course enrollments, and support requests. It keeps all user accounts, institutions, academic directory records, site settings, and testimonials. Pending or flagged payments and unpaid held payouts must be resolved first. It does not delete Firebase accounts, reverse payments, or erase provider records.</p>
      <form className="activity-cleanup-form" onSubmit={wipe}>
        <label className="field" htmlFor="activity-cleanup-since">
          <span>Delete activity created from</span>
          <input id="activity-cleanup-since" className="input" type="datetime-local" value={since} onChange={(event) => setSince(event.target.value)} required />
        </label>
        <button className="btn btn-primary danger-button" type="submit" disabled={busy || !since}>
          {busy ? 'Clearing activity...' : 'Clear activity through now'}
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
    </section>
  );
}

function Lecturers() {
  const [pending, setPending] = useState(null);
  const load = useCallback(() => sb.from('profiles').select('id,full_name,email,school:schools(short_name)').eq('role', 'lecturer').eq('approved', false).then(({ data }) => setPending(data || [])), []);
  useEffect(() => { load(); }, [load]);
  const approve = async (id) => { await sb.from('profiles').update({ approved: true }).eq('id', id); load(); };
  if (!pending) return <p>Loading...</p>;
  return pending.length === 0 ? <Empty>No lecturers are waiting for approval.</Empty> : (
    <ul className="rows">{pending.map((l) => (<li key={l.id}><div><b>{l.full_name}</b><span>{l.email} at {l.school?.short_name}</span></div><button className="btn btn-primary btn-sm" onClick={() => approve(l.id)}>Approve</button></li>))}</ul>);
}

const ADMIN_SECTIONS = [
  { key: 'Overview', label: 'Overview', icon: 'fa-chart-pie' },
  { key: 'Schools', label: 'Schools', icon: 'fa-university' },
  { key: 'Academic directory', label: 'Academic Directory', icon: 'fa-sitemap' },
  { key: 'Classes', label: 'Classes / Cohorts', icon: 'fa-users' },
  { key: 'Payments', label: 'Payments', icon: 'fa-credit-card' },
  { key: 'Fees', "label": "Swint' Fee", icon: 'fa-percentage' },
  { key: 'Payment methods', label: 'Payment Methods', icon: 'fa-wallet' },
  { key: 'Lecturers', label: 'Lecturer Approvals', icon: 'fa-user-check' },
  { key: 'People', label: 'People Management', icon: 'fa-users-gear' },
  { key: 'Archived items', label: 'Archived Items', icon: 'fa-folder-archive' },
  { key: 'Activity cleanup', label: 'Activity Cleanup', icon: 'fa-broom' },
  { key: 'Support', label: 'Support Inbox', icon: 'fa-message' },
  { key: 'Site settings', label: 'Site Settings', icon: 'fa-cog' },
];

export default function Admin() {
  const [tab, setTab] = useState('Overview');
  const [notification, setNotification] = useState(null);
  const views = {
    Overview,
    Schools,
    'Academic directory': AcademicDirectory,
    Classes,
    Payments,
    Fees,
    'Payment methods': PaymentMethods,
    Lecturers,
    People: UserManagement,
    'Archived items': ArchivedItems,
    'Activity cleanup': ActivityCleanup,
    Support: () => <SupportInbox adminMode />,
    'Site settings': SiteSettings,
  };
  const View = views[tab];

  const showNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 5000);
  };

  const menuItems = ADMIN_SECTIONS.map((section) => (
    <a
      key={section.key}
      href="#"
      className="menu-item"
      onClick={(e) => {
        e.preventDefault();
        setTab(section.key);
        showNotification('success', `Switched to ${section.label}`);
      }}
    >
      <i className={`fa-solid ${section.icon} menu-icon`} aria-hidden="true"></i>
      {section.label}
    </a>
  ));

  const hamburgerMenu = (
    <HamburgerMenu label="Super Admin menu" buttonText="Menu">
      <div className="hamburger-user">
        <b>Super Admin</b>
        <span>Platform administration</span>
      </div>
      <div className="menu-items">{menuItems}</div>
      <div className="menu-items" style={{ marginTop: '1rem', paddingTop: '.5rem', borderTop: '1px solid var(--line)' }}>
        <a href="/" className="menu-item" onClick={() => setTab('Overview')}>
          <i className="fa-solid fa-house menu-icon" aria-hidden="true"></i>
          Public site
        </a>
        <button type="button" className="menu-item" onClick={() => signOut(auth)}>
          <i className="fa-solid fa-sign-out menu-icon" aria-hidden="true"></i>
          Log out
        </button>
      </div>
    </HamburgerMenu>
  );

  return (
    <DashShell
      title="Super Admin"
      sub="The whole platform at a glance. Names stay in Supabase; this view works with IDs and counts."
      headerNavigation={hamburgerMenu}
      notification={notification}
    >
      <div className="admin-layout"><div className="admin-content"><View /></div></div>
    </DashShell>
  );
}