import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PillSelect from '../components/PillSelect.jsx';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { invokeFunction, sb } from '../supabase';
import { naira } from '../components/DashShell.jsx';
import { CollectionBars } from '../components/Charts.jsx';
import { DEFAULT_AMBIENT_AUDIO_VOLUME, DEFAULT_SITE_SETTINGS, MAX_AMBIENT_AUDIO_VOLUME, THEMES, useSiteSettings } from '../siteSettings.jsx';
import FilePicker from '../components/FilePicker.jsx';
import InstitutionAdminInvites from '../components/InstitutionAdminInvites.jsx';
import SuperAdminInvites from '../components/SuperAdminInvites.jsx';
import GeneralCourseRepInvites from '../components/GeneralCourseRepInvites';
import SupportInbox from '../components/SupportInbox.jsx';
import AdminChats from '../components/AdminChats.jsx';
import LocationSharingMenuItem from '../components/LocationSharingMenuItem.jsx';
import { profileDisplayName, useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import { downloadCsv } from '../lib/csv.js';
import { fetchAllPages } from '../lib/supabasePages.js';
import { PortalNavigationLoader, usePortalNavigation } from '../components/PortalNavigation.jsx';
import AlertsBell from '../components/AlertsBell.jsx';
import SupportAgentButton from '../components/SupportAgentButton.jsx';
import PaymentProviderLogo from '../components/PaymentProviderLogo.jsx';
import NairaIcon from '../components/NairaIcon.jsx';
import PortalAccountFooter from '../components/PortalAccountFooter.jsx';
import { AmbientAudioDashboardStatus } from '../components/AmbientAudioControls.jsx';
import PortalAccountDetails from '../components/PortalAccountDetails.jsx';
import { InstitutionFeeReviewCard } from '../components/InstitutionFeePolicy.jsx';
import SuperAdminQrGenerator from '../components/SuperAdminQrGenerator.jsx';
import ConfirmDialog, { useConfirmDialog } from '../components/ConfirmDialog.jsx';
import { sortAcademicProgression, STANDARD_POLYTECHNIC_COHORTS, STANDARD_UNIVERSITY_LEVELS } from '../lib/academicOrdering.js';
import {
  Activity, Archive, ArrowLeft, ArrowRight, BarChart3, Bell, BookOpen, Building2, CalendarDays,
  CheckCircle2, Clock3, CreditCard, Download, ExternalLink, Landmark,
  LayoutDashboard, Menu, MessageSquare, Network, Percent, QrCode, RefreshCw, Search, Settings,
  ShieldAlert, ShieldCheck, Smartphone, UserCheck, Users, Wallet, X,
} from 'lucide-react';

const rpc = async (name, args) => { const { data, error } = await sb.rpc(name, args); if (error) throw error; return data; };
const when = (t) => (t ? new Date(t).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const Empty = ({ children }) => <p className="empty">{children}</p>;
const Table = ({ head, children, className = '' }) => (<div className={`tablewrap ${className}`}><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>);

async function attachSchoolsToProfiles(profiles) {
  const schoolIds = [...new Set(profiles.map((profile) => profile.school_id).filter(Boolean))];
  if (!schoolIds.length) return profiles.map((profile) => ({ ...profile, school: null }));
  const { data: schools, error } = await sb.from('schools').select('id,short_name,name').in('id', schoolIds);
  if (error) throw error;
  const schoolById = new Map((schools || []).map((school) => [school.id, school]));
  return profiles.map((profile) => ({ ...profile, school: schoolById.get(profile.school_id) || null }));
}

async function countPayments(statuses, schoolId) {
  let query = sb.from('payments').select('id', { count: 'exact', head: true }).in('status', statuses);
  if (schoolId !== 'all') query = query.eq('school_id', schoolId);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

async function countSuccessfulProviderPayments(provider, schoolId) {
  let query = sb.from('payments').select('id', { count: 'exact', head: true })
    .eq('status', 'success').eq('provider', provider);
  if (schoolId !== 'all') query = query.eq('school_id', schoolId);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

async function countOpenItems(schoolId) {
  let query = sb.from('items').select('id', { count: 'exact', head: true }).eq('status', 'open');
  if (schoolId !== 'all') query = query.eq('school_id', schoolId);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

function Overview() {
  const [base, setBase] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);
  const [schools, setSchools] = useState([]);
  const [schoolId, setSchoolId] = useState('all');
  const [days, setDays] = useState(30);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [itemId, setItemId] = useState('all');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      rpc('admin_overview'),
      rpc('admin_schools_stats'),
    ])
      .then(([overview, schoolRows]) => {
        if (!active) return;
        setBase(overview);
        setSchools(schoolRows || []);
      })
      .catch((loadError) => {
        console.error('Could not load Super Admin dashboard totals:', loadError);
        if (active) setError(`Could not load Super Admin analytics: ${loadError.message}`);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!base) return undefined;
    let active = true;
    setDashboardData(null);
    setError('');
    const since = new Date();
    since.setDate(since.getDate() - (days - 1));
    since.setHours(0, 0, 0, 0);
    const trendQuery = () => {
      let request = sb.from('payments').select('paid_at,total_kobo')
        .eq('status', 'success').gte('paid_at', since.toISOString()).order('paid_at');
      if (schoolId !== 'all') request = request.eq('school_id', schoolId);
      return request;
    };
    const activityQuery = () => {
      let request = sb.from('payments')
        .select('id,item_id,payer_id,status,total_kobo,tx_code,provider,provider_ref,flag,paid_at,created_at,item:items(id,title,deadline)')
        .order('created_at', { ascending: false }).limit(250);
      if (schoolId !== 'all') request = request.eq('school_id', schoolId);
      return request;
    };

    Promise.all([
      countOpenItems(schoolId),
      countPayments(['pending', 'initiated'], schoolId),
      countPayments(['success'], schoolId),
      countPayments(['failed'], schoolId),
      countSuccessfulProviderPayments('paystack', schoolId),
      countSuccessfulProviderPayments('opay', schoolId),
      countSuccessfulProviderPayments('flutterwave', schoolId),
      fetchAllPages(trendQuery),
      activityQuery(),
      fetchAllPages(() => {
        let request = sb.from('payments').select('provider,fee_kobo').eq('status', 'success');
        if (schoolId !== 'all') request = request.eq('school_id', schoolId);
        return request;
      }),
    ]).then(([activeItems, pendingCount, paidCount, failedCount, paystackCount, opayCount, flutterwaveCount, payments, activityResult, feeRows]) => {
      if (!active) return;
      if (activityResult.error) throw activityResult.error;

      const byDay = new Map();
      payments.forEach((payment) => {
        if (!payment.paid_at) return;
        const day = new Date(payment.paid_at).toISOString().slice(0, 10);
        const entry = byDay.get(day) || { amount_kobo: 0, count: 0 };
        entry.amount_kobo += Number(payment.total_kobo) || 0;
        entry.count += 1;
        byDay.set(day, entry);
      });
      const trend = Array.from({ length: days }, (_, index) => {
        const date = new Date();
        date.setDate(date.getDate() - (days - 1 - index));
        const label = date.toISOString().slice(0, 10);
        return {
          label,
          shortLabel: new Date(`${label}T12:00:00`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }),
          ...(byDay.get(label) || { amount_kobo: 0, count: 0 }),
        };
      });
      setDashboardData({
        activeItems,
        pendingCount,
        paidCount,
        failedCount,
        providerPayments: { paystack: paystackCount, opay: opayCount, flutterwave: flutterwaveCount },
        providerFees: feeRows.reduce((totals, payment) => {
          const provider = payment.provider || 'other';
          totals[provider] = Number(totals[provider] || 0) + Number(payment.fee_kobo || 0);
          return totals;
        }, {}),
        trend,
        activity: activityResult.data || [],
      });
    }).catch((loadError) => {
      console.error('Could not load Super Admin dashboard activity:', loadError);
      if (active) setError(`Could not load dashboard data: ${loadError.message}`);
    }).finally(() => {
      if (active) setDashboardData((current) => current || { failed: true });
    });
    return () => { active = false; };
  }, [base, days, schoolId]);

  const selectedSchool = schools.find((school) => school.id === schoolId);
  const collectedKobo = selectedSchool ? selectedSchool.volume_kobo : base?.volume_kobo;
  const paidTotal = selectedSchool ? selectedSchool.payments : base?.payments;
  const studentTotal = selectedSchool ? selectedSchool.students : base?.students;
  const filteredActivity = useMemo(() => (dashboardData?.activity || []).filter((payment) => {
    if (status !== 'all' && payment.status !== status) return false;
    if (itemId !== 'all' && payment.item_id !== itemId) return false;
    const text = `${payment.payer_id} ${payment.tx_code} ${payment.provider_ref || ''} ${payment.item?.title || ''}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  }), [dashboardData, itemId, query, status]);
  const items = useMemo(() => {
    const unique = new Map();
    for (const payment of dashboardData?.activity || []) {
      if (payment.item_id && payment.item?.title) unique.set(payment.item_id, payment.item.title);
    }
    return [...unique.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [dashboardData]);

  const exportPayments = () => downloadCsv(
    'swint-admin-payment-activity.csv',
    ['Student ID', 'Item', 'Payment Date', 'Amount (NGN)', 'Status', 'Provider', 'Transaction Code', 'Provider Reference', 'Verification Details'],
    filteredActivity.map((payment) => [
      payment.payer_id,
      payment.item?.title,
      payment.paid_at || payment.created_at,
      (Number(payment.total_kobo || 0) / 100).toFixed(2),
      payment.status,
      payment.provider,
      payment.tx_code,
      payment.provider_ref,
      payment.flag,
    ]),
  );

  if (error && !dashboardData) return <p className="error" role="alert">{error}</p>;
  if (!base) return <p role="status">Loading dashboard analytics...</p>;
  if (!dashboardData) return <p role="status">Loading dashboard activity...</p>;
  if (dashboardData.failed) return <p className="error" role="alert">{error || 'Dashboard data could not be loaded.'}</p>;

  const statuses = [
    { key: 'Paid', count: dashboardData.paidCount, color: '#10a66a' },
    { key: 'Pending', count: dashboardData.pendingCount, color: '#f0a51b' },
    { key: 'Failed', count: dashboardData.failedCount, color: '#ef4653' },
  ];
  const statusTotal = statuses.reduce((total, entry) => total + entry.count, 0);
  const providerRows = [
    { key: 'paystack', label: 'Paystack', count: dashboardData.providerPayments.paystack },
    { key: 'opay', label: 'OPay', count: dashboardData.providerPayments.opay },
    { key: 'flutterwave', label: 'Flutterwave', count: dashboardData.providerPayments.flutterwave },
  ];
  const providerTotal = providerRows.reduce((total, entry) => total + entry.count, 0);
  let arcPosition = 0;
  const arcs = statuses.map((entry) => {
    const start = arcPosition;
    arcPosition += statusTotal ? (entry.count / statusTotal) * 100 : 0;
    return `${entry.color} ${start}% ${arcPosition}%`;
  }).join(', ');
  const tiles = [
    { label: 'Total collected', value: naira(collectedKobo), detail: selectedSchool?.short_name || 'Across all institutions', icon: NairaIcon, tone: 'green' },
    { label: "Swint' fee revenue", value: naira(Number(base?.fees_kobo || 0)), detail: `Paystack ${naira(dashboardData.providerFees?.paystack || 0)} · Flutterwave ${naira(dashboardData.providerFees?.flutterwave || 0)} · OPay ${naira(dashboardData.providerFees?.opay || 0)}`, icon: Percent, tone: 'green' },
    { label: 'Confirmed payments', value: Number(paidTotal || 0).toLocaleString('en-NG'), detail: `${Number(studentTotal || 0).toLocaleString('en-NG')} student accounts`, icon: CheckCircle2, tone: 'mint' },
    { label: 'Active items & dues', value: dashboardData.activeItems.toLocaleString('en-NG'), detail: 'Open for payment', icon: BookOpen, tone: 'blue' },
    { label: 'Pending verifications', value: dashboardData.pendingCount.toLocaleString('en-NG'), detail: 'Initiated or awaiting confirmation', icon: Bell, tone: 'amber' },
  ];
  const showError = Boolean(error);

  const pickedStatusTotal = filteredActivity.length;
  return (
    <div className="admin-overview">
      <div className="admin-overview-toolbar">
        <label className="field"><span>Institution</span>
          <PillSelect className="input" value={schoolId} onChange={(event) => setSchoolId(event.target.value)}>
            <option value="all">All institutions</option>
            {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} · {school.name}</option>)}
          </PillSelect>
        </label>
        <div className="admin-range-toggle" role="group" aria-label="Collection chart range">
          {[7, 30, 90].map((range) => (
            <button type="button" key={range} aria-pressed={days === range} className={days === range ? 'is-selected' : ''} onClick={() => setDays(range)}>
              {range} days
            </button>
          ))}
        </div>
      </div>
      {showError && <p className="error" role="alert">{error}</p>}
      <div className="admin-kpis">{tiles.map(({ label, value, detail, icon: Icon, tone }) => (
        <article className={`admin-kpi admin-kpi--${tone}${label === "Swint' fee revenue" ? ' admin-kpi--fee-breakdown' : ''}`} key={label}>
          <div className="admin-kpi-heading"><span>{label}</span><i><Icon size={19} aria-hidden="true" /></i></div>
          <b>{value}</b>
          <small>{detail}</small>
        </article>
      ))}</div>
      <div className="admin-chart-grid">
        <section className="admin-surface admin-collection-panel">
          <div className="admin-panel-heading">
            <div><span className="admin-overline">COLLECTION ACTIVITY</span><h2>Collection overview</h2></div>
            <span className="admin-period-chip"><CalendarDays size={14} aria-hidden="true" />Last {days} days</span>
          </div>
          <CollectionBars rows={dashboardData.trend} />
        </section>
        <section className="admin-surface admin-breakdown-panel">
          <div className="admin-panel-heading"><div><span className="admin-overline">TRANSACTION STATUS</span><h2>Payment breakdown</h2></div></div>
          <div className="admin-breakdown-content">
            <div className="admin-donut" style={{ background: statusTotal ? `conic-gradient(${arcs})` : '#e8edf2' }} role="img" aria-label={`${statusTotal.toLocaleString('en-NG')} payments by status`}>
              <div><b>{statusTotal.toLocaleString('en-NG')}</b><span>payments</span></div>
            </div>
            <ul className="admin-status-legend">{statuses.map((entry) => {
              const percent = statusTotal ? (entry.count / statusTotal) * 100 : 0;
              return <li key={entry.key}><i style={{ background: entry.color }} /><span>{entry.key}</span><b>{percent.toFixed(1)}%</b><small>{entry.count.toLocaleString('en-NG')}</small></li>;
            })}</ul>
          </div>
          {!statusTotal && <p className="empty">No payment activity yet.</p>}
        </section>
      </div>
      <section className="admin-surface admin-provider-panel">
        <div className="admin-panel-heading">
          <div><span className="admin-overline">PAYMENT CHANNELS</span><h2>Successful payments by provider</h2></div>
          <span className="admin-record-count">{providerTotal.toLocaleString('en-NG')} total</span>
        </div>
        <div className="admin-provider-grid">
          {providerRows.map((provider) => {
            const share = providerTotal ? (provider.count / providerTotal) * 100 : 0;
            return (
              <article className={`admin-provider-card admin-provider-card--${provider.key}`} key={provider.key}>
                <div className="admin-provider-details">
                  <PaymentProviderLogo provider={provider.key} />
                  <div><b>{provider.count.toLocaleString('en-NG')}</b><small>successful payments · {share.toFixed(1)}%</small></div>
                </div>
                <div className="admin-provider-track" role="img" aria-label={`${provider.label}: ${provider.count.toLocaleString('en-NG')} successful payments`}>
                  <i style={{ width: `${share}%` }} />
                </div>
              </article>
            );
          })}
        </div>
        {!providerTotal && <p className="empty">No confirmed payments through these providers yet.</p>}
      </section>
      <section className="admin-surface admin-activity-panel">
        <div className="admin-panel-heading admin-activity-heading">
          <div><span className="admin-overline">IDENTITY-SAFE PAYMENT LOG</span><h2>Student payment activity</h2></div>
          <span className="admin-record-count">{pickedStatusTotal} shown · latest 250 records</span>
        </div>
        <div className="admin-table-toolbar">
          <label className="admin-search"><Search size={16} aria-hidden="true" /><input className="input" type="search" placeholder="Search student ID, transaction or item" aria-label="Search payments by student ID, transaction or item" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <PillSelect className="input" aria-label="Filter payments by item" value={itemId} onChange={(event) => setItemId(event.target.value)}>
            <option value="all">All items</option>
            {items.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </PillSelect>
          <PillSelect className="input" aria-label="Filter payments by status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            {['success', 'pending', 'initiated', 'failed'].map((value) => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
          </PillSelect>
          <button type="button" className="btn btn-primary btn-sm" onClick={exportPayments} disabled={!filteredActivity.length}>
            <Download size={15} aria-hidden="true" />Export CSV
          </button>
        </div>
        {filteredActivity.length === 0 ? <Empty>{dashboardData.activity.length ? 'No payments match these filters.' : 'No payment activity yet.'}</Empty> : (
          <div className="tablewrap admin-activity-table">
            <table>
              <thead><tr><th>Student ID</th><th>Item / Due</th><th>Amount</th><th>Date</th><th>Status</th><th>Transaction</th></tr></thead>
              <tbody>{filteredActivity.map((payment) => (
                <tr key={payment.id}>
                  <td data-label="Student ID" className="mono admin-payer-id" title={payment.payer_id}>{payment.payer_id}</td>
                  <td data-label="Item / Due"><b>{payment.item?.title || 'Item unavailable'}</b>{payment.item?.deadline && <small>Due {new Date(payment.item.deadline).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</small>}</td>
                  <td data-label="Amount" className="currency">{naira(payment.total_kobo)}</td>
                  <td data-label="Date">{when(payment.paid_at || payment.created_at)}</td>
                  <td data-label="Status"><span className={`admin-status-pill admin-status-pill--${payment.status}`}>{payment.status}</span></td>
                  <td data-label="Transaction" className="mono">{payment.tx_code}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="admin-privacy-note">Payer names and email addresses are intentionally not shown. Student IDs are used for identification.</p>
      </section>
    </div>
  );
}

function PlatformAnalytics() {
  const [data, setData] = useState(null);
  const [totals, setTotals] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [analyticsResult, totalsResult] = await Promise.all([
        sb.rpc('admin_platform_analytics'),
        sb.rpc('admin_overview'),
      ]);
      const { data: result, error: loadError } = analyticsResult;
      if (loadError) throw loadError;
      if (totalsResult.error) throw totalsResult.error;
      setData(result);
      setTotals(totalsResult.data);
    } catch (loadError) {
      setError(`Could not load platform analytics: ${loadError.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!data && loading) return <p role="status">Loading platform activity…</p>;
  if (!data) {
    return (
      <div className="platform-analytics">
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>
          <RefreshCw size={15} aria-hidden="true" />{loading ? 'Refreshing…' : 'Try again'}
        </button>
      </div>
    );
  }
  return (
    <div className="platform-analytics">
      {error && <p className="error" role="alert">{error}</p>}
      <section className="platform-analytics-summary">
        <div className="platform-analytics-metric"><Activity size={20} aria-hidden="true" /><span>Active now <small>(last 5 minutes)</small></span><b>{Number(data?.active_total || 0).toLocaleString('en-NG')}</b></div>
        <div className="platform-analytics-metric"><Users size={20} aria-hidden="true" /><span>Total registered users</span><b>{Number(data?.registered_total || 0).toLocaleString('en-NG')}</b></div>
        <div className="platform-analytics-metric"><Download size={20} aria-hidden="true" /><span>Total downloads</span><b>{Number(data?.downloads_total || 0).toLocaleString('en-NG')}</b></div>
        <div className="platform-analytics-metric"><Smartphone size={20} aria-hidden="true" /><span>PWA installs</span><b>{Number(data?.pwa_installs_total || 0).toLocaleString('en-NG')}</b></div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={load} disabled={loading}><RefreshCw size={15} aria-hidden="true" />{loading ? 'Refreshing…' : 'Refresh'}</button>
      </section>
      <section className="platform-analytics-collections" aria-label="Platform collection totals">
        <div className="platform-analytics-collection-row">
          <span>Total collected</span>
          <strong>{naira(Number(totals?.volume_kobo || 0))}</strong>
        </div>
        <div className="platform-analytics-collection-row">
          <span>Swint' fee revenue</span>
          <strong>{naira(Number(totals?.fees_kobo || 0))}</strong>
        </div>
      </section>
      <p className="note">Active users are based on signed-in sessions in the last 5 minutes. Registered users excludes disabled accounts. Downloads count in-platform CSV exports. PWA installs are deduplicated per browser installation and include supported install events or standalone launches; native app-store installs require a separate store integration. Shared locations are optional, rounded to roughly 10 km, and shown only as aggregate counts to Super Admins.</p>
      <div className="platform-analytics-grid">
        <AnalyticsGroup title="Downloads by device" rows={(data?.downloads_by_device || []).map((row) => ({ label: row.device, count: row.downloads }))} />
        <AnalyticsGroup title="PWA installs by device" rows={(data?.pwa_installs_by_device || []).map((row) => ({ label: row.device, count: row.installs }))} />
        <AnalyticsGroup title="By user role" rows={(data?.by_role || []).map((row) => ({ label: row.role.replace('_', ' '), count: row.active }))} />
        <AnalyticsGroup title="By institution" rows={(data?.by_institution || []).map((row) => ({ label: row.institution, count: row.active }))} />
        <AnalyticsGroup title="By region" rows={(data?.by_region || []).map((row) => ({ label: row.region, count: row.active }))} />
        <LocationAnalytics rows={data?.by_location || []} />
      </div>
    </div>
  );
}

function LocationAnalytics({ rows }) {
  return (
    <section className="panel platform-analytics-group">
      <h2>Approximate active locations</h2>
      {!rows.length ? <Empty>No active users have opted to share a location.</Empty> : (
        <ul>{rows.map((row) => {
          const label = `${Number(row.latitude).toFixed(1)}, ${Number(row.longitude).toFixed(1)}`;
          return (
            <li key={label}>
              <a href={`https://maps.google.com/?q=${row.latitude},${row.longitude}`} target="_blank" rel="noreferrer">Approx. area {label}</a>
              <b>{Number(row.active).toLocaleString('en-NG')}</b>
            </li>
          );
        })}</ul>
      )}
    </section>
  );
}

function AnalyticsGroup({ title, rows }) {
  return (
    <section className="panel platform-analytics-group">
      <h2>{title}</h2>
      {!rows.length ? <Empty>No active users in this period.</Empty> : (
        <ul>{rows.map((row) => <li key={row.label}><span>{row.label}</span><b>{Number(row.count).toLocaleString('en-NG')}</b></li>)}</ul>
      )}
    </section>
  );
}

function Schools() {
  const blank = { name: '', short_name: '', state: '', institution_type: 'university' };
  const [rows, setRows] = useState(null); const [f, setF] = useState(blank);
  const [err, setErr] = useState(''); const [message, setMessage] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();
  const load = useCallback(async () => {
    const data = await rpc('admin_schools_stats');
    const { data: schoolTypes, error: typesError } = await sb.from('schools')
      .select('id,institution_type').is('deleted_at', null);
    if (typesError) throw typesError;
    const { data: landingRows } = await sb.from('schools')
      .select('id,landing_featured,landing_logo_url,landing_logo_alt,landing_sort_order')
      .is('deleted_at', null);
    const landingById = Object.fromEntries((landingRows || []).map((school) => [school.id, school]));
    const typeById = Object.fromEntries((schoolTypes || []).map((school) => [school.id, school.institution_type]));
    const merged = (data || []).map((school) => ({
      ...school,
      institution_type: typeById[school.id],
      ...(landingById[school.id] || {}),
    }));
    setRows(merged);
  }, []);
  useEffect(() => {
    load().catch((loadError) => setErr(`Could not load institutions: ${loadError.message}`));
  }, [load]);
  useEffect(() => {
    const channel = sb
      .channel('admin-payments-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => {
        load().catch((loadError) => setErr(`Could not refresh institutions: ${loadError.message}`));
      })
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [load]);
  const add = async (e) => {
    e.preventDefault(); setErr(''); setMessage('');
    try {
      const { error } = await sb.from('schools').insert({
        name: f.name.trim(),
        short_name: f.short_name.trim().toUpperCase(),
        state: f.state.trim() || null,
        institution_type: f.institution_type,
      });
      if (error) throw error;
      setF(blank);
      setMessage('Institution added.');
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
  const deleteInstitution = async (school) => {
    const confirmed = await confirm({
      title: 'Delete this institution?',
      message: `Delete ${school.name} (${school.short_name}) from the Schools section? Existing users, payments, and institution records will be preserved. A new institution with the same name can be added later.`,
      confirmLabel: 'Delete institution',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;
    setErr('');
    setMessage('');
    setDeletingId(school.id);
    try {
      await rpc('delete_institution', { p_school_id: school.id });
      setMessage(`${school.name} was deleted from the active institution list.`);
      await load();
    } catch (deleteError) {
      setErr(`Could not delete the institution: ${deleteError.message}`);
    } finally {
      setDeletingId('');
    }
  };
  return (
    <div className="admin-schools-layout">
      <form onSubmit={add} className="stack admin-school-create">
        <div className="inline-form admin-school-create-form">
          <input className="input" placeholder="Institution name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
          <input className="input" placeholder="Short name, e.g. UNIZIK" value={f.short_name} onChange={(e) => setF({ ...f, short_name: e.target.value })} required />
          <input className="input" placeholder="State" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} />
          <PillSelect className="input" aria-label="Institution type" value={f.institution_type} onChange={(e) => setF({ ...f, institution_type: e.target.value })}>
            <option value="university">University</option>
            <option value="polytechnic">Polytechnic</option>
          </PillSelect>
          <button className="btn btn-primary">Add institution</button>
        </div>
      </form>
      {err && <p className="error" role="alert">{err}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {!rows ? <p>Loading...</p> : <Table className="admin-schools-table" head={['Institution', 'Type', 'Students', 'Lecturers', 'Payers', 'Payments', 'Collected', 'Open for signup', '']}>
        {rows.map((s) => (<tr key={s.id}><td><b>{s.short_name}</b><br /><small>{s.name}</small></td><td>{s.institution_type === 'polytechnic' ? 'Polytechnic' : 'University'}</td><td>{s.students}</td><td>{s.lecturers}</td><td>{s.payers}</td><td>{s.payments}</td><td className="currency">{naira(s.volume_kobo)}</td>
          <td><button className={'btn btn-sm ' + (s.active ? 'btn-primary' : 'btn-ghost')} onClick={() => toggle(s)}>{s.active ? 'Open' : 'Closed'}</button></td>
          <td><button className="btn btn-ghost btn-sm danger-button" disabled={deletingId === s.id} onClick={() => deleteInstitution(s)}>{deletingId === s.id ? 'Deleting...' : 'Delete'}</button></td></tr>))}
      </Table>}
      {confirmationDialog}
    </div>
  );
}

function InstitutionBranding() {
  const [rows, setRows] = useState(null);
  const [feeRequests, setFeeRequests] = useState({});
  const [edits, setEdits] = useState({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [schoolsResult, feesResult] = await Promise.all([
      sb.from('schools')
        .select('id,name,short_name,landing_featured,landing_logo_url,landing_logo_alt,landing_sort_order,landing_logo_source,landing_logo_path')
        .eq('active', true)
        .order('name'),
      sb.from('institution_fee_requests').select('*'),
    ]);
    if (schoolsResult.error || feesResult.error) {
      setError(`Could not load institution branding and fee requests: ${(schoolsResult.error || feesResult.error).message}`);
      return;
    }
    const data = schoolsResult.data || [];
    setRows(data);
    setFeeRequests(Object.fromEntries((feesResult.data || []).map((request) => [request.school_id, request])));
    setEdits(Object.fromEntries(data.map((school) => [school.id, {
      landingFeatured: Boolean(school.landing_featured),
      landingLogoSource: school.landing_logo_source || 'code',
      landingLogoUrl: school.landing_logo_url || '',
      landingLogoPath: school.landing_logo_path || '',
      landingLogoAlt: school.landing_logo_alt || school.name,
      landingSortOrder: String(school.landing_sort_order || 0),
    }])));
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (school) => {
    setError('');
    setMessage('');
    const edit = edits[school.id];
    if (!edit) return;
    const logoUrl = String(edit.landingLogoUrl || '').trim();
    if (edit.landingLogoSource === 'url' && logoUrl && !/^https:\/\/[^\s]+$/i.test(logoUrl)) {
      setError('Logo URL must use HTTPS.');
      return;
    }
    if (edit.landingLogoSource === 'code' && edit.landingLogoPath && !/^\/institution-logos\/[^\s]+$/i.test(edit.landingLogoPath)) {
      setError('Code logo path must start with /institution-logos/');
      return;
    }
    try {
      const { error: saveError } = await sb.from('schools').update({
        landing_featured: edit.landingFeatured,
        landing_logo_source: edit.landingLogoSource,
        landing_logo_url: logoUrl || null,
        landing_logo_path: edit.landingLogoSource === 'code' ? (edit.landingLogoPath || null) : (edit.landingLogoPath || null),
        landing_logo_alt: String(edit.landingLogoAlt || school.name).trim() || school.name,
        landing_sort_order: Math.max(0, parseInt(edit.landingSortOrder || '0', 10) || 0),
      }).eq('id', school.id);
      if (saveError) throw saveError;
      setMessage(`${school.name}'s landing settings were saved.`);
      await load();
    } catch (saveError) {
      setError(`Could not save ${school.name}'s landing settings: ${saveError.message}`);
    }
  };

  return (
    <div className="stack">
      <div className="admin-section-heading"><div><span className="eyebrow">INSTITUTION BRANDING</span><h2>Institution landing branding</h2></div></div>
      <p className="note">Manage institution logos and their public landing-page ticker entries. The global site theme is shared by every account.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {!rows ? <p role="status">Loading institution branding…</p> : rows.length === 0 ? <Empty>No active institutions found.</Empty> : (
        <div className="institution-branding-grid">
          {rows.map((school) => {
            const edit = edits[school.id];
            if (!edit) return null;
            return (
              <section className="panel institution-branding-card" key={school.id}>
                <div className="account-heading"><div><p className="eyebrow">{school.short_name}</p><h2>{school.name}</h2></div></div>
                <div className="institution-logo-settings">
                  <label className="switch-row">
                    <span><b>Show on landing ticker</b><small>Feature this institution on the public institution row</small></span>
                    <button type="button" role="switch" aria-checked={edit.landingFeatured} className={'fee-toggle' + (edit.landingFeatured ? ' on' : '')} onClick={() => setEdits({ ...edits, [school.id]: { ...edit, landingFeatured: !edit.landingFeatured } })}><span className="knob" /></button>
                  </label>
                  <label className="field"><span>Logo source</span><PillSelect className="input" value={edit.landingLogoSource} onChange={(event) => setEdits({ ...edits, [school.id]: { ...edit, landingLogoSource: event.target.value } })}><option value="code">Code / bundled image</option><option value="url">Official HTTPS URL</option></PillSelect></label>
                  {edit.landingLogoSource === 'url' ? (
                    <label className="field"><span>Official HTTPS logo URL</span><input className="input" type="url" placeholder="https://school.edu/logo.svg" value={edit.landingLogoUrl} onChange={(event) => setEdits({ ...edits, [school.id]: { ...edit, landingLogoUrl: event.target.value } })} /></label>
                  ) : (
                    <label className="field"><span>Code logo path</span><input className="input" placeholder="/institution-logos/uniuyo.svg" value={edit.landingLogoPath} onChange={(event) => setEdits({ ...edits, [school.id]: { ...edit, landingLogoPath: event.target.value } })} /></label>
                  )}
                  <label className="field"><span>Logo alt text</span><input className="input" placeholder="Describe the logo for screen readers" value={edit.landingLogoAlt} onChange={(event) => setEdits({ ...edits, [school.id]: { ...edit, landingLogoAlt: event.target.value } })} /></label>
                  <label className="field"><span>Ticker order</span><input className="input" type="number" min="0" step="1" placeholder="e.g. 1" value={edit.landingSortOrder} onChange={(event) => setEdits({ ...edits, [school.id]: { ...edit, landingSortOrder: event.target.value } })} /></label>
                </div>
                <button className="btn btn-primary" type="button" onClick={() => save(school)}>Save landing settings</button>
                <InstitutionFeeReviewCard
                  schoolName={school.name}
                  request={feeRequests[school.id] || null}
                  onReviewed={load}
                />
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AcademicDirectory({ fixedSchoolId = '', allowCohortDelete = false }) {
  const [schools, setSchools] = useState([]);
  const [schoolId, setSchoolId] = useState('');
  const [units, setUnits] = useState(null);
  const [unitId, setUnitId] = useState('');
  const [departments, setDepartments] = useState(null);
  const [departmentId, setDepartmentId] = useState('');
  const [departmentalUnits, setDepartmentalUnits] = useState(null);
  const [selectedDepartmentalUnitId, setSelectedDepartmentalUnitId] = useState('');
  const [departmentalUnitName, setDepartmentalUnitName] = useState('');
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
  const [cohortDeleteTarget, setCohortDeleteTarget] = useState(null);
  const selectedSchool = schools.find((school) => school.id === schoolId);
  const isUniversity = selectedSchool?.institution_type === 'university';

  useEffect(() => {
    let active = true;
    let query = sb.from('schools').select('id,name,short_name,institution_type').eq('active', true).order('name');
    if (fixedSchoolId) query = query.eq('id', fixedSchoolId);
    query
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load institutions: ${loadError.message}`);
        else {
          setSchools(data || []);
          if (fixedSchoolId) setSchoolId(fixedSchoolId);
          else if (data?.length) setSchoolId(data[0].id);
        }
      })
      .catch((loadError) => {
        if (active) setError(`Could not load institutions: ${loadError.message}`);
      });
    return () => { active = false; };
  }, [fixedSchoolId]);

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
      .select('id,name,active').eq('academic_unit_id', unitId).order('name');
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

  const loadDepartmentalUnits = useCallback(async () => {
    if (!departmentId || !isUniversity) {
      setDepartmentalUnits([]);
      setSelectedDepartmentalUnitId('');
      return;
    }
    setDepartmentalUnits(null);
    const { data, error: loadError } = await sb.from('departmental_units')
      .select('id,name,active').eq('department_id', departmentId).order('name');
    if (loadError) {
      setError(`Could not load departmental units: ${loadError.message}`);
      setDepartmentalUnits([]);
    } else {
      const rows = data || [];
      setDepartmentalUnits(rows);
      setSelectedDepartmentalUnitId((current) => rows.some((row) => row.id === current) ? current : rows[0]?.id || '');
    }
  }, [departmentId, isUniversity]);

  useEffect(() => { loadDepartmentalUnits(); }, [loadDepartmentalUnits]);

  const loadProgrammes = useCallback(async () => {
    if (!departmentId) { setProgrammes([]); setProgrammeId(''); return; }
    setProgrammes(null);
    setCohorts(null);
    const { data, error: loadError } = await sb.from('academic_programmes')
      .select('id,name,active,departmental_unit_id').eq('department_id', departmentId).order('name');
    if (loadError) {
      setError(`Could not load programmes: ${loadError.message}`);
      setProgrammes([]);
      return;
    }
    const rows = sortAcademicProgression(data || []);
    setProgrammes(rows);
    const visibleRows = isUniversity && selectedDepartmentalUnitId
      ? rows.filter((row) => row.departmental_unit_id === selectedDepartmentalUnitId)
      : rows.filter((row) => !row.departmental_unit_id);
    setProgrammeId((current) => visibleRows.some((row) => row.id === current) ? current : visibleRows[0]?.id || '');
  }, [departmentId, isUniversity, selectedDepartmentalUnitId]);

  useEffect(() => { loadProgrammes(); }, [loadProgrammes]);

  const loadCohorts = useCallback(async () => {
    if (!programmeId) { setCohorts([]); return; }
    setCohorts(null);
    const { data, error: loadError } = await sb.from('academic_cohorts')
      .select('id,name,active').eq('programme_id', programmeId).order('name');
    if (loadError) {
      setError(`Could not load classes or cohorts: ${loadError.message}`);
      setCohorts([]);
    } else setCohorts(sortAcademicProgression(data || []));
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

  const addDepartmentalUnit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (!isUniversity) throw new Error('Departmental units are only available for universities.');
      const { error: insertError } = await sb.from('departmental_units').insert({
        department_id: departmentId,
        name: departmentalUnitName.trim(),
      });
      if (insertError) throw insertError;
      setDepartmentalUnitName('');
      setMessage('Departmental unit added to the selected department.');
      await loadDepartmentalUnits();
    } catch (insertError) {
      setError(insertError.code === '23505'
        ? 'That departmental unit is already listed under this department.'
        : `Could not add departmental unit: ${insertError.message}`);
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
      if (!selectedSchool) throw new Error('Select an institution before adding a programme.');
      const { data: createdProgramme, error: insertError } = await sb.from('academic_programmes').insert({
        department_id: departmentId,
        departmental_unit_id: isUniversity ? selectedDepartmentalUnitId || null : null,
        name: programmeName.trim(),
      }).select('id').single();
      if (insertError) throw insertError;
      setProgrammeName('');
      const standardCohorts = isUniversity ? STANDARD_UNIVERSITY_LEVELS : STANDARD_POLYTECHNIC_COHORTS;
      const cohortType = isUniversity ? 'university levels' : 'polytechnic cohorts';
      const { error: levelsError } = await sb.from('academic_cohorts').upsert(
        standardCohorts.map((name) => ({ programme_id: createdProgramme.id, name, active: true })),
        { onConflict: 'programme_id,name' },
      );
      if (levelsError) {
        await loadProgrammes();
        setError(`Programme added, but standard ${cohortType} could not be created: ${levelsError.message}`);
        return;
      }
      setMessage(selectedDepartmentalUnitId
        ? 'Programme added to the selected departmental unit.'
        : `Programme added to the selected department with standard ${cohortType}.`);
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

  const addUniversityLevels = async () => {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: upsertError } = await sb.from('academic_cohorts').upsert(
        STANDARD_UNIVERSITY_LEVELS.map((name) => ({ programme_id: programmeId, name, active: true })),
        { onConflict: 'programme_id,name' },
      );
      if (upsertError) throw upsertError;
      setMessage('Standard university levels 100, 200, 300, 400, and 500 are available for this programme.');
      await loadCohorts();
    } catch (upsertError) {
      setError(`Could not add standard university levels: ${upsertError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const changeDirectoryStatus = async (table, entry, reload) => {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: updateError } = await sb.from(table)
        .update({ active: !entry.active }).eq('id', entry.id);
      if (updateError) throw updateError;
      setMessage(`${entry.name} ${entry.active ? 'deactivated' : 'reactivated'}.`);
      await reload();
    } catch (updateError) {
      setError(`Could not update ${entry.name}: ${updateError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteCohort = async () => {
    if (!cohortDeleteTarget) return;
    if (cohortDeleteTarget.step === 1) {
      setCohortDeleteTarget({ ...cohortDeleteTarget, step: 2 });
      return;
    }

    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: deleteError } = await sb.rpc('super_admin_delete_unused_cohort', {
        p_cohort_id: cohortDeleteTarget.id,
      });
      if (deleteError) throw deleteError;
      setMessage(`"${cohortDeleteTarget.name}" was deleted.`);
      setCohortDeleteTarget(null);
      await loadCohorts();
    } catch (deleteError) {
      setError(`Could not delete "${cohortDeleteTarget.name}": ${deleteError.message}`);
      setCohortDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const selectedUnit = units?.find((unit) => unit.id === unitId);
  const selectedDepartment = departments?.find((department) => department.id === departmentId);
  const selectedDepartmentalUnit = departmentalUnits?.find((unit) => unit.id === selectedDepartmentalUnitId);
  const visibleProgrammes = programmes?.filter((programme) => (
    isUniversity && selectedDepartmentalUnitId
      ? programme.departmental_unit_id === selectedDepartmentalUnitId
      : !programme.departmental_unit_id
  )) || [];
  const departmentProgrammes = programmes?.filter((programme) => !programme.departmental_unit_id) || [];
  const selectedProgramme = programmes?.find((programme) => programme.id === programmeId);
  return (
    <section className="panel academic-directory">
      <h2>{fixedSchoolId ? 'Academic directory' : 'Institution academic directory'}</h2>
      <p className="note">Maintain Institution → Faculty or School → Department → Programme → Class/Cohort. Universities can group programmes into departmental units. Students select their programme and cohort; lecturers select the target cohort when publishing a course.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {!schools.length ? <Empty>Add an active institution in Schools before creating its academic directory.</Empty> : (
        <>
          {!fixedSchoolId && <label className="field"><span>Institution</span>
            <PillSelect className="input" value={schoolId} onChange={(event) => { setError(''); setMessage(''); setSchoolId(event.target.value); setUnitId(''); setDepartmentId(''); setSelectedDepartmentalUnitId(''); setProgrammeId(''); }}>
              {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} — {school.name}</option>)}
            </PillSelect>
          </label>}
          <form className="inline-form academic-directory-form" onSubmit={addUnit}>
            <input className="input" placeholder="Faculty or school name" value={unitForm.name} onChange={(event) => setUnitForm({ ...unitForm, name: event.target.value })} required />
            <PillSelect className="input" aria-label="Unit type" value={unitForm.unit_type} onChange={(event) => setUnitForm({ ...unitForm, unit_type: event.target.value })}>
              <option value="faculty">Faculty</option><option value="school">School</option>
            </PillSelect>
            <button className="btn btn-primary" disabled={busy || !schoolId}>Add unit</button>
          </form>
          {units === null ? <p role="status">Loading faculties and schools...</p> : units.length === 0 ? <Empty>No faculties or schools have been added for this institution.</Empty> : (
            <Table head={['Faculty / school', 'Type', 'Status', '']}>
              {units.map((unit) => <tr key={unit.id}>
                <td><button className="linkbtn" type="button" onClick={() => { setError(''); setUnitId(unit.id); setDepartmentId(''); setProgrammeId(''); }}>{unit.name}</button></td>
                <td>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'}</td>
                <td>{unit.active ? 'Active' : 'Inactive'}</td>
                <td><button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => changeDirectoryStatus('academic_units', unit, loadUnits)}>{unit.active ? 'Deactivate' : 'Reactivate'}</button></td>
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
                <ul className="rows">{departments.map((department) => <li key={department.id}><span className="academic-directory-entry"><button className="linkbtn" type="button" onClick={() => { setDepartmentId(department.id); setSelectedDepartmentalUnitId(''); setProgrammeId(''); }}>{department.name}</button><small>{department.active ? 'Active' : 'Inactive'}</small></span><button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => changeDirectoryStatus('departments', department, loadDepartments)}>{department.active ? 'Deactivate' : 'Reactivate'}</button></li>)}</ul>
              )}
            </>
          )}
          {selectedDepartment && (
            <>
              {isUniversity && <>
                <h3>{selectedDepartment.name} departmental units</h3>
                <form className="inline-form directory-entry-form" onSubmit={addDepartmentalUnit}>
                  <input className="input" placeholder="Departmental unit name" value={departmentalUnitName} onChange={(event) => setDepartmentalUnitName(event.target.value)} required />
                  <button className="btn btn-primary" disabled={busy || !selectedDepartment.active}>Add departmental unit</button>
                </form>
                {departmentalUnits === null ? <p role="status">Loading departmental units...</p> : departmentalUnits.length === 0 ? <Empty>No departmental units have been added under this department.</Empty> : (
                  <ul className="rows academic-directory-units">{departmentalUnits.map((unit) => <li key={unit.id} className={selectedDepartmentalUnitId === unit.id ? 'is-selected' : ''}><span className="academic-directory-entry"><button className="linkbtn" type="button" aria-pressed={selectedDepartmentalUnitId === unit.id} onClick={() => { setSelectedDepartmentalUnitId(unit.id); setProgrammeId(''); }}>{unit.name}</button><small>{unit.active ? 'Active' : 'Inactive'}</small></span><button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => changeDirectoryStatus('departmental_units', unit, loadDepartmentalUnits)}>{unit.active ? 'Deactivate' : 'Reactivate'}</button></li>)}</ul>
                )}
              </>}
              <h3>{selectedDepartmentalUnit ? `${selectedDepartmentalUnit.name} programmes` : `${selectedDepartment.name} programmes`}</h3>
              <form className="inline-form directory-entry-form" onSubmit={addProgramme}>
                <input className="input" placeholder="Programme name" value={programmeName} onChange={(event) => setProgrammeName(event.target.value)} required />
                <button className="btn btn-primary" disabled={busy || (departmentalUnits?.length > 0 && !selectedDepartmentalUnitId) || selectedDepartmentalUnit?.active === false}>Add programme</button>
              </form>
              {programmes === null ? <p role="status">Loading programmes...</p> : visibleProgrammes.length === 0 ? <Empty>No programmes have been added under this {selectedDepartmentalUnit ? 'departmental unit' : 'department'}.</Empty> : (
                <ul className="rows">{visibleProgrammes.map((programme) => <li key={programme.id}><span className="academic-directory-entry"><button className="linkbtn" type="button" onClick={() => setProgrammeId(programme.id)}>{programme.name}</button><small>{programme.active ? 'Active' : 'Inactive'}</small></span><button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => changeDirectoryStatus('academic_programmes', programme, loadProgrammes)}>{programme.active ? 'Deactivate' : 'Reactivate'}</button></li>)}</ul>
              )}
              {isUniversity && departmentalUnits?.length > 0 && departmentProgrammes.length > 0 && (
                <>
                  <h3>Department-level programmes</h3>
                  <ul className="rows">{departmentProgrammes.map((programme) => <li key={programme.id}><span className="academic-directory-entry"><button className="linkbtn" type="button" onClick={() => { setSelectedDepartmentalUnitId(''); setProgrammeId(programme.id); }}>{programme.name}</button><small>{programme.active ? 'Active' : 'Inactive'}</small></span><button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => changeDirectoryStatus('academic_programmes', programme, loadProgrammes)}>{programme.active ? 'Deactivate' : 'Reactivate'}</button></li>)}</ul>
                </>
              )}
            </>
          )}
          {selectedProgramme && (
            <>
              <h3>{selectedProgramme.name} classes / cohorts</h3>
              {selectedSchool?.institution_type === 'university' ? (
                <div className="stack">
                  <p className="note">University cohorts follow the standard progression: 100, 200, 300, 400, then 500 Level.</p>
                  <button className="btn btn-primary" type="button" disabled={busy} onClick={addUniversityLevels}>Ensure standard university levels</button>
                </div>
              ) : (
                <form className="inline-form directory-entry-form" onSubmit={addCohort}>
                  <input className="input" placeholder="Class / cohort, e.g. ND II · 2026/27" value={cohortName} onChange={(event) => setCohortName(event.target.value)} required />
                  <button className="btn btn-primary" disabled={busy}>Add class / cohort</button>
                </form>
              )}
              {cohorts === null ? <p role="status">Loading classes and cohorts...</p> : cohorts.length === 0 ? <Empty>No classes or cohorts have been added under this programme.</Empty> : (
                <ul className="rows">{cohorts.map((cohort) => <li key={cohort.id}><span>{cohort.name}<small>{cohort.active ? 'Active' : 'Inactive'}</small></span><span className="academic-directory-actions">
                  {allowCohortDelete && <button className="linkbtn" type="button" disabled={busy} onClick={() => setCohortDeleteTarget({ ...cohort, step: 1 })}>Delete</button>}
                  <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => changeDirectoryStatus('academic_cohorts', cohort, loadCohorts)}>{cohort.active ? 'Deactivate' : 'Reactivate'}</button>
                </span></li>)}</ul>
              )}
            </>
          )}
        </>
      )}
      {allowCohortDelete && <ConfirmDialog
        open={Boolean(cohortDeleteTarget)}
        title={cohortDeleteTarget?.step === 2 ? 'Confirm cohort deletion' : 'Review cohort deletion'}
        message={cohortDeleteTarget?.step === 2
          ? `Permanently delete "${cohortDeleteTarget.name}"? Cohorts with linked records cannot be deleted.`
          : `Delete "${cohortDeleteTarget?.name}"? This can only be done when the cohort has no linked records.`}
        confirmLabel={cohortDeleteTarget?.step === 2 ? 'Delete cohort' : 'Continue'}
        busyLabel="Deleting..."
        cancelLabel="Keep cohort"
        busy={busy}
        onConfirm={confirmDeleteCohort}
        onCancel={() => setCohortDeleteTarget(null)}
      />}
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
    <div className="admin-payments-page">
      <section className="admin-payment-section">
        <h2>Flagged payments</h2>
        {flagged.length === 0 ? <Empty>Nothing flagged.</Empty> : <Table head={['Transaction', 'Reason', 'Method', 'Amount', 'Payer ID']}>{flagged.map((p) => <tr key={p.tx_code}><td className="mono">{p.tx_code}</td><td>{FLAG[p.flag] || p.flag}</td><td><PaymentProviderLogo provider={p.provider} className="payment-provider-logo--compact" /></td><td className="currency">{naira(p.total_kobo)}</td><td className="mono">{p.payer_id}</td></tr>)}</Table>}
      </section>
      <section className="admin-payment-section">
        <h2>OPay money waiting to be paid out</h2>
        {held.length === 0 ? <Empty>Nothing waiting.</Empty> : <Table head={['Collector ID', 'Payments', 'You owe them', '']}>{held.map((h) => (
          <tr key={h.payee_id}><td className="mono">{h.payee_id}</td><td>{h.payments}</td><td><b className="currency">{naira(h.owed_kobo)}</b></td>
            <td>{confirm === h.payee_id ? <><button className="btn btn-primary btn-sm" onClick={() => settle(h.payee_id)}>Yes, I paid them</button> <button className="linkbtn" onClick={() => setConfirm('')}>Cancel</button></> : <button className="btn btn-ghost btn-sm" onClick={() => setConfirm(h.payee_id)}>Mark as paid out</button>}</td></tr>))}</Table>}
      </section>
      <section className="admin-payment-section admin-payment-section-latest">
        <h2>Latest payments</h2>
        {log === null ? <p>Loading...</p> : log.length === 0 ? <Empty>No payments yet.</Empty> : <Table className="admin-payment-section-latest" head={['Transaction', 'Paid', 'Payer ID', 'Paid to (ID)', 'Method', 'Amount', 'Fee', 'Seconds on page']}>{log.map((p) => (
          <tr key={p.tx_code}><td className="mono">{p.tx_code}</td><td>{when(p.paid_at)}</td><td className="mono">{p.payer_id}</td><td className="mono">{p.payee_id}</td><td><PaymentProviderLogo provider={p.provider} className="payment-provider-logo--compact" /></td><td className="currency">{naira(p.total_kobo)}</td><td className="currency">{naira(p.fee_kobo)}</td><td>{p.seconds_on_gateway ?? '-'}</td></tr>))}</Table>}
      </section>
    </div>
  );
}

function Fees() {
  const [fee, setFee] = useState(null); const [flatFee, setFlatFee] = useState('50'); const [freeSales, setFreeSales] = useState('100'); const [pct, setPct] = useState('0.1'); const [msg, setMsg] = useState('');
  useEffect(() => {
    sb.from('platform_settings').select('value').eq('key', 'fee').single().then(({ data }) => {
      const value = data?.value || { enabled: true, mode: 'flat', bearer: 'payee', percent_bps: 10, flat_fee_kobo: 5000, free_successful_sales: 100 };
      setFee(value);
      setFlatFee(String((value.flat_fee_kobo || 5000) / 100));
      setFreeSales(String(value.free_successful_sales || 100));
      setPct(String((value.percent_bps || 10) / 100));
    });
  }, []);
  const save = async (next, note) => {
    setMsg('');
    const { error } = await sb.from('platform_settings').update({ value: next, updated_at: new Date().toISOString() }).eq('key', 'fee');
    if (error) setMsg('Could not save fee settings. Check the configured fee values and try again.'); else { setFee(next); setMsg(note); }
  };
  const updateProviderEstimate = (field, value) => {
    const current = fee.provider_fee_estimate || { percent_bps: 0, fixed_kobo: 0, cap_kobo: 0 };
    setFee({
      ...fee,
      provider_fee_estimate: { ...current, [field]: value },
    });
  };
  const saveProviderEstimate = () => {
    const current = fee.provider_fee_estimate || {};
    const percentBps = Number(current.percent_bps || 0);
    const fixedKobo = Number(current.fixed_kobo || 0);
    const capKobo = Number(current.cap_kobo || 0);
    if (!Number.isInteger(percentBps) || percentBps < 0 || percentBps > 1000
      || !Number.isSafeInteger(fixedKobo) || fixedKobo < 0 || fixedKobo > 500000
      || !Number.isSafeInteger(capKobo) || capKobo < 0 || capKobo > 500000) {
      setMsg('Provider fee is invalid. Use up to 10% and amounts no higher than ₦5,000.');
      return;
    }
    save({
      ...fee,
      provider_fee_estimates_enabled: true,
      provider_fee_estimate: { percent_bps: percentBps, fixed_kobo: fixedKobo, cap_kobo: capKobo },
    }, 'Provider fee saved for all payment options.');
  };
  if (!fee) return <p>Loading...</p>;
  const bps = Math.round(parseFloat(pct || '0') * 100);
  const flatMode = (fee.mode || 'flat') === 'flat';
  const estimatedFeeKobo = !fee.enabled ? 0 : flatMode
    ? Math.round(parseFloat(flatFee || '50') * 100)
    : Math.round((10000 * 100 * bps) / 10000);
  const studentPaysFee = fee.enabled && !flatMode && fee.bearer === 'payer';
  const studentTotalKobo = 10000 * 100 + (studentPaysFee ? estimatedFeeKobo : 0);
  const feeTiming = !fee.enabled ? 'No fee while switched off'
    : flatMode ? `After ${freeSales} free successful sales`
      : 'On each successful payment';
  return (
    <div className="admin-fee-page">
      <section className="admin-fee-overview">
        <div>
          <p className="admin-overline">PLATFORM REVENUE</p>
          <h2>Swint' fee &amp; pricing</h2>
          <p>Set the transaction fee, choose who covers it, and preview how it affects a payment.</p>
        </div>
        <div className="admin-fee-control">
          <div>
            <span className={`admin-fee-state ${fee.enabled ? 'is-enabled' : 'is-disabled'}`}>{fee.enabled ? 'Enabled' : 'Paused'}</span>
            <p>{fee.enabled ? 'Applies to new payments' : 'No fee is charged on new payments'}</p>
          </div>
          <button role="switch" aria-checked={fee.enabled} className={'fee-toggle' + (fee.enabled ? ' on' : '')} onClick={() => save({ ...fee, enabled: !fee.enabled }, fee.enabled ? 'Fee switched off for new payments.' : 'Fee switched on for new payments.')}><span className="knob" /><span className="sr">Charge the Swint' fee</span></button>
        </div>
      </section>

      <div className="admin-fee-layout">
        <section className="admin-fee-card admin-fee-config">
          <header className="admin-fee-card-heading">
            <div><p className="admin-overline">CONFIGURATION</p><h3>Pricing rules</h3></div>
            <span>Changes affect payments started after saving</span>
          </header>
          <div className="form-grid admin-fee-fields">
            <label className="field"><span>Pricing model</span><PillSelect className="input" value={fee.mode || 'flat'} onChange={(e) => setFee({ ...fee, mode: e.target.value, bearer: 'payee' })}><option value="flat">₦50 after pilot (recommended)</option><option value="percentage">Fallback: 0.1% percentage</option></PillSelect></label>
            {flatMode
              ? <>
                  <label className="field"><span>Fee per successful sale (₦)</span><input className="input" type="number" min="1" max="500" step="1" placeholder="e.g. 50" value={flatFee} onChange={(e) => setFlatFee(e.target.value)} /></label>
                  <label className="field"><span>Free successful sales per collector</span><input className="input" type="number" min="0" max="10000" step="1" placeholder="e.g. 5" value={freeSales} onChange={(e) => setFreeSales(e.target.value)} /></label>
                </>
              : <>
                  <label className="field"><span>Fallback fee rate (%)</span><input className="input" type="number" min="0" max="5" step="0.1" placeholder="e.g. 0.1" value={pct} onChange={(e) => setPct(e.target.value)} /></label>
                  <label className="field"><span>Who pays the fee</span><PillSelect className="input" value={fee.bearer || 'payee'} onChange={(e) => setFee({ ...fee, bearer: e.target.value })}><option value="payer">The student, on top of the price</option><option value="payee">The collector, taken from what they receive</option></PillSelect></label>
                </>}
          </div>
          <p className="admin-fee-explanation">{flatMode
            ? <>Launch model: students still pay the item price. After each collector's {freeSales} free successful sales, Swint' charges <span className="currency">{naira(estimatedFeeKobo)}</span> per successful sale and deducts it from the collector's settlement.</>
            : <>Fallback model: on a ₦10,000 item the fee is <span className="currency">{naira(estimatedFeeKobo)}</span>. A new rate applies to payments started from now on.</>}</p>
          <div className="cta admin-fee-actions">
            {flatMode
              ? <button className="btn btn-primary" onClick={() => save({ ...fee, mode: 'flat', bearer: 'payee', flat_fee_kobo: Math.round(parseFloat(flatFee || '50') * 100), free_successful_sales: Math.max(0, parseInt(freeSales || '100', 10)) }, 'Flat fee pilot settings saved.')}>Save launch pricing</button>
              : <button className="btn btn-primary" onClick={() => save({ ...fee, mode: 'percentage', percent_bps: bps, bearer: fee.bearer || 'payee' }, 'Fallback percentage settings saved.')}>Save fallback pricing</button>}
            <button className="btn btn-ghost" onClick={() => save({ enabled: true, mode: 'percentage', percent_bps: 10, bearer: 'payee', flat_fee_kobo: 5000, free_successful_sales: 100, provider_fee_estimates_enabled: fee.provider_fee_estimates_enabled, provider_fee_estimate: fee.provider_fee_estimate }, 'Restored the current 0.1% fallback model.')}>Restore fallback</button>
          </div>
          {msg && <p className="ok admin-fee-message" role="status">{msg}</p>}
        </section>

        <section className="admin-fee-card admin-fee-config">
          <header className="admin-fee-card-heading">
            <div><p className="admin-overline">PAYMENT PROVIDER FEES</p><h3>Student-paid provider fee</h3></div>
            <span>One fee rule for Paystack, OPay and Flutterwave</span>
          </header>
          <div className="admin-fee-control">
            <div>
              <span className={`admin-fee-state ${fee.provider_fee_estimates_enabled ? 'is-enabled' : 'is-disabled'}`}>{fee.provider_fee_estimates_enabled ? 'Enabled' : 'Off'}</span>
              <p>{fee.provider_fee_estimates_enabled ? 'Adds the configured fee to student checkout' : 'Collectors cover provider fees; payments continue normally'}</p>
            </div>
            <button
              role="switch"
              aria-checked={fee.provider_fee_estimates_enabled === true}
              className={'fee-toggle' + (fee.provider_fee_estimates_enabled ? ' on' : '')}
              onClick={() => save({ ...fee, provider_fee_estimates_enabled: fee.provider_fee_estimates_enabled !== true }, fee.provider_fee_estimates_enabled ? 'Provider fee estimate switched off. Collectors cover provider fees.' : 'Provider fee estimate switched on for all providers.')}
            ><span className="knob" /><span className="sr">Apply a provider fee to student checkout</span></button>
          </div>
          <p className="admin-fee-explanation">When off, no provider estimate is required and payers and collectors continue through Swint normally. When on, enter one estimate used for all providers. The collector absorbs any difference from the actual processing fee.</p>
          <div className="form-grid admin-fee-fields">
            {(() => {
              const estimate = fee.provider_fee_estimate || { percent_bps: 0, fixed_kobo: 0, cap_kobo: 0 };
              return <>
                <label className="field"><span>Estimated rate (%)</span><input className="input" type="number" min="0" max="10" step="0.01" value={(Number(estimate.percent_bps || 0) / 100).toFixed(2)} onChange={(event) => updateProviderEstimate('percent_bps', Math.round(Number(event.target.value || 0) * 100))} /></label>
                <label className="field"><span>Fixed fee (₦)</span><input className="input" type="number" min="0" max="5000" step="0.01" value={(Number(estimate.fixed_kobo || 0) / 100).toFixed(2)} onChange={(event) => updateProviderEstimate('fixed_kobo', Math.round(Number(event.target.value || 0) * 100))} /></label>
                <label className="field"><span>Fee cap (₦; 0 = no cap)</span><input className="input" type="number" min="0" max="5000" step="0.01" value={(Number(estimate.cap_kobo || 0) / 100).toFixed(2)} onChange={(event) => updateProviderEstimate('cap_kobo', Math.round(Number(event.target.value || 0) * 100))} /></label>
              </>;
            })()}
          </div>
          <button className="btn btn-primary" onClick={saveProviderEstimate}>Save provider fee</button>
        </section>

        <aside className="admin-fee-card admin-fee-preview">
          <p className="admin-overline">LIVE PREVIEW</p>
          <h3>On a ₦10,000 item</h3>
          <div className="admin-fee-preview-total">
            <span>Student pays</span>
            <b>{naira(studentTotalKobo)}</b>
            <small>{studentPaysFee ? 'Fee added at checkout' : 'Fee does not increase the item price'}</small>
          </div>
          <dl className="admin-fee-summary">
            <div><dt>Swint' fee</dt><dd>{naira(estimatedFeeKobo)}</dd></div>
            <div><dt>Fee covered by</dt><dd>{!fee.enabled ? 'No one' : studentPaysFee ? 'Student' : 'Collector'}</dd></div>
            <div><dt>Applies</dt><dd>{feeTiming}</dd></div>
          </dl>
          <p className="admin-fee-preview-note">Illustrative only. Actual fees follow the saved pricing rule and successful-sale count.</p>
        </aside>
      </div>
    </div>
  );
}

function PaymentMethods() {
  const [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [credentialStatus, setCredentialStatus] = useState(null);
  const [credentialStatusError, setCredentialStatusError] = useState('');

  useEffect(() => {
    sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle()
      .then(({ data, error: loadError }) => {
        if (loadError || !data) setError(`Could not load payment methods${loadError ? `: ${loadError.message}` : '. Apply migration 016 first.'}`);
        else setSettings(data.value);
      });
    invokeFunction('gateway-admin', { action: 'status' })
      .then((result) => {
        setCredentialStatus(result.credentials);
        setCredentialStatusError('');
      })
      .catch((statusError) => setCredentialStatusError(`Could not check server credential status: ${statusError.message}`));
  }, []);

  const toggleProvider = async (key, label) => {
    const next = { ...settings, [key]: settings[key] !== true };
    setBusy(true);
    setError('');
    setMessage('');
    const { data, error: saveError } = await sb.from('platform_settings').update({
      value: next,
      updated_at: new Date().toISOString(),
    }).eq('key', 'payments').select('value').single();
    if (saveError) setError(`Could not update ${label} availability: ${saveError.message}`);
    else {
      setSettings(data.value);
      setMessage(next[key]
        ? `${label} is enabled for new payment checkouts.`
        : `${label} is disabled for new payment checkouts. Existing payment attempts can still settle.`);
    }
    setBusy(false);
  };

  const providers = [
    { key: 'paystack_enabled', id: 'paystack', label: 'Paystack', kind: 'PRIMARY CHECKOUT', description: 'Routes each payment to the collector’s Paystack subaccount.', routing: "Collector's Paystack subaccount" },
    { key: 'opay_enabled', id: 'opay', label: 'OPay', kind: 'OPTIONAL CHECKOUT', description: 'Students can choose OPay for new payment checkouts; settlements are paid out later.', routing: 'Platform balance and manual payout' },
    { key: 'flutterwave_enabled', id: 'flutterwave', label: 'Flutterwave', kind: 'OPTIONAL CHECKOUT', description: 'Routes payments to the collector’s Flutterwave subaccount. Requires server-side Flutterwave credentials.', routing: "Collector's Flutterwave subaccount" },
  ];
  const isEnabled = (key) => key === 'paystack_enabled'
    ? settings?.[key] !== false
    : settings?.[key] === true;
  const enabledCount = providers.filter((provider) => isEnabled(provider.key)).length;

  return (
    <div className="admin-payment-methods">
      <section className="admin-payment-overview">
        <div>
          <p className="admin-overline">CHECKOUT CONFIGURATION</p>
          <h2>Payment provider availability</h2>
          <p>Choose which payment methods students can use for new checkouts.</p>
        </div>
        <div className="admin-payment-count" aria-live="polite">
          <span>Available providers</span>
          <b>{settings ? `${enabledCount} / ${providers.length}` : '—'}</b>
          <small>{settings ? 'of 3 supported methods' : 'Waiting for settings'}</small>
        </div>
      </section>

      <div className="admin-payment-provider-grid">
        {providers.map((provider) => {
          const enabled = isEnabled(provider.key);
          return (
            <article className={`admin-payment-provider admin-payment-provider--${provider.id}`} key={provider.id}>
              <header className="admin-payment-provider-header">
                <PaymentProviderLogo provider={provider.id} />
                <span className={`admin-payment-status ${settings ? enabled ? 'is-enabled' : 'is-paused' : 'is-loading'}`}><i />{settings ? enabled ? 'Enabled' : 'Paused' : 'Loading'}</span>
              </header>
              <div className="admin-payment-provider-intro">
                <p className="admin-overline">{provider.kind}</p>
                <h3>{provider.label}</h3>
                <p>{provider.description}</p>
              </div>
              <dl className="admin-payment-details">
                <div><dt>Availability</dt><dd>{settings ? enabled ? 'On for new checkouts' : 'Paused for new checkouts' : 'Loading settings'}</dd></div>
                <div><dt>Server credentials</dt><dd>{credentialStatus ? credentialStatus[provider.id] ? `Configured${provider.id === 'opay' ? ` · ${credentialStatus.opay_environment}` : ''}` : 'Missing' : 'Checking'}</dd></div>
                <div><dt>Payment routing</dt><dd>{provider.routing}</dd></div>
              </dl>
              <div className="admin-payment-toggle-row">
                <div><b>Allow new {provider.label} checkouts</b><small>Existing attempts and callbacks can still settle.</small></div>
                <button type="button" role="switch" aria-label={`Enable ${provider.label} payments`} aria-checked={enabled}
                  className={'fee-toggle' + (enabled ? ' on' : '')} onClick={() => toggleProvider(provider.key, provider.label)} disabled={busy || !settings}>
                  <span className="knob" />
                </button>
              </div>
              <p className="admin-payment-toggle-hint">Turning {provider.label} off prevents new checkouts with this method, including for items that previously accepted it.</p>
            </article>
          );
        })}
      </div>

      <section className="admin-payment-notice">
        <CheckCircle2 size={20} aria-hidden="true" />
        <div><b>Changes apply to new payment attempts.</b><p>Turning a provider off does not cancel checkouts already started or stop callbacks from settling existing payments. API keys and webhook secrets are stored server-side in Supabase Edge Function Secrets; Swint never displays or stores their values.</p></div>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {credentialStatusError && <p className="error" role="alert">{credentialStatusError}</p>}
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
  const [announcementSchools, setAnnouncementSchools] = useState([]);
  const [announcementForm, setAnnouncementForm] = useState({
    body: '',
    scope: 'all',
    target_role: 'student',
    target_school_id: '',
    recipient_email: '',
  });
  const [announcementBusy, setAnnouncementBusy] = useState(false);
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [announcementError, setAnnouncementError] = useState('');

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

  useEffect(() => {
    sb.from('schools').select('id,short_name,name').eq('active', true).order('short_name')
      .then(({ data, error: loadError }) => {
        if (loadError) setAnnouncementError(`Could not load institutions: ${loadError.message}`);
        else setAnnouncementSchools(data || []);
      });
  }, []);

  const updateSocial = (key, value) => setForm((current) => ({ ...current, socials: { ...current.socials, [key]: value } }));
  const createFaviconVariant = async (file, size) => {
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not prepare the favicon image.');
      const scale = Math.min(size / image.width, size / image.height);
      const width = Math.round(image.width * scale);
      const height = Math.round(image.height * scale);
      context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Your browser could not export the favicon image.'));
        }, 'image/png');
      });
    } finally {
      image.close();
    }
  };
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
    if (file.size > 20 * 1024 * 1024) {
      setError('Favicons must be 20 MB or smaller.');
      return;
    }
    setError('');
    setMessage('');
    setUploading('favicon');
    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const uploadId = crypto.randomUUID();
    const paths = [];
    try {
      const variants = await Promise.all([180, 192, 512].map(async (size) => ({
        size,
        path: `site-favicon/${uploadId}-${size}.png`,
        blob: await createFaviconVariant(file, size),
      })));
      const sourcePath = `site-favicon/${uploadId}.${extension}`;
      const uploads = [
        { path: sourcePath, blob: file, contentType: file.type },
        ...variants.map(({ path, blob }) => ({ path, blob, contentType: 'image/png' })),
      ];
      for (const upload of uploads) {
        const { error: uploadError } = await sb.storage.from('site-assets').upload(upload.path, upload.blob, {
          contentType: upload.contentType,
          cacheControl: '0',
        });
        if (uploadError) throw uploadError;
        paths.push(upload.path);
      }
      const urlFor = (path) => sb.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
      const icons = Object.fromEntries(variants.map(({ size, path }) => [
        size === 180 ? 'apple' : `pwa${size}`,
        urlFor(path),
      ]));
      const next = { ...form, faviconUrl: urlFor(sourcePath), faviconIcons: icons };
      await saveSettings(next);
      setForm(next);
      setMessage('Favicon updated in open Swint pages. Installed-app icons refresh when each platform checks the updated manifest; some home-screen icons may need to be re-added.');
    } catch (uploadError) {
      let cleanupWarning = '';
      if (paths.length) {
        try {
          const { error: cleanupError } = await sb.storage.from('site-assets').remove(paths);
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
      next.faviconIcons = DEFAULT_SITE_SETTINGS.faviconIcons;
      await saveSettings(next);
      setForm(next);
      setMessage("The default Swint' favicon has been restored. Installed-app icons refresh when each platform checks the updated manifest.");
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

  const publishAnnouncement = async (event) => {
    event.preventDefault();
    setAnnouncementError('');
    setAnnouncementMessage('');
    const body = announcementForm.body.trim();
    if (!body) {
      setAnnouncementError('Enter announcement content.');
      return;
    }
    const needsSchool = announcementForm.scope === 'institution'
      || (announcementForm.scope === 'role' && announcementForm.target_role !== 'super_admin');
    if (needsSchool && !announcementForm.target_school_id) {
      setAnnouncementError('Choose an institution.');
      return;
    }
    if (announcementForm.scope === 'user' && !announcementForm.recipient_email.trim()) {
      setAnnouncementError('Enter the account email.');
      return;
    }
    setAnnouncementBusy(true);
    try {
      const { data: announcementId, error: publishError } = await sb.rpc('create_platform_announcement', {
        p_title: 'Important Notice',
        p_body: body,
        p_scope: announcementForm.scope,
        p_target_role: announcementForm.scope === 'role' ? announcementForm.target_role : null,
        p_target_school_id: needsSchool ? announcementForm.target_school_id : null,
        p_recipient_email: announcementForm.scope === 'user' ? announcementForm.recipient_email.trim() : null,
      });
      if (publishError) throw publishError;
      setAnnouncementForm((current) => ({ ...current, body: '', recipient_email: '' }));
      setAnnouncementMessage('Announcement published.');
      if (announcementId) {
        try {
          await invokeFunction('send-notifications', { announcement_id: announcementId });
        } catch (pushError) {
          console.warn('Announcement published, but push delivery was unavailable:', pushError);
        }
      }
    } catch (publishError) {
      setAnnouncementError(`Could not publish announcement: ${publishError.message}`);
    } finally {
      setAnnouncementBusy(false);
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
          <label className="field"><span>Global site theme</span>
            <PillSelect className="input" value={form.theme} onChange={(event) => setForm({ ...form, theme: event.target.value })}>
              {THEMES.map((theme) => <option key={theme.id} value={theme.id}>{theme.name} — {theme.heading} / {theme.body}</option>)}
            </PillSelect>
            <small className="note">Applies to the public landing page and every user account.</small>
            <span className="theme-swatches" aria-label="Theme color preview">
              {THEMES.find((theme) => theme.id === form.theme)?.colors.map((color) => <i key={color} style={{ backgroundColor: color }} />)}
            </span>
          </label>
          <label className="field"><span>Landing headline</span><input className="input" placeholder="Write the main page headline" value={form.heroTitle} maxLength={140} onChange={(event) => setForm({ ...form, heroTitle: event.target.value })} required /></label>
          <label className="field"><span>Landing introduction</span><textarea className="input area" rows="3" placeholder="Introduce the platform to visitors" value={form.heroLead} maxLength={360} onChange={(event) => setForm({ ...form, heroLead: event.target.value })} required /></label>
          <label className="field"><span>Footer description</span><textarea className="input area" rows="2" placeholder="Add a short description for the footer" value={form.footerBlurb} maxLength={240} onChange={(event) => setForm({ ...form, footerBlurb: event.target.value })} required /></label>
          <label className="field ambient-volume-setting">
            <span className="ambient-volume-setting-label">Ambient audio volume <output htmlFor="ambient-audio-volume">{Math.round(Number(form.ambientAudioVolume ?? DEFAULT_AMBIENT_AUDIO_VOLUME) * 100)}%</output></span>
            <input
              id="ambient-audio-volume"
              type="range"
              min="0"
              max={Math.round(MAX_AMBIENT_AUDIO_VOLUME * 100)}
              step="1"
              value={Math.round(Number(form.ambientAudioVolume ?? DEFAULT_AMBIENT_AUDIO_VOLUME) * 100)}
              onChange={(event) => setForm((current) => ({ ...current, ambientAudioVolume: Number(event.target.value) / 100 }))}
            />
            <small className="note">Sets the shared volume for the landing and sign-in pages, from muted to 15%. The default is 7%; saved changes update open pages while audio is playing.</small>
          </label>
          <div className="field ambient-audio-enable-setting">
            <span>Ambient sound</span>
            <button
              className={`fee-toggle${form.ambientAudioEnabled ? ' on' : ''}`}
              type="button"
              aria-label={form.ambientAudioEnabled ? 'Disable ambient sound for all accounts' : 'Enable ambient sound for all accounts'}
              aria-pressed={form.ambientAudioEnabled === true}
              onClick={() => setForm((current) => ({ ...current, ambientAudioEnabled: current.ambientAudioEnabled !== true }))}
            >
              <span className="knob" />
            </button>
            <small className="note">{form.ambientAudioEnabled ? 'Enabled for all accounts.' : 'Disabled for all accounts.'} Turning it on adds the volume control and allows users to choose whether ambient sound plays.</small>
          </div>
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
            <small className="note">Square JPG, PNG or WebP; maximum 20 MB. Uploading updates browser tabs. Installed PWA icons use the install-time icon.</small>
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
            <label className="field"><span>Public support email</span><input className="input" type="email" placeholder="support@example.com" value={form.supportEmail} onChange={(event) => setForm({ ...form, supportEmail: event.target.value })} /></label>
            <label className="field"><span>WhatsApp number (with country code)</span><input className="input" type="tel" placeholder="e.g. +234 801 234 5678" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} /></label>
          </div>
          <div className="form-grid">
            {['x', 'instagram', 'facebook', 'github'].map((platform) => (
              <label className="field" key={platform}><span>{platform} profile URL</span><input className="input" type="url" placeholder="Leave blank until the account is ready" value={form.socials[platform]} onChange={(event) => updateSocial(platform, event.target.value)} /></label>
            ))}
          </div>
          <label className="field"><span>Marquee brands and logos (one name per line)</span><textarea className="input area" rows="4" placeholder={'One brand per line, e.g. Paystack'} value={bankText} onChange={(event) => setBankText(event.target.value)} /><small className="note">The same lineup appears on both rows; the second row moves in the opposite direction. Repeated names are removed when saved.</small></label>
          <label className="checks"><input type="checkbox" checked={form.banksEnabled} onChange={(event) => setForm({ ...form, banksEnabled: event.target.checked })} /><span>Show the two moving bank and partner-brand rows</span></label>
          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="ok" role="status">{message}</p>}
          <button className="btn btn-primary" disabled={saving || !settingsReady}>{saving ? 'Saving...' : 'Save site settings'}</button>
        </form>
      </section>

      <section className="panel">
        <h2>Publish announcement</h2>
        <p className="note">Publish the Important Notice shown to users in Alerts.</p>
        <form className="stack" onSubmit={publishAnnouncement}>
          <label className="field">
            <span>Audience</span>
            <PillSelect className="input" value={announcementForm.scope} onChange={(event) => setAnnouncementForm((current) => ({ ...current, scope: event.target.value }))}>
              <option value="all">All accounts</option>
              <option value="institution">An institution</option>
              <option value="role">A role</option>
              <option value="user">One account</option>
            </PillSelect>
          </label>
          {(announcementForm.scope === 'institution' || (announcementForm.scope === 'role' && announcementForm.target_role !== 'super_admin')) && (
            <label className="field">
              <span>Institution</span>
              <PillSelect className="input" value={announcementForm.target_school_id} onChange={(event) => setAnnouncementForm((current) => ({ ...current, target_school_id: event.target.value }))} required>
                <option value="">Choose an institution</option>
                {announcementSchools.map((school) => <option key={school.id} value={school.id}>{school.short_name} · {school.name}</option>)}
              </PillSelect>
            </label>
          )}
          {announcementForm.scope === 'role' && (
            <label className="field">
              <span>Role</span>
              <PillSelect className="input" value={announcementForm.target_role} onChange={(event) => setAnnouncementForm((current) => ({ ...current, target_role: event.target.value, target_school_id: event.target.value === 'super_admin' ? '' : current.target_school_id }))}>
                {['student', 'lecturer', 'institution_admin', 'super_admin'].map((role) => <option key={role} value={role}>{role.replaceAll('_', ' ')}</option>)}
              </PillSelect>
            </label>
          )}
          {announcementForm.scope === 'user' && (
            <label className="field"><span>Account email</span><input className="input" type="email" autoComplete="email" placeholder="name@example.com" value={announcementForm.recipient_email} onChange={(event) => setAnnouncementForm((current) => ({ ...current, recipient_email: event.target.value }))} required /></label>
          )}
          <label className="field"><span>Announcement message ({announcementForm.body.length}/10,000 characters)</span><textarea className="input area publish-announcement-textarea" rows="5" maxLength={10000} placeholder="Write the announcement message" value={announcementForm.body} onChange={(event) => setAnnouncementForm((current) => ({ ...current, body: event.target.value }))} required /></label>
          {announcementError && <p className="error" role="alert">{announcementError}</p>}
          {announcementMessage && <p className="ok" role="status">{announcementMessage}</p>}
          <button className="btn btn-primary publish-announcement-button" type="submit" disabled={announcementBusy}>{announcementBusy ? 'Publishing...' : 'Publish announcement'}</button>
        </form>
      </section>

      <section className="panel">
        <h2>Campus testimonials</h2>
        <p className="note">Add real quotes only. New entries stay unpublished until you choose to publish them.</p>
        <form className="stack testimonial-admin-form" onSubmit={addTestimonial}>
          <label className="field"><span>Quote</span><textarea className="input area" rows="3" placeholder="Enter the approved testimonial quote" value={story.quote} maxLength={800} onChange={(event) => setStory({ ...story, quote: event.target.value })} required /></label>
          <div className="form-grid">
            <label className="field"><span>Name to display</span><input className="input" placeholder="Enter their display name" value={story.display_name} maxLength={100} onChange={(event) => setStory({ ...story, display_name: event.target.value })} required /></label>
            <label className="field"><span>Role</span><input className="input" placeholder="e.g. Student" value={story.role} maxLength={100} onChange={(event) => setStory({ ...story, role: event.target.value })} required /></label>
            <label className="field wide"><span>Institution</span><input className="input" placeholder="Enter their institution" value={story.institution} maxLength={160} onChange={(event) => setStory({ ...story, institution: event.target.value })} required /></label>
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
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();

  const load = useCallback(async () => {
    setError('');
    try {
      const peopleResult = await sb.from('profiles')
        .select('id,display_name,full_name,email,role,primary_role,available_roles,approved,disabled_at,school_id')
        .in('role', ['student', 'lecturer', 'institution_admin', 'general_course_rep', 'non_academic_staff'])
        .order('display_name');
      if (peopleResult.error) throw peopleResult.error;
      setPeople(await attachSchoolsToProfiles(peopleResult.data || []));
    } catch (loadError) {
      console.error('Could not load account administration:', loadError);
      setError(`Could not load accounts: ${loadError.message}`);
      setPeople([]);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleAccount = async (person) => {
    const enabled = Boolean(person.disabled_at);
    setBusy(person.id);
    setError('');
    setMessage('');
    try {
      await rpc('admin_set_account_enabled', { p_profile_id: person.id, p_enabled: enabled });
      setMessage(`${person.display_name || person.full_name}'s account is ${enabled ? 'enabled' : 'disabled'}.`);
      await load();
    } catch (actionError) {
      setError(`Could not ${enabled ? 'enable' : 'disable'} the account: ${actionError.message}`);
    } finally {
      setBusy('');
    }
  };

  const permanentlyDeleteAccount = async (person) => {
    const confirmed = await confirm({
      title: 'Permanently delete this account?',
      message: `Permanently delete ${person.display_name || person.full_name} (${person.email}) from Swint, including their Firebase Authentication account and linked Swint' records? This cannot be undone. This will not reverse or delete payment records held by payment providers.`,
      confirmLabel: 'Permanently delete',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;
    setError('');
    setMessage('');
    setBusy(person.id);
    try {
      await invokeFunction('admin-delete-account', { profile_id: person.id });
      setMessage(`${person.display_name || person.full_name}'s Firebase Authentication account, Swint' profile, and linked Swint' data were permanently deleted.`);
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

  const removeStaleProfile = async (person) => {
    const busyKey = `${person.id}:stale-profile`;
    const confirmed = await confirm({
      title: 'Remove stale Swint profile?',
      message: `Remove ${person.display_name || person.full_name} (${person.email}) and linked Swint' records without contacting Firebase? Use this only if you have already confirmed that this person’s Firebase Authentication account was deleted. This cannot be undone and will not reverse provider-side payments.`,
      confirmLabel: 'Remove stale profile',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;
    setError('');
    setMessage('');
    setBusy(busyKey);
    try {
      await invokeFunction('admin-delete-account', { profile_id: person.id, auth_already_deleted: true });
      setMessage(`${person.display_name || person.full_name}'s stale Swint profile and linked Swint' data were deleted. Firebase Authentication was not contacted.`);
      await load();
    } catch (deleteError) {
      try {
        await load();
      } catch (refreshError) {
        console.error('Could not refresh account state after a failed cleanup:', refreshError);
      }
      setError(`Could not remove the stale profile: ${deleteError.message}`);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="stack">
      <SuperAdminInvites />
      <InstitutionAdminInvites />
      <section className="panel">
        <h2>People management</h2>
        <p className="note">Manage students, lecturers, Institution Admins, General Course Reps, and non-academic staff in one place. Disabling blocks new sessions while retaining data. Permanent deletion removes the Firebase Authentication account, Swint' profile, and linked Swint' records; it does not reverse or delete provider-side payments. Pending, flagged, or unpaid payouts block deletion. Use the separate stale-profile action only after confirming the Firebase Authentication account is already deleted.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="ok" role="status">{message}</p>}
        {people === null ? <p role="status">Loading accounts...</p> : people.length === 0 ? <Empty>No accounts were found.</Empty> : (
          <Table className="people-management-table" head={['Person', 'Institution', 'Access', 'Permanent deletion']}>
            {people.map((person) => (
              <tr key={person.id}>
                <td data-label="Person"><div><b>{person.display_name || person.full_name}</b><br /><small>{person.email}</small><br /><small>Roles: {[...new Set([person.primary_role, person.role, ...(Array.isArray(person.available_roles) ? person.available_roles : [])].filter(Boolean))].map((role) => role.replaceAll('_', ' ')).join(' · ')}{person.role === 'lecturer' && !person.approved ? ' · awaiting approval' : ''}</small></div></td>
                <td data-label="Institution"><div>{person.school?.short_name || 'No institution'}<br /><small>{person.school?.name}</small></div></td>
                <td data-label="Access"><button className={`btn btn-sm ${person.disabled_at ? 'btn-ghost' : 'btn-primary'} people-action-button`} disabled={Boolean(busy)} onClick={() => toggleAccount(person)}>{person.disabled_at ? 'Enable access' : 'Disable access'}</button></td>
                <td data-label="Permanent deletion">
                  <div className="stack">
                    <button className="btn btn-ghost btn-sm danger-button people-action-button" disabled={Boolean(busy)} onClick={() => permanentlyDeleteAccount(person)}>{busy === person.id ? 'Deleting...' : 'Permanently delete'}</button>
                    <button className="btn btn-ghost btn-sm people-action-button" disabled={Boolean(busy)} onClick={() => removeStaleProfile(person)}>{busy === `${person.id}:stale-profile` ? 'Removing...' : 'Auth deleted? Clean up profile'}</button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      {confirmationDialog}
    </div>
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
            <label><span>1. Enter the exact item title: <b>{confirmItem.title}</b></span><input className="input" placeholder="Enter the item title exactly" value={answers.title} onChange={(event) => setAnswers({ ...answers, title: event.target.value })} required /></label>
            <label><span>2. Enter the item's ID: <b className="mono">{confirmItem.id}</b></span><input className="input mono" placeholder="Enter the item ID exactly" value={answers.id} onChange={(event) => setAnswers({ ...answers, id: event.target.value })} required /></label>
            <label><span>3. Type DELETE PERMANENTLY</span><input className="input" placeholder="DELETE PERMANENTLY" value={answers.phrase} onChange={(event) => setAnswers({ ...answers, phrase: event.target.value })} required /></label>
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
  const [resetConfirmation, setResetConfirmation] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();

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
    const confirmed = await confirm({
      title: 'Permanently clear activity?',
      message: `Permanently delete Swint' activity created from ${startLabel} through now? Payment records will be removed from this database, but payments will not be reversed with providers. Accounts, institutions, academic directory entries, site settings and testimonials will be kept. This cannot be undone.`,
      confirmLabel: 'Clear activity',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;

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

  const resetTestingData = async (event) => {
    event.preventDefault();
    setResetError('');
    setResetMessage('');
    if (resetConfirmation !== 'RESET SWINT TEST DATA') {
      setResetError('Type RESET SWINT TEST DATA exactly to continue.');
      return;
    }

    setResetBusy(true);
    try {
      const result = await invokeFunction('admin-reset-testing-data', {
        confirmation: resetConfirmation,
      });
      setResetMessage(
        `Reset complete: ${Number(result.firebase_accounts_deleted) || 0} Firebase accounts, ${Number(result.profiles_deleted) || 0} Swint' profiles, ${Number(result.payments_deleted) || 0} payments, ${Number(result.items_deleted) || 0} items, ${Number(result.courses_deleted) || 0} courses, and ${Number(result.support_requests_deleted) || 0} support requests removed. The 30-institution test catalog was restored.${result.image_cleanup_warning ? ` ${result.image_cleanup_warning}` : ''}`,
      );
      setResetConfirmation('');
    } catch (resetError) {
      setResetError(`Could not reset test data: ${resetError.message}`);
    } finally {
      setResetBusy(false);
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
      <div className="activity-cleanup-reset">
        <h3>Reset the entire test environment</h3>
        <p className="note">This permanently deletes every non-Super-Admin Firebase account and Swint' profile, all payments and activity, and the current academic directory. It keeps all Super Admin accounts, institutions, site settings, and testimonials, then restores editable test-starter faculties, departments, programmes, and cohorts for 20 universities and 10 polytechnics. Paystack, OPay, Flutterwave, and bank records are not reversed or deleted. The Supabase Edge Function needs Firebase service-account credentials (`FIREBASE_SERVICE_ACCOUNT_JSON`, or `FIREBASE_SERVICE_ACCOUNT_EMAIL` plus `FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY`); keep them server-side, never in the client app.</p>
        <form className="activity-cleanup-form" onSubmit={resetTestingData}>
          <label className="field" htmlFor="full-test-reset-confirmation">
            <span>Type RESET SWINT TEST DATA to confirm</span>
            <input id="full-test-reset-confirmation" className="input" type="text" autoComplete="off" placeholder="RESET SWINT TEST DATA" value={resetConfirmation} onChange={(event) => setResetConfirmation(event.target.value)} required />
          </label>
          <button className="btn btn-primary danger-button" type="submit" disabled={resetBusy || resetConfirmation !== 'RESET SWINT TEST DATA'}>
            {resetBusy ? 'Resetting test environment...' : 'Reset all test data'}
          </button>
        </form>
        {resetError && <p className="error" role="alert">{resetError}</p>}
        {resetMessage && <p className="ok" role="status">{resetMessage}</p>}
      </div>
        {confirmationDialog}
    </section>
  );
}

export function LecturerApprovals({ fixedSchoolId = '' }) {
  const [pending, setPending] = useState(null);
  const [approved, setApproved] = useState([]);
  const [revoked, setRevoked] = useState([]);
  const [photoUrls, setPhotoUrls] = useState({});
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();
  const load = useCallback(async () => {
    try {
      const reviewableRoles = fixedSchoolId ? ['lecturer'] : ['lecturer', 'non_academic_staff'];
      let pendingQuery = sb.from('profiles').select('id,full_name,email,school_id,role,identity_photo_path')
        .in('role', reviewableRoles).eq('lecturer_approval_status', 'pending').is('disabled_at', null);
      let approvedQuery = sb.from('profiles').select('id,full_name,email,school_id,role,identity_photo_path')
        .in('role', reviewableRoles).eq('lecturer_approval_status', 'approved').is('disabled_at', null);
      let revokedQuery = sb.from('profiles').select('id,full_name,email,school_id,role,identity_photo_path')
        .in('role', reviewableRoles).eq('lecturer_approval_status', 'revoked').is('disabled_at', null);
      if (fixedSchoolId) {
        pendingQuery = pendingQuery.eq('school_id', fixedSchoolId);
        approvedQuery = approvedQuery.eq('school_id', fixedSchoolId);
        revokedQuery = revokedQuery.eq('school_id', fixedSchoolId);
      }
      const [pendingResult, approvedResult, revokedResult] = await Promise.all([
        pendingQuery,
        approvedQuery,
        revokedQuery,
      ]);
      if (pendingResult.error || approvedResult.error || revokedResult.error) {
        throw pendingResult.error || approvedResult.error || revokedResult.error;
      }
      const [pendingRows, approvedRows, revokedRows] = await Promise.all([
        attachSchoolsToProfiles(pendingResult.data || []),
        attachSchoolsToProfiles(approvedResult.data || []),
        attachSchoolsToProfiles(revokedResult.data || []),
      ]);
      setError('');
      setPending(pendingRows);
      setApproved(approvedRows);
      setRevoked(revokedRows);
      setPhotoUrls({});
    } catch (loadError) {
      setError(`Could not load lecturer approvals: ${loadError.message}`);
      setPending([]);
      setApproved([]);
      setRevoked([]);
    }
  }, [fixedSchoolId]);
  useEffect(() => {
    load();
    let hasConnected = false;
    const channel = sb
      .channel(`lecturer-approval-review:${fixedSchoolId || 'all'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => { load(); })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && hasConnected) load();
        if (status === 'SUBSCRIBED') hasConnected = true;
      });
    const fallbackRefresh = window.setInterval(load, 30000);
    return () => {
      window.clearInterval(fallbackRefresh);
      sb.removeChannel(channel);
    };
  }, [fixedSchoolId, load]);
  const review = async (id, decision) => {
    setError('');
    const applicant = [...(pending || []), ...approved, ...revoked].find((row) => row.id === id);
    const applicantLabel = applicant?.role === 'non_academic_staff' ? 'staff application' : 'lecturer request';
    if (decision !== 'approve' || applicant?.role === 'non_academic_staff') {
      const grantingStaffRole = decision === 'approve' && applicant?.role === 'non_academic_staff';
      const confirmed = await confirm({
        title: grantingStaffRole
          ? 'Grant the non-academic staff role?'
          : decision === 'reject' ? `Decline ${applicantLabel}?` : `Revoke ${applicantLabel} approval?`,
        message: grantingStaffRole
          ? 'This enables the applicant’s non-academic staff account. Their private identity photo will be deleted after 48 hours.'
          : decision === 'reject'
          ? 'This application will be declined and its identity photo will be deleted immediately.'
          : 'This staff member will lose approval and the identity photo will be deleted immediately.',
        confirmLabel: grantingStaffRole
          ? 'Grant staff role'
          : decision === 'reject' ? 'Decline request' : 'Revoke approval',
        cancelLabel: 'Cancel',
        tone: grantingStaffRole ? 'default' : 'danger',
      });
      if (!confirmed) return;
    }
    setBusyId(id);
    try {
      const { error: reviewError } = await sb.rpc('admin_review_lecturer', {
        p_profile_id: id,
        p_decision: decision,
      });
      if (reviewError) throw reviewError;
      let cleanupMessage = '';
      if (decision !== 'approve' && applicant?.identity_photo_path) {
        try {
          await invokeFunction('applicant-identity-photo', { action: 'delete', profile_id: id });
        } catch (cleanupError) {
          cleanupMessage = `The review decision was saved, but photo removal will be retried automatically: ${cleanupError.message}`;
        }
      }
      await load();
      if (cleanupMessage) setError(cleanupMessage);
    } catch (reviewError) {
      setError(`Could not ${decision} this application: ${reviewError.message}`);
    } finally {
      setBusyId('');
    }
  };
  const viewPhoto = async (id) => {
    setError('');
    try {
      const { url } = await invokeFunction('applicant-identity-photo', { action: 'view', profile_id: id });
      setPhotoUrls((current) => ({ ...current, [id]: url }));
    } catch (photoError) {
      setError(`Could not open this identity photo: ${photoError.message}`);
    }
  };
  const applicantLabel = (applicant) => applicant.role === 'non_academic_staff' ? 'Non-academic staff' : 'Lecturer';
  const applicantDetails = (applicant) => (
    <>
      <div><b>{applicant.full_name}</b><span>{applicant.email}{!fixedSchoolId && ` at ${applicant.school?.short_name}`}</span><small>{applicantLabel(applicant)}</small></div>
      {applicant.identity_photo_path ? photoUrls[applicant.id]
        ? <span className="identity-photo-review"><img src={photoUrls[applicant.id]} alt={`${applicant.full_name}'s identity-review photo`} /><button className="btn btn-ghost btn-sm" type="button" onClick={() => setPhotoUrls((current) => { const next = { ...current }; delete next[applicant.id]; return next; })}>Hide photo</button></span>
        : <button className="btn btn-ghost btn-sm" type="button" onClick={() => viewPhoto(applicant.id)}>View identity photo</button>
        : <small>No identity photo on record.</small>}
    </>
  );
  if (!pending) return <p>Loading...</p>;
  return <section className="panel institution-lecturer-approvals">
    <h2>Lecturer and staff approvals</h2>
    <p className="note">{fixedSchoolId
      ? 'Review lecturer applications for your institution. Non-academic staff roles are granted only by the Super Admin.'
      : 'Review lecturer and non-academic staff applications. Approving a non-academic staff application grants that role and enables the applicant’s staff account.'} Identity photos are private, visible only to authorized administrators, and deleted immediately on rejection or 48 hours after approval.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {pending.length === 0 ? <Empty>No lecturer or staff applications are waiting for approval.</Empty> : (
      <ul className="rows">{pending.map((lecturer) => (<li key={lecturer.id}>
        {applicantDetails(lecturer)}
        <div className="lecturer-approval-actions">
          <button className="btn btn-ghost btn-sm" type="button" disabled={busyId === lecturer.id} onClick={() => review(lecturer.id, 'reject')}>{busyId === lecturer.id ? 'Saving...' : 'Decline request'}</button>
          <button className="btn btn-primary btn-sm" type="button" disabled={busyId === lecturer.id} onClick={() => review(lecturer.id, 'approve')}>{busyId === lecturer.id ? 'Saving...' : lecturer.role === 'non_academic_staff' ? 'Grant staff role' : 'Approve lecturer'}</button>
        </div>
      </li>))}</ul>
    )}
    <h3>Approved staff accounts</h3>
    {approved.length === 0 ? <p className="note">No approved lecturer or staff accounts to revoke.</p> : (
      <ul className="rows">{approved.map((lecturer) => (<li key={lecturer.id}>
        {applicantDetails(lecturer)}
        <button className="btn btn-ghost btn-sm" type="button" disabled={busyId === lecturer.id} onClick={() => review(lecturer.id, 'revoke')}>{busyId === lecturer.id ? 'Saving...' : lecturer.role === 'non_academic_staff' ? 'Revoke staff role' : 'Revoke approval'}</button>
      </li>))}</ul>
    )}
    {revoked.length > 0 && <>
      <h3>Revoked approvals</h3>
      <ul className="rows">{revoked.map((lecturer) => (<li key={lecturer.id}>
        {applicantDetails(lecturer)}
        <button className="btn btn-primary btn-sm" type="button" disabled={busyId === lecturer.id} onClick={() => review(lecturer.id, 'approve')}>{busyId === lecturer.id ? 'Saving...' : lecturer.role === 'non_academic_staff' ? 'Restore staff role' : 'Restore approval'}</button>
      </li>))}</ul>
    </>}
    {confirmationDialog}
  </section>;
}

function AdminAlerts({ onNavigate }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [counts, setCounts] = useState(null);
  const [refreshedAt, setRefreshedAt] = useState(null);
  const [activeOperationIndex, setActiveOperationIndex] = useState(0);
  const [operationDirection, setOperationDirection] = useState('next');
  const rootRef = useRef(null);
  const loadRequest = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequest.current;
    setLoading(true);
    setError('');
    try {
      const [pendingPayments, flaggedPayments, pendingLecturers, openSupport, heldPayouts] = await Promise.all([
        sb.from('payments').select('id', { count: 'exact', head: true }).in('status', ['pending', 'initiated']),
        sb.from('payments').select('id', { count: 'exact', head: true }).not('flag', 'is', null),
        sb.from('profiles').select('id', { count: 'exact', head: true }).in('role', ['lecturer', 'non_academic_staff']).eq('lecturer_approval_status', 'pending'),
        sb.from('support_requests').select('id', { count: 'exact', head: true }).eq('status', 'open').is('recipient_id', null),
        rpc('admin_held'),
      ]);
      if (requestId !== loadRequest.current) return;
      const failedQuery = [pendingPayments, flaggedPayments, pendingLecturers, openSupport].find((result) => result.error);
      if (failedQuery) throw failedQuery.error;
      setCounts({
        pendingPayments: pendingPayments.count || 0,
        flaggedPayments: flaggedPayments.count || 0,
        pendingLecturers: pendingLecturers.count || 0,
        openSupport: openSupport.count || 0,
        heldPayouts: heldPayouts.length,
      });
      setRefreshedAt(new Date());
    } catch (loadError) {
      if (requestId === loadRequest.current) setError(`Could not load alerts: ${loadError.message}`);
    } finally {
      if (requestId === loadRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    let refreshTimer;
    const refreshSoon = () => {
      if (document.visibilityState !== 'visible') return;
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(load, 180);
    };
    const channel = sb.channel('admin-operations-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_requests' }, refreshSoon)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setError('');
          refreshSoon();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setError('Live operation updates are unavailable. Use Refresh to check the latest counts.');
        }
      });
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshSoon();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearTimeout(refreshTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      sb.removeChannel(channel);
    };
  }, [load]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const alertItems = counts ? [
    { label: 'Payments awaiting confirmation', count: counts.pendingPayments, detail: 'Pending or initiated transactions', tab: 'Payments', icon: Clock3 },
    { label: 'Flagged payments', count: counts.flaggedPayments, detail: 'Require review', tab: 'Payments', icon: ShieldAlert },
    { label: 'Lecturer approvals', count: counts.pendingLecturers, detail: 'Accounts waiting for approval', tab: 'Lecturers', icon: UserCheck },
    { label: 'Open support requests', count: counts.openSupport, detail: 'Need an administrator response', tab: 'Support', icon: MessageSquare },
    { label: 'OPay payouts', count: counts.heldPayouts, detail: 'Held payments awaiting payout', tab: 'Payments', icon: Wallet },
  ].filter((item) => item.count > 0) : [];
  const total = alertItems.reduce((sum, item) => sum + item.count, 0);
  useEffect(() => {
    setActiveOperationIndex((index) => Math.min(index, Math.max(alertItems.length - 1, 0)));
  }, [alertItems.length]);
  const activeOperation = alertItems[activeOperationIndex];
  const ActiveOperationIcon = activeOperation?.icon;
  const moveOperation = (offset) => {
    if (!alertItems.length) return;
    setOperationDirection(offset < 0 ? 'previous' : 'next');
    setActiveOperationIndex((index) => (index + offset + alertItems.length) % alertItems.length);
  };
  const selectOperation = (index) => {
    setOperationDirection(index < activeOperationIndex ? 'previous' : 'next');
    setActiveOperationIndex(index);
  };

  return (
    <div className="admin-alerts" ref={rootRef}>
      <button
        type="button"
        className="admin-alert-trigger"
        aria-label={total ? `Open alerts, ${total} items need attention` : 'Open alerts'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={18} aria-hidden="true" />
        <span>Operations</span>
        {total > 0 && <b className="admin-alert-count">{total > 99 ? '99+' : total}</b>}
      </button>
      {open && (
        <section className="admin-alert-popover" role="dialog" aria-label="Operational alerts">
          <div className="admin-alert-heading">
            <div><h2>Operations</h2><small>{refreshedAt ? `Updated ${refreshedAt.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}` : 'Checking platform activity'}</small></div>
            <button type="button" className="admin-alert-refresh" aria-label="Refresh alerts" onClick={load} disabled={loading}>
              <RefreshCw size={16} aria-hidden="true" className={loading ? 'is-spinning' : ''} />
            </button>
            <button type="button" className="admin-alert-refresh" aria-label="Close operations" onClick={() => setOpen(false)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          {error ? <p className="error" role="alert">{error}</p> : loading && !counts ? (
            <p className="admin-alert-empty" role="status">Loading alerts...</p>
          ) : activeOperation ? (
            <div className="testimonial-carousel admin-operation-carousel" aria-label="Platform operations">
              <div className="testimonial-stage">
                <article key={activeOperation.label} className="testimonial-story" data-direction={operationDirection}>
                  <div className="testimonial-card admin-operation-testimonial">
                    <span className="testimonial-story-label">PLATFORM OPERATION {String(activeOperationIndex + 1).padStart(2, '0')}</span>
                    <div className="admin-operation-icon"><ActiveOperationIcon size={22} aria-hidden="true" /></div>
                    <h3>{activeOperation.label}</h3>
                    <div className="testimonial-divider" />
                    <p>{activeOperation.detail}</p>
                    <strong className="admin-operation-count" aria-live="polite">{activeOperation.count.toLocaleString('en-NG')}</strong>
                    <button type="button" className="btn btn-primary admin-operation-action" onClick={() => { onNavigate(activeOperation.tab); setOpen(false); }}>
                      Review operation
                    </button>
                  </div>
                </article>
              </div>
              <nav className="testimonial-controls" aria-label="Operation navigation">
                <button className="testimonial-arrow" type="button" aria-label="Previous operation" onClick={() => moveOperation(-1)} disabled={alertItems.length < 2}><ArrowLeft size={17} aria-hidden="true" /></button>
                <div className="testimonial-pagination" role="group" aria-label="Choose an operation">
                  {alertItems.map((item, index) => (
                    <button
                      className={`testimonial-dot${index === activeOperationIndex ? ' is-active' : ''}`}
                      key={item.label}
                      type="button"
                      aria-label={`Show ${item.label}`}
                      aria-current={index === activeOperationIndex ? 'true' : undefined}
                      onClick={() => selectOperation(index)}
                    />
                  ))}
                  <span className="testimonial-count" aria-live="polite">
                    {String(activeOperationIndex + 1).padStart(2, '0')} / {String(alertItems.length).padStart(2, '0')}
                  </span>
                </div>
                <button className="testimonial-arrow" type="button" aria-label="Next operation" onClick={() => moveOperation(1)} disabled={alertItems.length < 2}><ArrowRight size={17} aria-hidden="true" /></button>
              </nav>
            </div>
          ) : <p className="admin-alert-empty">No outstanding alerts.</p>}
        </section>
      )}
    </div>
  );
}

function CourseRepDues() {
  const [rows, setRows] = useState(null);
  const [profiles, setProfiles] = useState({});
  const [notes, setNotes] = useState({});
  const [filter, setFilter] = useState('pending');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setRows(null);
    setLoadError('');
    setError('');
    try {
      const requests = await fetchAllPages(() => sb.from('items')
        .select('id,title,description,amount_kobo,status,deadline,created_at,rep_approval_status,rep_reviewed_at,rep_review_note,rep_reviewed_by,created_by,course_id,school_id,programme_id,cohort_id,course:courses(code,title,lecturer_name),school:schools(name,short_name),programme:academic_programmes(name),cohort:academic_cohorts(name)')
        .not('rep_approval_status', 'is', null)
        .order('created_at', { ascending: false }));
      const profileIds = [...new Set(requests.flatMap((request) => [request.created_by, request.rep_reviewed_by]).filter(Boolean))];
      let profileMap = {};
      if (profileIds.length) {
        const people = await fetchAllPages(() => sb.from('profiles').select('id,display_name,full_name,email').in('id', profileIds));
        profileMap = Object.fromEntries(people.map((person) => [person.id, person]));
      }
      setProfiles(profileMap);
      setRows(requests);
    } catch (requestError) {
      setLoadError(`Could not load course-rep dues requests: ${requestError.message}`);
      setRows([]);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const review = async (item, decision) => {
    const note = (notes[item.id] || '').trim();
    if (decision === 'reject' && note.length < 5) {
      setError('Enter at least 5 characters explaining why this request is being rejected.');
      return;
    }
    setBusyId(item.id);
    setError('');
    setMessage('');
    try {
      const { error: reviewError } = await sb.rpc('review_course_rep_dues', {
        p_item_id: item.id,
        p_decision: decision,
        p_note: note || null,
      });
      if (reviewError) throw reviewError;
      setMessage(decision === 'approve' ? 'Dues request approved and published to its cohort.' : 'Dues request rejected. The review note is visible in the rep dashboard.');
      await load();
    } catch (reviewError) {
      setError(`Could not ${decision} this request: ${reviewError.message}`);
    } finally {
      setBusyId('');
    }
  };

  const pendingCount = (rows || []).filter((row) => row.rep_approval_status === 'pending').length;
  const visibleRows = (rows || []).filter((row) => {
    if (filter !== 'all' && row.rep_approval_status !== filter) return false;
    const text = [
      row.title, row.description, row.course?.code, row.course?.title,
      row.school?.name, row.school?.short_name, row.programme?.name, row.cohort?.name,
      profiles[row.created_by]?.display_name, profiles[row.created_by]?.full_name, profiles[row.created_by]?.email,
    ].filter(Boolean).join(' ').toLowerCase();
    return text.includes(query.trim().toLowerCase());
  });

  return (
    <div className="admin-rep-dues">
      <div className="admin-rep-dues-summary">
        <div className="admin-rep-dues-metric">
          <span className="admin-rep-dues-metric-icon"><Clock3 size={18} aria-hidden="true" /></span>
          <div><span>Awaiting review</span><b>{rows === null ? '—' : pendingCount.toLocaleString('en-NG')}</b></div>
        </div>
        <div className="admin-rep-dues-metric">
          <span className="admin-rep-dues-metric-icon"><BookOpen size={18} aria-hidden="true" /></span>
          <div><span>All requests</span><b>{rows === null ? '—' : rows.length.toLocaleString('en-NG')}</b></div>
        </div>
        <p className="admin-rep-dues-policy"><b>Approval policy</b><span>Every request remains closed until a Super Admin approves it. Approved funds are routed to the appointed course rep.</span></p>
      </div>
      <div className="admin-rep-dues-toolbar">
        <label className="admin-rep-dues-search">
          <Search size={17} aria-hidden="true" />
          <input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search rep, course, school or reason" aria-label="Search course-rep dues requests" />
        </label>
        <PillSelect className="input admin-rep-dues-filter" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter course-rep dues requests">
          <option value="pending">Awaiting review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All requests</option>
        </PillSelect>
        <button type="button" className="btn btn-ghost btn-sm admin-rep-dues-refresh" onClick={load} disabled={rows === null}><RefreshCw size={15} aria-hidden="true" />Refresh</button>
      </div>
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}
      {rows === null ? <p className="admin-rep-dues-loading" role="status">Loading course-rep dues requests…</p> : loadError ? null : visibleRows.length === 0 ? (
        <div className="admin-rep-dues-empty" role="status">
          <span><BookOpen size={22} aria-hidden="true" /></span>
          <h2>{rows.length ? 'No requests match this view' : 'No course-rep dues requests yet'}</h2>
          <p>{rows.length ? 'Try another status or search term to find a request.' : 'New submissions will appear here for review. Requests stay closed until approved.'}</p>
        </div>
      ) : (
        <ul className="admin-rep-dues-list">
          {visibleRows.map((item) => {
            const rep = profiles[item.created_by];
            const reviewer = profiles[item.rep_reviewed_by];
            return (
              <li key={item.id}>
                <div className="admin-rep-dues-heading">
                  <div><span className={`admin-rep-dues-status is-${item.rep_approval_status}`}>{item.rep_approval_status === 'pending' ? 'Awaiting review' : item.rep_approval_status}</span><h2>{item.title}</h2></div>
                  <strong>{naira(item.amount_kobo)}</strong>
                </div>
                <p className="admin-rep-dues-reason">{item.description}</p>
                <div className="admin-rep-dues-meta">
                  <span><b>Course</b>{[item.course?.code, item.course?.title].filter(Boolean).join(' · ') || 'Unavailable'}</span>
                  <span><b>Programme / cohort</b>{[item.programme?.name, item.cohort?.name].filter(Boolean).join(' · ') || 'Unavailable'}</span>
                  <span><b>Institution</b>{item.school?.short_name || item.school?.name || 'Unavailable'}</span>
                  <span><b>Submitted by</b>{rep?.display_name || rep?.full_name || rep?.email || 'Course rep'}{rep?.email && (rep.display_name || rep.full_name) ? ` · ${rep.email}` : ''}</span>
                  <span><b>Submitted</b>{when(item.created_at)}</span>
                  {item.rep_reviewed_at && <span><b>Reviewed</b>{when(item.rep_reviewed_at)}{reviewer?.display_name || reviewer?.full_name ? ` · ${reviewer.display_name || reviewer.full_name}` : ''}</span>}
                </div>
                {item.rep_review_note && <p className="admin-rep-dues-review-note"><b>Review note:</b> {item.rep_review_note}</p>}
                {item.rep_approval_status === 'pending' && (
                  <div className="admin-rep-dues-actions">
                    <label className="field"><span>Rejection note <small>(required to reject)</small></span><textarea className="input" rows={2} maxLength={500} placeholder="Explain why this request is being rejected" value={notes[item.id] || ''} onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })} /></label>
                    <div className="cta">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => review(item, 'approve')} disabled={busyId === item.id}>{busyId === item.id ? 'Reviewing…' : 'Approve and publish'}</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => review(item, 'reject')} disabled={busyId === item.id || (notes[item.id] || '').trim().length < 5}>Reject request</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const ADMIN_SECTIONS = [
  { key: 'Overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'Platform Analytics', label: 'Platform Analytics', icon: Activity },
  { key: 'Schools', label: 'Schools', icon: Landmark },
  { key: 'Institution branding', label: 'Institution Branding', icon: Building2 },
  { key: 'Academic directory', label: 'Academic Directory', icon: Network },
  { key: 'Classes', label: 'Classes / Cohorts', icon: Users },
  { key: 'Payments', label: 'Payments', icon: CreditCard },
  { key: 'Course rep dues', label: 'Course Rep Dues', icon: Users },
  { key: 'Fees', label: "Swint' Fee", icon: Percent },
  { key: 'Payment methods', label: 'Payment Methods', icon: Wallet },
  { key: 'Lecturers', label: 'Lecturer Approvals', icon: UserCheck },
  { key: 'General course reps', label: 'General Course Reps', icon: Users },
  { key: 'People', label: 'People Management', icon: Users },
  { key: 'Archived items', label: 'Archived Items', icon: Archive },
  { key: 'Activity cleanup', label: 'Activity Cleanup', icon: Activity },
  { key: 'Support', label: 'Support Inbox', icon: MessageSquare },
  { key: 'Chats', label: 'Chats', icon: MessageSquare },
  { key: 'Site settings', label: 'Site Settings', icon: Settings },
  { key: 'QR Generator', label: 'QR Generator', icon: QrCode },
];

export default function Admin() {
  const { profile, user } = useAuth();
  const [tab, setTab] = useState(() => sessionStorage.getItem(`swint:${profile?.id || 'super-admin'}:admin-tab`) || 'Overview');
  const navigation = usePortalNavigation(tab, setTab, `swint:${profile?.id || 'super-admin'}:admin-tab`);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const views = {
    Overview,
    'Platform Analytics': PlatformAnalytics,
    Schools,
    'Institution branding': InstitutionBranding,
    'Academic directory': () => <AcademicDirectory allowCohortDelete />,
    Classes,
    Payments,
    'Course rep dues': CourseRepDues,
    Fees,
    'Payment methods': PaymentMethods,
    Lecturers: LecturerApprovals,
    'General course reps': GeneralCourseRepInvites,
    People: UserManagement,
    'Archived items': ArchivedItems,
    'Activity cleanup': ActivityCleanup,
    Support: () => <SupportInbox adminMode onNavigate={navigation.navigate} />,
    Chats: AdminChats,
    'Site settings': SiteSettings,
    'QR Generator': SuperAdminQrGenerator,
    'My Account': () => <PortalAccountDetails profile={profile} user={user} roleLabel="Super Admin" showSecuritySummary />,
  };
  const View = views[tab];
  const currentSection = ADMIN_SECTIONS.find((section) => section.key === tab) || (tab === 'My Account' ? { label: 'My Account' } : ADMIN_SECTIONS[0]);
  const displayName = profileDisplayName(profile) || 'Admin';
  const firstName = displayName.trim().split(/\s+/)[0] || 'Admin';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

  return (
    <div className={`dashboard-page dashboard-page--white admin-workspace${sidebarOpen ? ' admin-sidebar-open' : ''}`}>
      {sidebarOpen && <button type="button" className="admin-sidebar-backdrop" aria-label="Close admin menu" onClick={() => setSidebarOpen(false)} />}
      <aside className="admin-sidebar" aria-label="Super Admin navigation">
        <div className="admin-sidebar-brand"><Logo /><span>ADMIN WORKSPACE</span></div>
        <p className="admin-sidebar-label">PLATFORM</p>
        <nav className="admin-sidebar-nav">
          {ADMIN_SECTIONS.map((section) => {
            const Icon = section.icon;
            return (
              <button
                type="button"
                key={section.key}
                className={`admin-sidebar-link${tab === section.key ? ' is-active' : ''}`}
                aria-current={tab === section.key ? 'page' : undefined}
                onClick={() => { navigation.navigate(section.key); setSidebarOpen(false); }}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{section.label}</span>
              </button>
            );
          })}
          <LocationSharingMenuItem className="admin-sidebar-link location-sharing-nav-link" />
        </nav>
        <div className="admin-sidebar-footer">
          <div className="admin-tenant-card">
            <span className="admin-tenant-icon"><Building2 size={18} aria-hidden="true" /></span>
            <div><b>Swint' Platform</b><small>All institutions</small></div>
          </div>
          <a className="admin-sidebar-utility" href="/"><ExternalLink size={16} aria-hidden="true" />Public site</a>
          <PortalAccountFooter
            myAccountActive={tab === 'My Account'}
            onMyAccount={() => { navigation.navigate('My Account'); setSidebarOpen(false); }}
            onLogout={() => signOut(auth)}
          />
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <button type="button" className="admin-menu-toggle" aria-label={sidebarOpen ? 'Close menu' : 'Open menu'} aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="admin-topbar-context"><BarChart3 className="admin-topbar-icon" size={18} aria-hidden="true" /><div><b>Swint' Platform</b><small>Operations console</small></div></div>
          <div className="admin-topbar-actions">
            <AmbientAudioDashboardStatus />
            <AlertsBell />
            <AdminAlerts onNavigate={navigation.navigate} />
            <div className="admin-profile">
              <span className="admin-avatar">{initials}</span>
              <span><b>{displayName}</b></span>
              <span className="admin-role-indicator"><ShieldCheck size={14} aria-hidden="true" />Super Admin</span>
            </div>
          </div>
        </header>
        <main className="admin-main-content" aria-busy={navigation.loading}>
          <PortalNavigationLoader active={navigation.loading} label={`Loading ${currentSection.label}…`} />
          <div className="admin-page-heading">
            <div>
              <p className="admin-breadcrumb">SUPER ADMIN <span>/</span> {currentSection.label.toUpperCase()}</p>
              <h1>{tab === 'Overview' ? `${greeting}, ${firstName}` : currentSection.label}</h1>
              <p>{tab === 'Overview' ? 'Monitor collections, verify payments and manage academic dues.' : `Manage ${currentSection.label.toLowerCase()} across the Swint' platform.`}</p>
            </div>
          </div>
          <div className="admin-content"><View /></div>
        </main>
      </div>
      <SupportAgentButton onClick={() => { navigation.navigate('Support'); setSidebarOpen(false); }} />
    </div>
  );
}