import { useCallback, useEffect, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { BookOpen, CheckCircle2, Clock3, ShieldCheck, XCircle } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { sb } from '../supabase';
import { naira } from './DashShell.jsx';
import { Payout } from './Received.jsx';

const when = (value) => value
  ? new Date(value).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })
  : 'Date unavailable';

const requestStatus = {
  pending: { label: 'Awaiting review', icon: Clock3 },
  approved: { label: 'Approved and published', icon: CheckCircle2 },
  rejected: { label: 'Not approved', icon: XCircle },
};

export default function CourseRepDashboard({ courses = [] }) {
  const { profile } = useAuth();
  const [courseId, setCourseId] = useState(courses[0]?.id || '');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [deadline, setDeadline] = useState('');
  const [feeSettings, setFeeSettings] = useState(null);
  const [platformFeeBearer, setPlatformFeeBearer] = useState('payee');
  const [providerFeeBearer, setProviderFeeBearer] = useState('payee');
  const [requests, setRequests] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!courses.some((course) => course.id === courseId)) setCourseId(courses[0]?.id || '');
  }, [courseId, courses]);

  const loadRequests = useCallback(async () => {
    if (!courses.length) {
      setRequests([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data, error: queryError } = await sb.from('items')
        .select('id,title,description,amount_kobo,status,deadline,created_at,rep_approval_status,rep_reviewed_at,rep_review_note,course_id')
        .eq('created_by', profile.id)
        .in('course_id', courses.map((course) => course.id))
        .not('rep_approval_status', 'is', null)
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;
      setRequests(data || []);
    } catch (loadError) {
      setError(`Could not load your dues requests: ${loadError.message}`);
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [courses, profile.id]);

  useEffect(() => { loadRequests(); }, [loadRequests]);

  useEffect(() => {
    sb.from('platform_settings').select('value').eq('key', 'fee').maybeSingle()
      .then(({ data, error: settingsError }) => {
        if (settingsError || !data) {
          setError(`Could not load fee settings${settingsError ? `: ${settingsError.message}` : '.'}`);
          return;
        }
        setFeeSettings(data.value);
      });
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    const course = courses.find((entry) => entry.id === courseId);
    const amountKobo = Math.round(Number(amount) * 100);
    if (!course) {
      setError('Choose one of your appointed courses.');
      return;
    }
    if (reason.trim().length < 10 || reason.trim().length > 500) {
      setError('Explain the purpose of the dues in 10 to 500 characters.');
      return;
    }
    if (!Number.isFinite(amountKobo) || amountKobo < 10000) {
      setError('Enter an amount of at least ₦100.');
      return;
    }
    const dueAt = deadline ? new Date(deadline) : null;
    if (dueAt && dueAt <= new Date()) {
      setError('Choose a future payment deadline.');
      return;
    }
    if (!feeSettings) {
      setError('Fee settings are still loading. Try again shortly.');
      return;
    }

    setBusy(true);
    try {
      const { error: insertError } = await sb.from('items').insert({
        title: 'Departmental dues',
        description: reason.trim(),
        amount_kobo: amountKobo,
        deadline: dueAt?.toISOString() || null,
        providers: ['paystack'],
        platform_fee_bearer: platformFeeBearer,
        provider_fee_bearer: providerFeeBearer,
        image_urls: [],
        status: 'closed',
        rep_approval_status: 'pending',
        created_by: profile.id,
        payee_id: profile.id,
        school_id: profile.school_id,
        course_id: course.id,
        programme_id: course.programme_id,
        cohort_id: course.cohort_id,
      });
      if (insertError) throw insertError;
      setReason('');
      setAmount('');
      setDeadline('');
      setMessage('Sent to the Super Admin for review. Students cannot pay until it is approved.');
      await loadRequests();
    } catch (submitError) {
      setError(`Could not submit the dues request: ${submitError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = (requests || []).filter((request) => request.rep_approval_status === 'pending').length;
  const selectedCourse = courses.find((course) => course.id === courseId);

  return (
    <div className="student-rep-dashboard">
      <section className="student-card student-rep-intro">
        <div>
          <span className="student-eyebrow">COURSE REP SPACE</span>
          <h2>Departmental dues</h2>
          <p>Submit dues for a course you represent. A Super Admin must approve each request before it becomes visible and payable to students in your cohort.</p>
        </div>
        <span className="student-role-badge"><ShieldCheck size={15} aria-hidden="true" />Super Admin review</span>
      </section>

      {courses.length === 0 ? <p className="empty">You do not have an active course-rep appointment.</p> : (
        <div className="student-rep-grid">
          <section className="student-card">
            <div className="student-card-heading">
              <div><span className="student-eyebrow">NEW REQUEST</span><h2>Submit departmental dues</h2></div>
              <BookOpen size={20} aria-hidden="true" />
            </div>
            <form className="student-rep-form" onSubmit={submit}>
              <label className="field">
                <span>Appointed course</span>
                <PillSelect className="input" value={courseId} onChange={(event) => setCourseId(event.target.value)} required>
                  {courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.title}</option>)}
                </PillSelect>
              </label>
              {selectedCourse && <p className="student-rep-cohort">{selectedCourse.programme?.name || 'Programme'} · {selectedCourse.cohort?.name || 'Cohort'}</p>}
              <label className="field">
                <span>Reason for the payment</span>
                <textarea className="input" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={500} rows={4} placeholder="Explain what these dues will pay for and why they are needed." required />
              </label>
              <label className="field">
                <span>Amount (NGN)</span>
                <input className="input" type="number" inputMode="decimal" min="100" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="e.g. 2500" required />
              </label>
              <label className="field">
                <span>Payment deadline <small>(optional)</small></span>
                <input className="input" type="datetime-local" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
              </label>
              <label className="field">
                <span>Who pays Swint' fee?</span>
                <PillSelect className="input" value={platformFeeBearer} onChange={(event) => setPlatformFeeBearer(event.target.value)}>
                  <option value="payee">The collector</option>
                  <option value="payer">The student</option>
                </PillSelect>
              </label>
              <label className="field">
                <span>Who pays Paystack's provider fee?</span>
                <PillSelect className="input" value={providerFeeBearer} onChange={(event) => setProviderFeeBearer(event.target.value)}>
                  <option value="payee">The collector</option>
                  <option value="payer">The student (estimated)</option>
                </PillSelect>
              </label>
              <p className="student-rep-note">Provider fee estimates are set by the Super Admin; the collector absorbs any difference from Paystack's actual fee.</p>
              <p className="student-rep-note"><ShieldCheck size={16} aria-hidden="true" />Requests stay closed until approved. Once approved, students in this course cohort can see and pay for them.</p>
              {error && <p className="error" role="alert">{error}</p>}
              {message && <p className="ok" role="status">{message}</p>}
              <button type="submit" className="btn btn-primary" disabled={busy || !courseId}>{busy ? 'Sending for review…' : 'Submit for approval'}</button>
            </form>
          </section>

          <section className="student-card student-rep-payout">
            <div className="student-card-heading"><div><span className="student-eyebrow">PAYOUT ACCOUNT</span><h2>Where funds go</h2></div></div>
            <p className="student-rep-payout-copy">Approved dues are paid to your account as the appointed course rep. Add a bank account to receive Paystack and Flutterwave payments when those methods are enabled.</p>
            <p className="student-rep-payout-copy">For Paystack and Flutterwave subaccount payments, Swint shows Paid when the provider confirms the payment. Local bank settlement is generally expected the next Nigerian business day (T+1); weekends and public holidays move the estimate to the next business day. Check the provider dashboard for the actual settlement status.</p>
            <Payout />
          </section>

          <section className="student-card student-rep-requests">
            <div className="student-card-heading">
              <div><span className="student-eyebrow">REQUEST HISTORY</span><h2>Your dues requests</h2></div>
              <button type="button" className="student-text-action" onClick={loadRequests}>Refresh</button>
            </div>
            {pendingCount > 0 && <p className="student-rep-pending-count">{pendingCount} request{pendingCount === 1 ? '' : 's'} awaiting Super Admin review</p>}
            {error && !requests?.length && <p className="error" role="alert">{error}</p>}
            {loading && requests === null ? <p role="status">Loading your requests…</p> : !requests?.length ? (
              <p className="empty">You have not submitted any departmental dues requests.</p>
            ) : (
              <ul className="student-rep-request-list">
                {requests.map((request) => {
                  const status = requestStatus[request.rep_approval_status] || requestStatus.pending;
                  const StatusIcon = status.icon;
                  const course = courses.find((entry) => entry.id === request.course_id);
                  return (
                    <li key={request.id}>
                      <div className="student-rep-request-heading">
                        <div><b>{request.title}</b><small>{course ? `${course.code} · ${course.cohort?.name || 'Cohort'}` : 'Appointed course'} · Submitted {when(request.created_at)}</small></div>
                        <strong>{naira(request.amount_kobo)}</strong>
                      </div>
                      <p>{request.description}</p>
                      <span className={`student-rep-status is-${request.rep_approval_status}`}><StatusIcon size={14} aria-hidden="true" />{status.label}</span>
                      {request.rep_review_note && <p className="student-rep-review-note"><b>Admin feedback:</b> {request.rep_review_note}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
