import { useEffect, useState, useCallback } from 'react';
import PillSelect from '../components/PillSelect.jsx';
import { hasMultipleRoles, profileDisplayName, useAuth } from '../auth.jsx';
import { invokeFunction, sb } from '../supabase';
import { fn } from '../api';
import { auth } from '../firebase';
import { signOut } from 'firebase/auth';
import Logo from '../components/Logo.jsx';
import AcademicDoodleBackground from '../components/AcademicDoodleBackground.jsx';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, BookOpen, Building2, CheckCircle2, CircleDollarSign,
  Clock3, CreditCard, ExternalLink, GraduationCap, LayoutDashboard, Menu, MessageSquare, ShieldCheck, BadgeCheck,
  ReceiptText, UserRound, X,
} from 'lucide-react';
import DashShell, { naira } from '../components/DashShell.jsx';
import ItemForm from '../components/ItemForm.jsx';
import ItemList from '../components/ItemList.jsx';
import PayPanel from '../components/PayPanel.jsx';
import PaymentList from '../components/PaymentList.jsx';
import Received from '../components/Received.jsx';
import StudentAccount from '../components/StudentAccount.jsx';
import LecturerAcademicDirectory from '../components/LecturerAcademicDirectory.jsx';
import LecturerVerify from '../components/LecturerVerify.jsx';
import SupportInbox from '../components/SupportInbox.jsx';
import LocationSharingMenuItem from '../components/LocationSharingMenuItem.jsx';
import AlertsBell from '../components/AlertsBell.jsx';
import { AmbientAudioDashboardStatus, AmbientAudioPreference } from '../components/AmbientAudioControls.jsx';
import SoundEffectsPreference from '../components/SoundEffectsPreference.jsx';
import { useSoundEffects } from '../components/SoundEffectsContext.jsx';
import { isPaidPaymentTransition } from '../soundEffects';
import SupportAgentButton from '../components/SupportAgentButton.jsx';
import PortalAccountFooter from '../components/PortalAccountFooter.jsx';
import { sortAcademicProgression } from '../lib/academicOrdering.js';
import CaptureProtection from '../components/CaptureProtection.jsx';
import NairaIcon from '../components/NairaIcon.jsx';
import ItemPaidStudents from '../components/ItemPaidStudents.jsx';
import CourseRepDashboard from '../components/CourseRepDashboard.jsx';
import { fetchAllPages } from '../lib/supabasePages.js';
import { CollectionBars } from '../components/Charts.jsx';
import { PortalNavigationLoader, usePortalNavigation } from '../components/PortalNavigation.jsx';
import NotificationSettings from '../components/NotificationSettings';
import DisplayNameEditor from '../components/DisplayNameEditor.jsx';
import PasskeyManagement from '../components/PasskeyManagement.jsx';
import UserChats from '../components/UserChats.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';

function CoursesTab({ compact = false, onEnrollmentChanged, onBrowseCourses }) {
  const { profile } = useAuth();
  const [courses, setCourses] = useState(null);
  const [mine, setMine] = useState(new Set());
  const [courseMates, setCourseMates] = useState({});
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [busyCourse, setBusyCourse] = useState(null);
  const load = useCallback(async () => {
    setError('');
    if (!profile.cohort_id) { setCourses([]); setMine(new Set()); return; }
    try {
      const [courseResult, enrollmentResult] = await Promise.all([
        sb.from('courses').select('id,code,title,lecturer_name,programme:academic_programmes(name),cohort:academic_cohorts(name)')
          .eq('cohort_id', profile.cohort_id).order('code'),
        sb.from('enrollments').select('course_id').eq('student_id', profile.id),
      ]);
      if (courseResult.error) throw courseResult.error;
      if (enrollmentResult.error) throw enrollmentResult.error;
      setCourses(courseResult.data || []);
      const joinedIds = (enrollmentResult.data || []).map((entry) => entry.course_id);
      setMine(new Set(joinedIds));
      const mateRows = await Promise.all(joinedIds.map(async (courseId) => {
        const { data, error: matesError } = await sb.rpc('course_mates', { p_course_id: courseId });
        if (matesError) throw matesError;
        return [courseId, (data || []).map((mate) => mate.full_name).filter(Boolean)];
      }));
      setCourseMates(Object.fromEntries(mateRows));
    } catch (loadError) {
      setError(`Could not load available courses: ${loadError.message}`);
      setCourses([]);
    }
  }, [profile.cohort_id, profile.id]);
  useEffect(() => { load(); }, [load]);
  const toggle = async (id) => {
    setBusyCourse(id);
    setError('');
    try {
      const result = mine.has(id)
        ? await sb.from('enrollments').delete().eq('course_id', id).eq('student_id', profile.id)
        : await sb.from('enrollments').insert({ course_id: id, student_id: profile.id });
      if (result.error) throw result.error;
      await load();
      if (onEnrollmentChanged) await onEnrollmentChanged();
    } catch (toggleError) {
      setError(`Could not update your course enrollment: ${toggleError.message}`);
    } finally {
      setBusyCourse(null);
    }
  };
  if (!courses) return <p role="status">Loading courses...</p>;
  const list = courses.filter((c) => (c.code + c.title + (c.lecturer_name || '') + (c.programme?.name || '') + (c.cohort?.name || '')).toLowerCase().includes(q.toLowerCase()));
  const available = list.filter((course) => !mine.has(course.id));
  const visibleCourses = compact ? available.slice(0, 3) : list;
  return (
    <div className={compact ? 'student-course-browser is-compact' : 'student-course-browser'}>
      {!compact && (
        <div className="student-course-toolbar">
          <p>Join courses in your class or cohort to see their payment items.</p>
          <input className="input" placeholder="Search by code, title or lecturer" value={q} onChange={(event) => setQ(event.target.value)} aria-label="Search courses" />
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!profile.cohort_id ? (
        <div className="student-course-empty">
          <p>Choose your programme and class or cohort in your account to find courses.</p>
          {compact && <button type="button" className="student-text-action" onClick={onBrowseCourses}>Update academic profile <ArrowRight size={15} aria-hidden="true" /></button>}
        </div>
      ) : compact && available.length === 0 ? (
        <p className="student-course-empty">{courses.length ? 'You have joined every course currently listed for your class.' : 'No courses have been listed for your class or cohort yet.'}</p>
      ) : visibleCourses.length === 0 ? (
        <Empty>{courses.length ? 'No course matches your search.' : 'No courses have been listed for your class or cohort yet.'}</Empty>
      ) : (
        <ul className="student-course-list">
          {visibleCourses.map((course) => (
            <li key={course.id}>
              <span className="student-course-icon"><BookOpen size={18} aria-hidden="true" /></span>
              <div className="student-course-copy">
                <b>{course.code}</b>
                <span>{course.title}</span>
                <small>{[course.programme?.name, course.cohort?.name, course.lecturer_name].filter(Boolean).join(' · ')}</small>
              </div>
              <button type="button" className={`btn btn-sm ${mine.has(course.id) ? 'btn-ghost' : 'btn-primary'}`} onClick={() => toggle(course.id)} disabled={busyCourse === course.id}>
                {busyCourse === course.id ? 'Saving...' : mine.has(course.id) ? 'Leave' : 'Join'}
              </button>
              {mine.has(course.id) && (
                <div className="student-course-mates">
                  <b>Course mates</b>
                  {courseMates[course.id]?.length
                    ? <span>{courseMates[course.id].join(', ')}</span>
                    : <span>No other course mates listed.</span>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {compact && available.length > 3 && (
        <button type="button" className="student-text-action" onClick={onBrowseCourses}>Browse all {available.length} courses <ArrowRight size={15} aria-hidden="true" /></button>
      )}
      {!compact && available.length > 0 && (
        <p className="student-course-footnote">When you join a course, its open payment items appear in Items automatically.</p>
      )}
    </div>
  );
}

const Empty = ({ children }) => <p className="empty">{children}</p>;
const ITEM_COLS = 'id,title,description,image_urls,amount_kobo,deadline,providers,selected_gateway,platform_fee_bearer,provider_fee_bearer,is_draft,status,closed_at,payee_id,payee_name,created_by,archived_at,course_id,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name)';
const paymentDate = (value) => (value ? new Date(value).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date unavailable');

function LecturerOverview({ profile, courses, items, itemStats, itemStatsLoading, itemStatsError, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const firstName = (profileDisplayName(profile) || 'Lecturer').trim().split(/\s+/)[0];

  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    const itemIds = items.map((item) => item.id);
    if (!itemIds.length) {
      setData({ pendingCount: 0, students: 0, trend: [], recent: [] });
      return () => { active = false; };
    }

    const start = new Date();
    start.setDate(start.getDate() - 13);
    start.setHours(0, 0, 0, 0);
    Promise.all([
      fetchAllPages(() => sb.from('payments').select('amount_kobo,paid_at')
        .in('item_id', itemIds).eq('status', 'success').gte('paid_at', start.toISOString()).order('paid_at')),
      sb.from('payments').select('id', { count: 'exact', head: true })
        .in('item_id', itemIds).in('status', ['pending', 'initiated']),
      fetchAllPages(() => sb.rpc('lecturer_paid_student_profiles', { p_item_id: null })),
      sb.from('payments').select('id,payer_name,total_kobo,status,paid_at,created_at,item:items(title)')
        .in('item_id', itemIds).order('paid_at', { ascending: false, nullsFirst: false }).limit(6),
    ]).then(([trendPayments, pendingResult, students, recentResult]) => {
      if (pendingResult.error) throw pendingResult.error;
      if (recentResult.error) throw recentResult.error;
      const daily = new Map();
      for (const payment of trendPayments) {
        if (!payment.paid_at) continue;
        const key = new Date(payment.paid_at).toISOString().slice(0, 10);
        const row = daily.get(key) || { amount_kobo: 0, count: 0 };
        row.amount_kobo += Number(payment.amount_kobo || 0);
        row.count += 1;
        daily.set(key, row);
      }
      const trend = Array.from({ length: 14 }, (_, index) => {
        const date = new Date(start);
        date.setDate(start.getDate() + index);
        const key = date.toISOString().slice(0, 10);
        return {
          label: date.toLocaleDateString('en-NG', { dateStyle: 'medium' }),
          shortLabel: date.toLocaleDateString('en-NG', { month: 'short', day: 'numeric' }),
          ...(daily.get(key) || { amount_kobo: 0, count: 0 }),
        };
      });
      const uniqueStudents = new Set((students || []).map((student) => student.payer_id));
      if (active) setData({
        pendingCount: pendingResult.count || 0,
        students: uniqueStudents.size,
        trend,
        recent: recentResult.data || [],
      });
    }).catch((loadError) => {
      if (active) setError(`Could not load dashboard analytics: ${loadError.message}`);
    });
    return () => { active = false; };
  }, [items, profile.id]);

  const totalCollected = Object.values(itemStats).reduce((sum, stats) => sum + Number(stats.amount_kobo || 0), 0);
  const activeItems = items.filter((item) => item.status === 'open').length;

  return (
    <div className="lecturer-overview">
      {error && <p className="error student-dashboard-error" role="alert">{error}</p>}
      {itemStatsError && <p className="error student-dashboard-error" role="alert">{itemStatsError}</p>}
      <div className="student-welcome-grid lecturer-welcome-grid">
        <section className="student-welcome-card lecturer-welcome-card">
          <div className="student-welcome-copy">
            <h1>Welcome back, {firstName}</h1>
          </div>
        </section>
        <section className="student-balance-card" aria-label="Total amount collected">
          <span><NairaIcon />Total collected</span>
          <b>{itemStatsLoading || itemStatsError ? '—' : naira(totalCollected)}</b>
          <small>{itemStatsLoading ? 'Updating collection totals' : 'Across your published items'}</small>
          <CheckCircle2 className="student-balance-check" size={38} aria-hidden="true" />
        </section>
      </div>
      <div className="student-stats">
        <article><span><GraduationCap size={18} aria-hidden="true" />Students paid</span><b>{data ? data.students.toLocaleString('en-NG') : '—'}</b><small>Unique students across your items</small></article>
        <article><span><CreditCard size={18} aria-hidden="true" />My items</span><b>{items.length.toLocaleString('en-NG')}</b><small>{activeItems} currently open for payment</small></article>
        <article><span><Clock3 size={18} aria-hidden="true" />Pending verifications</span><b>{data ? data.pendingCount.toLocaleString('en-NG') : '—'}</b><small>Payments awaiting confirmation</small></article>
        <article><span><BookOpen size={18} aria-hidden="true" />Courses</span><b>{courses.length.toLocaleString('en-NG')}</b><small>Courses in your lecturer space</small></article>
      </div>
      <div className="student-dashboard-grid lecturer-dashboard-grid">
        <section className="student-card lecturer-chart-card">
          <div className="student-card-heading"><div><span className="student-eyebrow">LAST 14 DAYS</span><h2>Collection trend</h2></div><button type="button" className="student-text-action" onClick={() => onNavigate('Payments')}>View payments <ArrowRight size={15} aria-hidden="true" /></button></div>
          {data ? <CollectionBars rows={data.trend} /> : <p role="status">Loading collection trend…</p>}
        </section>
        <section className="student-card lecturer-courses-card">
          <div className="student-card-heading"><div><span className="student-eyebrow">COURSE OVERVIEW</span><h2>Courses and items</h2></div><button type="button" className="student-text-action" onClick={() => onNavigate('Courses')}>Manage courses <ArrowRight size={15} aria-hidden="true" /></button></div>
          {courses.length === 0 ? <Empty>No courses yet. Add your first course to start publishing items.</Empty> : (
            <ul className="lecturer-course-summary">{courses.slice(0, 6).map((course) => {
              const courseItems = items.filter((item) => item.course_id === course.id);
              const openCount = courseItems.filter((item) => item.status === 'open').length;
              return <li key={course.id}><div><b>{course.code}</b><span>{course.title}</span><small>{course.programme?.name || 'Programme'} · {course.cohort?.name || 'Cohort'}</small></div><strong>{openCount}<small> open</small></strong></li>;
            })}</ul>
          )}
        </section>
        <section className="student-card lecturer-recent-card">
          <div className="student-card-heading"><div><span className="student-eyebrow">LATEST ACTIVITY</span><h2>Recent payments</h2></div><button type="button" className="student-text-action" onClick={() => onNavigate('Payments')}>All payments <ArrowRight size={15} aria-hidden="true" /></button></div>
          {!data ? <p role="status">Loading recent payments…</p> : data.recent.length === 0 ? <Empty>No payments have been recorded for your items yet.</Empty> : (
            <ul className="lecturer-transaction-list">{data.recent.map((payment) => (
              <li key={payment.id}>
                <div><b>{payment.payer_name || 'Student'}</b><small>{payment.item?.title || 'Payment'} · {paymentDate(payment.paid_at || payment.created_at)}</small></div>
                <strong>{naira(payment.total_kobo)}</strong>
                <span className={`lecturer-payment-status is-${payment.status}`}>{payment.status}</span>
              </li>
            ))}</ul>
          )}
        </section>
        <section className="student-card lecturer-quick-card">
          <div className="student-card-heading"><div><span className="student-eyebrow">SHORTCUTS</span><h2>Quick actions</h2></div></div>
          <div className="lecturer-quick-actions">
            <button type="button" onClick={() => onNavigate('Items')}><CreditCard size={19} aria-hidden="true" /><span>Publish an item</span></button>
            <button type="button" onClick={() => onNavigate('Verify / Scan')}><CheckCircle2 size={19} aria-hidden="true" /><span>Verify a receipt</span></button>
            <button type="button" onClick={() => onNavigate('Course reps')}><GraduationCap size={19} aria-hidden="true" /><span>Manage course reps</span></button>
            <button type="button" onClick={() => onNavigate('Courses')}><BookOpen size={19} aria-hidden="true" /><span>View enrolled students</span></button>
            <button type="button" onClick={() => onNavigate('Support')}><MessageSquare size={19} aria-hidden="true" /><span>Get support</span></button>
          </div>
        </section>
      </div>
    </div>
  );
}

function LecturerCourseEnrollmentRoster({ courses }) {
  const { profile } = useAuth();
  const [students, setStudents] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    if (!courses.length) {
      setStudents([]);
      return;
    }
    setLoading(true);
    try {
      const roster = await fetchAllPages(() => sb.rpc('lecturer_course_enrollment_roster', { p_course_id: null }));
      setStudents(roster);
    } catch (loadError) {
      setStudents(null);
      setError(`Could not load enrolled students: ${loadError.message}`);
    } finally {
      setLoading(false);
    }
  }, [courses]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!courses.length) return undefined;
    const courseIds = new Set(courses.map((course) => course.id));
    const channel = sb
      .channel(`lecturer-enrollment-roster:${profile.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'enrollments',
      }, (payload) => {
        if (courseIds.has(payload.new?.course_id)) void load();
      })
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [courses, load, profile.id]);

  const rosterByCourse = new Map(courses.map((course) => [course.id, []]));
  for (const student of students || []) {
    rosterByCourse.get(student.course_id)?.push(student);
  }

  return (
    <div className="lecturer-roster-panel" aria-busy={loading}>
      <div className="student-card-heading">
        <div><span className="student-eyebrow">LIVE COURSE ENROLMENTS</span><h2>Students who joined your courses</h2></div>
        <button type="button" className="student-text-action" onClick={() => { void load(); }} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh list'} <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
      <p className="lecturer-roster-note">Loaded from your existing course enrolments. This view does not create or duplicate student records.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {!courses.length ? <Empty>Add a course to see its enrolments.</Empty>
        : students === null ? !error && <p role="status">Loading enrolled students…</p>
          : students.length === 0 ? <Empty>No students have joined your courses yet.</Empty>
            : (
              <ul className="lecturer-course-rosters">
                {courses.map((course) => {
                  const courseStudents = rosterByCourse.get(course.id) || [];
                  return (
                    <li key={course.id}>
                      <div className="lecturer-course-roster-heading">
                        <div><b>{course.code} · {course.title}</b><small>{course.programme?.name || 'Programme'} · {course.cohort?.name || 'Cohort'}</small></div>
                        <span>{courseStudents.length} {courseStudents.length === 1 ? 'student' : 'students'}</span>
                      </div>
                      {courseStudents.length ? (
                        <ul className="lecturer-course-roster-students">
                          {courseStudents.map((student) => (
                            <li key={student.student_id}>
                              <b>{student.student_name}</b>
                              <small>{student.matric_number || 'Matric number unavailable'} · Joined {paymentDate(student.enrolled_at)}</small>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="lecturer-roster-empty">No students have joined this course yet.</p>}
                    </li>
                  );
                })}
              </ul>
            )}
    </div>
  );
}

export function Student() {
  const { profile } = useAuth();
  const [tab, setTab] = useState(() => sessionStorage.getItem(`swint:${profile.id}:student-tab`) || 'Dashboard');
  const navigation = usePortalNavigation(tab, setTab, `swint:${profile.id}:student-tab`);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toPay, setToPay] = useState(null);
  const [repCourses, setRepCourses] = useState([]);
  const [paid, setPaid] = useState(null);
  const [paymentAttempts, setPaymentAttempts] = useState(null);
  const [paying, setPaying] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const cancellationItemId = searchParams.get('pay_item');
  const cancellationRef = searchParams.get('ref');
  const [dashboardError, setDashboardError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [institution, setInstitution] = useState({ school: null, department: null, cohort: null });
  const [institutionError, setInstitutionError] = useState('');
  const [deleteItemTarget, setDeleteItemTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const load = useCallback(async () => {
    setRefreshing(true);
    setDashboardError('');
    try {
      const [itemsResult, repsResult, paymentsResult, attemptsResult] = await Promise.all([
        sb.from('items').select(ITEM_COLS).eq('status', 'open').neq('created_by', profile.id).order('deadline', { nullsFirst: false }),
        sb.from('course_reps').select('course:courses(id,code,title,programme_id,cohort_id,programme:academic_programmes(name),cohort:academic_cohorts(name))').eq('student_id', profile.id),
        sb.from('payments').select('id,item_id,status,tx_code,total_kobo,paid_at,item:items(title,description,deadline,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))').eq('payer_id', profile.id).eq('status', 'success').order('paid_at', { ascending: false }),
        sb.from('payments').select('id,item_id,status,tx_code,total_kobo,paid_at,created_at,provider,provider_ref,item:items(title,description,deadline,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))').eq('payer_id', profile.id).in('status', ['initiated', 'pending', 'failed', 'cancelled']).order('created_at', { ascending: false }).limit(25),
      ]);
      const failedResult = [itemsResult, repsResult, paymentsResult, attemptsResult].find((result) => result.error);
      if (failedResult) throw failedResult.error;
      setToPay(itemsResult.data || []);
      setRepCourses((repsResult.data || []).map((row) => row.course).filter(Boolean));
      setPaid(paymentsResult.data || []);
      setPaymentAttempts(attemptsResult.data || []);
    } catch (loadError) {
      setDashboardError(`Could not refresh your dashboard: ${loadError.message}`);
    } finally {
      setRefreshing(false);
    }
  }, [profile.cohort_id, profile.id, profile.school_id]);
  useEffect(() => { load(); }, [load, profile.cohort_id, profile.school_id]);
  useEffect(() => {
    const channel = sb
      .channel(`student-live:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: `payer_id=eq.${profile.id}` }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () => load())
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [profile.id, load]);
  useEffect(() => {
    if (!cancellationItemId || toPay === null) return;
    let active = true;
    const restorePaymentChoice = async () => {
      let confirmed = false;
      if (cancellationRef) {
        try {
          const result = await fn('pay-status', { ref: cancellationRef });
          confirmed = result?.status === 'success';
        } catch (statusError) {
          console.error('Could not clear a cancelled payment attempt:', statusError);
        }
      }
      if (!active) return;
      if (confirmed) {
        setSearchParams({}, { replace: true });
        void load();
        return;
      }
      const item = toPay.find((row) => row.id === cancellationItemId);
      if (item) {
        setTab('Items');
        setPaying(item);
      }
      setSearchParams({}, { replace: true });
    };
    void restorePaymentChoice();
    return () => { active = false; };
  }, [cancellationItemId, cancellationRef, load, setSearchParams, toPay]);
  useEffect(() => {
    let active = true;
    if (!profile.school_id) {
      setInstitution({ school: null, department: null, cohort: null });
      setInstitutionError('');
      return () => { active = false; };
    }
    const loadAcademicLabels = async () => {
      try {
        const [schoolResult, departmentResult, cohortResult] = await Promise.all([
          sb.from('schools').select('name,short_name').eq('id', profile.school_id).maybeSingle(),
          profile.department_id
            ? sb.from('departments').select('name').eq('id', profile.department_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          profile.cohort_id
            ? sb.from('academic_cohorts').select('name').eq('id', profile.cohort_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (schoolResult.error) throw schoolResult.error;
        if (departmentResult.error) throw departmentResult.error;
        if (cohortResult.error) throw cohortResult.error;
        if (active) {
          setInstitution({ school: schoolResult.data, department: departmentResult.data, cohort: cohortResult.data });
          setInstitutionError('');
        }
      } catch (loadError) {
        if (active) setInstitutionError(`Could not load institution details: ${loadError.message}`);
      }
    };
    loadAcademicLabels();
    return () => { active = false; };
  }, [profile.cohort_id, profile.department_id, profile.school_id]);

  const paidRows = paid || [];
  const openItems = toPay || [];
  const paidIds = new Set(paidRows.map((payment) => payment.item_id));
  const unpaidItems = openItems.filter((item) => !paidIds.has(item.id));
  const outstandingKobo = unpaidItems.reduce((sum, item) => sum + Number(item.amount_kobo || 0), 0);
  const paidKobo = paidRows.reduce((sum, payment) => sum + Number(payment.total_kobo || 0), 0);
  const displayName = profileDisplayName(profile);
  const firstName = displayName.split(/\s+/)[0];
  const cohortLevelMatch = institution.cohort?.name?.match(/\b(HND|ND)\s*[-–]?\s*(II|I|1|2)\b/i);
  const cohortLevelYear = cohortLevelMatch?.[2]?.toUpperCase();
  const level = cohortLevelMatch
    ? `${cohortLevelMatch[1].toUpperCase()} ${cohortLevelYear === 'I' ? '1' : cohortLevelYear === 'II' ? '2' : cohortLevelYear}`
    : profile.level || 'Not set';
  const navItems = [
    { label: 'Dashboard', icon: LayoutDashboard },
    { label: 'Items', icon: CreditCard },
    { label: 'Courses', icon: BookOpen },
    ...(repCourses.length ? [{ label: 'Course Rep', icon: ShieldCheck }] : []),
    { label: 'Receipts', icon: ReceiptText },
    { label: 'Support', icon: MessageSquare },
    { label: 'Chats', icon: MessageSquare },
    { label: 'Account', icon: UserRound },
  ];

  return (
    <div className="dashboard-page dashboard-page--white student-portal">
      <AcademicDoodleBackground />
      <aside className={`student-sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Student navigation">
        <div className="student-brand"><Logo /><span>Student portal</span></div>
        <nav className="student-nav" aria-label="Dashboard sections">
          {navItems.map(({ label, icon: Icon }) => (
            <button type="button" key={label} className={`student-nav-link${tab === label ? ' is-active' : ''}`} aria-current={tab === label ? 'page' : undefined} onClick={() => { navigation.navigate(label); setSidebarOpen(false); }}>
              <Icon size={19} aria-hidden="true" /><span>{label}</span>
              {label === 'Items' && unpaidItems.length > 0 && <b>{unpaidItems.length}</b>}
            </button>
          ))}
          <LocationSharingMenuItem className="student-nav-link location-sharing-nav-link" />
        </nav>
        <div className="student-sidebar-promo">
          <Building2 size={26} aria-hidden="true" />
          <b>One place for campus payments</b>
          <span>Join your courses and stay up to date with class items.</span>
        </div>
        <Link to="/" className="student-logout"><ExternalLink size={17} aria-hidden="true" />Public site</Link>
        <PortalAccountFooter showMyAccount={false} onLogout={() => signOut(auth)} />
      </aside>
      {sidebarOpen && <button type="button" className="student-sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <div className="student-workspace">
        <header className="student-topbar">
          <div className="student-topbar-left">
            <button type="button" className="student-menu-button" aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>
              {sidebarOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
            <div className="student-campus-context">
              <Building2 size={18} aria-hidden="true" />
              <span><b>{institution.school?.short_name || institution.school?.name || 'Your institution'}</b><small>{institution.department?.name || 'Academic profile'}</small></span>
            </div>
          </div>
          <div className="student-topbar-right">
            <AmbientAudioDashboardStatus />
            <AlertsBell />
            {hasMultipleRoles(profile) && <Link className="student-role-switch-link" to="/role-select">Switch role</Link>}
            <div className="student-topbar-profile">
              <div className="student-avatar" aria-hidden="true">{displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div>
              <span><b>{displayName}</b></span>
              <span className="student-role-badge"><GraduationCap size={15} aria-hidden="true" />Student</span>
            </div>
          </div>
        </header>
        <main className="student-main" aria-busy={navigation.loading}>
          <PortalNavigationLoader active={navigation.loading} label={`Loading ${tab.toLowerCase()}…`} />
          {dashboardError && <p className="error student-dashboard-error" role="alert">{dashboardError} <button type="button" className="student-inline-button" onClick={load}>Try again</button></p>}
          {institutionError && <p className="error student-dashboard-error" role="alert">{institutionError}</p>}
          {paying && <div className="student-payment-panel"><PayPanel item={paying} onClose={() => setPaying(null)} /></div>}

          {tab === 'Dashboard' ? (
            <>
              <div className="student-welcome-grid">
                <section className="student-welcome-card">
                  <div className="student-welcome-copy">
                    <h1>Welcome back, {firstName}!</h1>
                  </div>
                </section>
                <section className="student-balance-card" aria-label="Outstanding payment balance">
                  <span><NairaIcon />Outstanding balance</span>
                  <b>{toPay === null ? '—' : naira(outstandingKobo)}</b>
                  <small>{toPay === null ? 'Checking your items' : unpaidItems.length ? `${unpaidItems.length} item${unpaidItems.length === 1 ? '' : 's'} available to pay` : 'No outstanding items'}</small>
                  <CheckCircle2 className="student-balance-check" size={38} aria-hidden="true" />
                </section>
              </div>

              <div className="student-stats">
                <article><span><NairaIcon />Total paid</span><b>{paid === null ? '—' : naira(paidKobo)}</b><small>{paidRows.length} confirmed transaction{paidRows.length === 1 ? '' : 's'}</small></article>
                <article><span><CheckCircle2 size={18} aria-hidden="true" />Paid items</span><b>{paid === null ? '—' : paidRows.length}</b><small>Confirmed by your payment provider</small></article>
                <article><span><CreditCard size={18} aria-hidden="true" />Items to pay</span><b>{toPay === null ? '—' : unpaidItems.length}</b><small>{refreshing ? 'Updating your items…' : unpaidItems.length ? 'Join courses to see class items' : 'You are all caught up'}</small></article>
                <article><span><ReceiptText size={18} aria-hidden="true" />Receipts</span><b>{paid === null ? '—' : paidRows.length}</b><small>Available in your receipts</small></article>
              </div>

              {repCourses.length > 0 && <div className="student-rep-note"><GraduationCap size={18} aria-hidden="true" /><span>You are a course rep for {repCourses.map((course) => course.code).join(', ')}.</span></div>}

              <div className="student-dashboard-grid">
                <section className="student-card student-course-card">
                  <div className="student-card-heading"><div><span className="student-eyebrow">COURSE ENROLMENT</span><h2>Courses to join</h2></div><button type="button" className="student-text-action" onClick={() => navigation.navigate('Courses')}>View all <ArrowRight size={15} aria-hidden="true" /></button></div>
                  <CoursesTab compact onEnrollmentChanged={load} onBrowseCourses={() => navigation.navigate(profile.cohort_id ? 'Courses' : 'Account')} />
                </section>
                <section className="student-card student-items-card">
                  <div className="student-card-heading"><div><span className="student-eyebrow">PAYMENT ITEMS</span><h2>To pay</h2></div><button type="button" className="student-text-action" onClick={() => navigation.navigate('Items')}>View all <ArrowRight size={15} aria-hidden="true" /></button></div>
                  {toPay === null ? <p role="status">Loading your items...</p> : (
                    <ItemList items={unpaidItems.slice(0, 3)} paidIds={paidIds} onPay={setPaying} empty="No items to pay right now. Join a course above to see items published for your class." />
                  )}
                </section>
                <section className="student-card student-recent-card">
                  <div className="student-card-heading"><div><span className="student-eyebrow">PAYMENT HISTORY</span><h2>Recent transactions</h2></div><button type="button" className="student-text-action" onClick={() => navigation.navigate('Receipts')}>View receipts <ArrowRight size={15} aria-hidden="true" /></button></div>
                  {paid === null ? <p role="status">Loading recent payments...</p> : paidRows.length === 0 ? <Empty>No confirmed payments yet.</Empty> : (
                    <ul className="student-transaction-list">{paidRows.slice(0, 4).map((payment) => (
                      <li key={payment.id}>
                        <div><b>{payment.item?.title || 'Payment'}</b><small>{payment.paid_at ? new Date(payment.paid_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date unavailable'}</small></div>
                        <strong className="currency">{naira(payment.total_kobo)}</strong>
                        <span className="student-paid-badge"><CheckCircle2 size={14} aria-hidden="true" />Paid</span>
                        <Link to={`/receipt/${payment.id}`} aria-label={`View receipt for ${payment.item?.title || 'payment'}`}><ReceiptText size={17} aria-hidden="true" /></Link>
                      </li>
                    ))}</ul>
                  )}
                  {paymentAttempts?.length > 0 && (
                    <div className="student-payment-attempts">
                      <h3>Other payment attempts</h3>
                      <PaymentList rows={paymentAttempts.slice(0, 4)} mode="attempts" empty="" />
                    </div>
                  )}
                </section>
                <section className="student-card student-institution-card">
                  <div className="student-card-heading"><div><span className="student-eyebrow">YOUR DETAILS</span><h2>Your institution</h2></div><Building2 size={20} aria-hidden="true" /></div>
                  <b>{institution.school?.name || 'Institution details'}</b>
                  <p>{institution.department?.name || 'Add your academic details to complete your profile.'}</p>
                  <div className="student-identifiers">
                    <span>Matric / application number<b>{profile.matric_number || 'Not added'}</b></span>
                    <span>Level<b>{level}</b></span>
                  </div>
                  <button type="button" className="student-text-action" onClick={() => navigation.navigate('Account')}>Manage account <ArrowRight size={15} aria-hidden="true" /></button>
                </section>
                <section className="student-card student-quick-card">
                  <div className="student-card-heading"><div><span className="student-eyebrow">SHORTCUTS</span><h2>Quick actions</h2></div></div>
                  <div className="student-quick-actions">
                    <button type="button" onClick={() => navigation.navigate('Items')}><CreditCard size={20} aria-hidden="true" /><span>Make payment</span></button>
                    <button type="button" onClick={() => navigation.navigate('Receipts')}><ReceiptText size={20} aria-hidden="true" /><span>View receipts</span></button>
                    <button type="button" onClick={() => navigation.navigate('Courses')}><BookOpen size={20} aria-hidden="true" /><span>View courses</span></button>
                    <button type="button" onClick={() => navigation.navigate('Support')}><MessageSquare size={20} aria-hidden="true" /><span>Get help</span></button>
                  </div>
                </section>
              </div>
            </>
          ) : (
            <section className="student-card student-tab-content">
              <div className="student-tab-heading">
                <div><span className="student-eyebrow">STUDENT PORTAL</span><h1>{tab === 'Items' ? 'Items to pay' : tab}</h1></div>
                {tab === 'Items' && <button type="button" className="student-text-action" onClick={load}>Refresh items <ArrowRight size={15} aria-hidden="true" /></button>}
              </div>
              {tab === 'Items' ? (
                toPay === null ? <p role="status">Loading your items...</p> : <ItemList items={unpaidItems} paidIds={paidIds} onPay={setPaying} empty="Nothing to pay right now. Join your courses to see items published by your lecturers." />
              ) : tab === 'Receipts' ? (
                paid === null ? <p role="status">Loading receipts...</p> : <>
                  <PaymentList rows={paidRows} mode="paid" empty="No receipts yet. Once you pay for an item, your receipt and QR code appear here." />
                  {paymentAttempts?.length > 0 && (
                    <section className="student-payment-attempts">
                      <h2>Other payment attempts</h2>
                      <PaymentList rows={paymentAttempts} mode="attempts" empty="" />
                    </section>
                  )}
                </>
              ) : tab === 'Courses' ? (
                <CoursesTab onEnrollmentChanged={load} />
              ) : tab === 'Course Rep' ? (
                <CourseRepDashboard courses={repCourses} />
              ) : tab === 'Support' ? <SupportInbox onNavigate={navigation.navigate} /> : tab === 'Chats' ? <UserChats /> : <StudentAccount />}
            </section>
          )}
        </main>
        <footer className="student-footer"><span>© {new Date().getFullYear()} Swint'. All rights reserved.</span><span><CheckCircle2 size={14} aria-hidden="true" />Secure student payments</span></footer>
      </div>
      <SupportAgentButton onClick={() => { navigation.navigate('Support'); setSidebarOpen(false); }} />
    </div>
  );
}

function LecturerAccount() {
  const { profile, refresh } = useAuth();
  const displayName = profileDisplayName(profile);
  const [institution, setInstitution] = useState(null);
  const [units, setUnits] = useState(null);
  const [academicUnitId, setAcademicUnitId] = useState(profile.academic_unit_id || '');
  const [departments, setDepartments] = useState(null);
  const [departmentId, setDepartmentId] = useState(profile.department_id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    if (!profile.school_id) {
      setInstitution(null);
      return () => { active = false; };
    }
    sb.from('schools').select('id,name,short_name').eq('id', profile.school_id).maybeSingle()
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load your institution: ${loadError.message}`);
        else setInstitution(data);
      });
    return () => { active = false; };
  }, [profile.school_id]);

  useEffect(() => {
    let active = true;
    if (!profile.school_id) { setUnits([]); return () => { active = false; }; }
    setUnits(null);
    setDepartments(null);
    sb.from('academic_units').select('id,name,unit_type').eq('school_id', profile.school_id).eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load faculties and schools: ${loadError.message}`);
        else setUnits(data || []);
      });
    return () => { active = false; };
  }, [profile.school_id]);

  useEffect(() => {
    let active = true;
    if (!academicUnitId) { setDepartments([]); return () => { active = false; }; }
    setDepartments(null);
    sb.from('departments').select('id,name').eq('academic_unit_id', academicUnitId).eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load departments: ${loadError.message}`);
        else setDepartments(data || []);
      });
    return () => { active = false; };
  }, [academicUnitId]);

  useEffect(() => {
    setAcademicUnitId(profile.academic_unit_id || '');
    setDepartmentId(profile.department_id || '');
  }, [profile.academic_unit_id, profile.department_id]);

  const changed = (academicUnitId || null) !== (profile.academic_unit_id || null)
    || (departmentId || null) !== (profile.department_id || null);
  const currentInstitution = institution?.name || 'Loading institution...';

  const saveAcademicProfile = async (event) => {
    event.preventDefault();
    if (!profile.school_id || !academicUnitId || !departmentId) {
      setError('Choose your faculty or school and department.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { error: rpcError } = await sb.rpc('update_my_lecturer_academic_profile', {
        p_school_id: profile.school_id,
        p_academic_unit_id: academicUnitId,
        p_department_id: departmentId,
        p_archive_items: false,
      });
      if (rpcError) throw rpcError;
      await refresh();
      setMessage('Your faculty or school and department have been updated.');
    } catch (changeError) {
      setError(`Could not update your academic profile: ${changeError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <CaptureProtection label={displayName} className="lecturer-profile-protected">
    <div className="account-layout lecturer-account-layout">
      {hasMultipleRoles(profile) && <Link className="btn btn-ghost lecturer-account-switch-role" to="/role-select">Switch role</Link>}
      <DisplayNameEditor />
      <NotificationSettings />
      <AmbientAudioPreference className="lecturer-ambient-preference" />
      <SoundEffectsPreference />
      <PasskeyManagement />
      <section className="panel lecturer-academic-card" aria-labelledby="lecturer-academic-profile-title">
        <header className="lecturer-account-card-heading">
          <span className="lecturer-account-card-icon"><GraduationCap size={22} aria-hidden="true" /></span>
          <div>
            <p className="eyebrow">ACADEMIC AFFILIATION</p>
            <h2 id="lecturer-academic-profile-title">Academic profile <span className="portal-account-verified"><BadgeCheck size={16} aria-hidden="true" />Verified</span></h2>
            <p>Your institution is confirmed during onboarding. You can update your faculty and department here.</p>
          </div>
        </header>
        <div className="lecturer-current-institution">
          <span className="lecturer-current-institution-icon"><Building2 size={18} aria-hidden="true" /></span>
          <span><small>Current institution</small><b>{currentInstitution}</b></span>
        </div>
        <p className="note">Your faculty and department identify your academic affiliation; they do not limit item audiences. When creating an item, you can choose any active cohort at this institution. Institution changes require a complaint through Support and Super Admin review.</p>
        <form className="stack lecturer-academic-form" onSubmit={saveAcademicProfile}>
          <label className="field lecturer-academic-field"><span>Faculty or school</span>
            <PillSelect className="input" value={academicUnitId} onChange={(event) => { setAcademicUnitId(event.target.value); setDepartmentId(''); }} disabled={!profile.school_id || units === null || units.length === 0} required>
              <option value="">{!profile.school_id ? 'No institution is assigned' : units === null ? 'Loading faculties and schools...' : units.length ? 'Select your faculty or school' : 'No faculties or schools listed'}</option>
              {(units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'} · {unit.name}</option>)}
            </PillSelect>
          </label>
          <label className="field lecturer-academic-field"><span>Department</span>
            <PillSelect className="input" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} disabled={!academicUnitId || departments === null || departments.length === 0} required>
              <option value="">{!academicUnitId ? 'Choose a faculty or school first' : departments === null ? 'Loading departments...' : departments.length ? 'Select your department' : 'No departments listed under this unit'}</option>
              {(departments || []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </PillSelect>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="ok" role="status">{message}</p>}
          <div className="lecturer-academic-actions">
            <button className="btn btn-primary" disabled={busy || !changed || !academicUnitId || !departmentId}>{busy ? 'Saving...' : 'Save academic profile'}</button>
            {!changed && <span>Your academic profile is up to date.</span>}
          </div>
        </form>
      </section>
      <aside className="lecturer-account-side" aria-label="Account guidance">
        <div className="lecturer-account-guidance">
          <span><ShieldCheck size={18} aria-hidden="true" /></span>
          <div><b>Institution changes need review</b><p>Submit a complaint through Support if your institution is incorrect. A Super Admin will review the request and make any approved change.</p></div>
        </div>
      </aside>
    </div>
    </CaptureProtection>
  );
}

function RepRow({ course, rep, pending, hasRepError, onChanged }) {
  const [email, setEmail] = useState(''); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false);
  const invite = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const invitation = await invokeFunction('invite-course-rep', { courseId: course.id, email: email.trim() });
      const [localPart, domain] = invitation.email.split('@');
      const recipient = `${encodeURIComponent(localPart)}@${encodeURIComponent(domain)}`;
      const mailto = `mailto:${recipient}?subject=${encodeURIComponent(invitation.subject)}&body=${encodeURIComponent(invitation.body)}`;
      setMsg({
        text: `Invitation email prepared for ${invitation.email}. Review it in your email app and press Send.`,
        mailto,
      });
      setEmail('');
      await onChanged();
      window.location.href = mailto;
    } catch (error) {
      setMsg({ bad: true, text: error.message });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true); setMsg(null);
    const { error } = await sb.rpc('remove_course_rep', { p_course: course.id });
    if (error) setMsg({ bad: true, text: error.message });
    else { setMsg({ text: 'Course rep removed. Their open items were closed.' }); onChanged(); }
    setBusy(false);
  };
  const displayedRepName = rep?.name || pending?.name;
  return (
    <li className="rep-row">
      <div className="rep-course">
        <div className="rep-course-heading">
          <b>{course.code}</b>
          {displayedRepName && <span className={`rep-course-name ${rep ? '' : 'rep-course-name-pending'}`}>{rep ? 'Rep' : 'Invitee'} · {displayedRepName}</span>}
        </div>
        <span>{course.title}</span>
      </div>
      <div className="rep-details">
        {rep ? <>
          <span>{rep.email}</span>
          {pending && <span className="rep-course-status">Invitation pending for {pending.name}</span>}
          <button className="linkbtn" type="button" onClick={remove} disabled={busy}>Remove</button>
        </> : pending ? <>
          <span>Awaiting acceptance</span>
          <span>{pending.email}</span>
        </> : hasRepError ? <span>Could not load rep status</span> : <span>No course rep yet</span>}
      </div>
      <form onSubmit={invite} className="rep-form" aria-label={`Email invitation for ${course.code}`}>
        <label className="sr" htmlFor={`course-rep-email-${course.id}`}>Student's verified email address</label>
        <input id={`course-rep-email-${course.id}`} className="input" type="email" autoComplete="email" maxLength={254} placeholder="Student's verified email" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={busy} />
        <button className="btn btn-ghost btn-sm" disabled={busy}>{busy ? 'Preparing...' : 'Prepare invite'}</button>
      </form>
      {msg && <p className={msg.bad ? 'error' : 'ok'} role="status">{msg.text}{msg.mailto && <> <a href={msg.mailto}>Open email draft</a></>}</p>}
    </li>);
}

function CourseTargetEditor({ course, programmes, onChanged }) {
    const [programmeId, setProgrammeId] = useState(course.programme_id || '');
    const [cohortId, setCohortId] = useState(course.cohort_id || '');
    const [cohorts, setCohorts] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
      let active = true;
      if (!programmeId) { setCohorts([]); return () => { active = false; }; }
      setCohorts(null);
      sb.from('academic_cohorts').select('id,name').eq('programme_id', programmeId).eq('active', true).order('name')
        .then(({ data, error: loadError }) => {
          if (!active) return;
          if (loadError) {
            setError(`Could not load cohorts: ${loadError.message}`);
            setCohorts([]);
          } else setCohorts(sortAcademicProgression(data || []));
        });
      return () => { active = false; };
    }, [programmeId]);

    const save = async (event) => {
      event.preventDefault();
      setError('');
      setBusy(true);
      try {
        const { error: saveError } = await sb.rpc('update_my_course_target', {
          p_course_id: course.id,
          p_programme_id: programmeId,
          p_cohort_id: cohortId,
        });
        if (saveError) throw saveError;
        onChanged();
      } catch (saveError) {
        setError(saveError.message || 'Could not update this course target.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <form className="inline-form" onSubmit={save}>
        <PillSelect className="input" aria-label={`Programme for ${course.code}`} value={programmeId} onChange={(event) => { setProgrammeId(event.target.value); setCohortId(''); }} required>
          <option value="">Select programme</option>
          {programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
        </PillSelect>
        <PillSelect className="input" aria-label={`Class or cohort for ${course.code}`} value={cohortId} onChange={(event) => setCohortId(event.target.value)} disabled={!programmeId || cohorts === null || !cohorts?.length} required>
          <option value="">{!programmeId ? 'Choose a programme first' : cohorts === null ? 'Loading cohorts...' : 'Select class / cohort'}</option>
          {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
        </PillSelect>
        <button className="btn btn-ghost btn-sm" disabled={busy || cohorts === null || !cohortId || (course.programme_id === programmeId && course.cohort_id === cohortId)}>
          {busy ? 'Saving...' : course.cohort_id ? 'Update target' : 'Set target'}
        </button>
        {error && <p className="error wide" role="alert">{error}</p>}
      </form>
    );
}

export function Lecturer() {
  const { profile } = useAuth();
  const { playPayment } = useSoundEffects();
  const [tab, setTab] = useState(() => sessionStorage.getItem(`swint:${profile.id}:lecturer-tab`) || 'Dashboard');
  const navigation = usePortalNavigation(tab, setTab, `swint:${profile.id}:lecturer-tab`);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [courses, setCourses] = useState(null);
  const [coursesError, setCoursesError] = useState('');
  const [reps, setReps] = useState({});
  const [pendingReps, setPendingReps] = useState({});
  const [repLoadError, setRepLoadError] = useState('');
  const [repQueryError, setRepQueryError] = useState('');
  const [items, setItems] = useState([]);
  const [itemStats, setItemStats] = useState({});
  const [itemStatsLoading, setItemStatsLoading] = useState(false);
  const [itemStatsError, setItemStatsError] = useState('');
  const [itemsError, setItemsError] = useState('');
  const [availableGateways, setAvailableGateways] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [programmes, setProgrammes] = useState(null);
  const [programmesError, setProgrammesError] = useState('');
  const [programmeReload, setProgrammeReload] = useState(0);
  const [cohorts, setCohorts] = useState(null);
  const [cohortsError, setCohortsError] = useState('');
  const [f, setF] = useState({ code: '', title: '', programme_id: '', cohort_id: '' });
  const [err, setErr] = useState('');
  const [institution, setInstitution] = useState({ school: null, department: null });
  const [institutionError, setInstitutionError] = useState('');
  const [deleteItemTarget, setDeleteItemTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const load = useCallback(async () => {
    const purgeResult = await sb.rpc('lecturer_purge_expired_closed_items');
    if (!purgeResult.error) {
      const imageUrls = purgeResult.data?.deleted_images || [];
      const paths = imageUrls.map((url) => {
        try {
          const parsed = new URL(url);
          const marker = '/storage/v1/object/public/item-images/';
          return parsed.pathname.includes(marker) ? decodeURIComponent(parsed.pathname.split(marker)[1]) : null;
        } catch {
          return null;
        }
      }).filter(Boolean);
      if (paths.length) await sb.storage.from('item-images').remove(paths);
    }
    const pendingRequest = invokeFunction('list-course-rep-invitations', {})
      .then((data) => ({ data }))
      .catch((error) => ({ error }));
    const [c, r, i, pendingResult] = await Promise.all([
      sb.from('courses').select('id,code,title,programme_id,cohort_id,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name))),cohort:academic_cohorts(name)')
        .eq('lecturer_id', profile.id).eq('school_id', profile.school_id).order('code'),
      sb.from('course_reps').select('course_id,student_id,student:profiles!course_reps_student_id_fkey(display_name,full_name,email)').eq('assigned_by', profile.id),
      sb.from('items').select(ITEM_COLS).eq('created_by', profile.id).order('created_at', { ascending: false }),
      pendingRequest,
    ]);
    if (c.error) {
      setCourses([]);
      setCoursesError(`Could not load your courses: ${c.error.message}`);
    } else {
      setCourses(c.data || []);
      setCoursesError('');
    }
    if (i.error) {
      setItems([]);
      setItemsError(`Could not load your items: ${i.error.message}`);
      setItemStats({});
      setItemStatsError('');
      setItemStatsLoading(false);
    } else {
      const ownedItems = i.data || [];
      setItems(ownedItems);
      setItemsError('');
      if (!ownedItems.length) {
        setItemStats({});
        setItemStatsError('');
        setItemStatsLoading(false);
      } else {
        setItemStatsLoading(true);
        setItemStatsError('');
        try {
          const payments = await fetchAllPages(() => sb.from('payments')
            .select('item_id,payer_id,amount_kobo')
            .in('item_id', ownedItems.map((item) => item.id))
            .eq('status', 'success'));
          const stats = {};
          for (const payment of payments) {
            if (!stats[payment.item_id]) stats[payment.item_id] = { payers: new Set(), amount_kobo: 0 };
            stats[payment.item_id].payers.add(payment.payer_id);
            stats[payment.item_id].amount_kobo += Number(payment.amount_kobo || 0);
          }
          setItemStats(Object.fromEntries(Object.entries(stats).map(([id, value]) => [
            id, { count: value.payers.size, amount_kobo: value.amount_kobo },
          ])));
        } catch (statsError) {
          setItemStats({});
          setItemStatsError(`Could not load item payment summaries: ${statsError.message}`);
        } finally {
          setItemStatsLoading(false);
        }
      }
    }
    if (r.error) {
      setRepQueryError(`Could not load active course reps: ${r.error.message}`);
      setReps({});
    } else {
      setRepQueryError('');
      setReps(Object.fromEntries((r.data || []).map((x) => [x.course_id, { student_id: x.student_id, name: x.student?.display_name || x.student?.full_name || x.student?.email, email: x.student?.email }])));
    }
    if (pendingResult.error) {
      setRepLoadError(`Could not load pending course-rep invitations: ${pendingResult.error.message}`);
      setPendingReps({});
    } else {
      setRepLoadError('');
      const invitationsByCourse = {};
      for (const invitation of pendingResult.data.invitations || []) {
        if (!invitationsByCourse[invitation.course_id]) invitationsByCourse[invitation.course_id] = invitation;
      }
      setPendingReps(invitationsByCourse);
    }
  }, [profile.id, profile.school_id]);
  useEffect(() => { if (profile.approved) load(); }, [profile.approved, load]);
  useEffect(() => {
    if (!profile.approved) return undefined;
    const channel = sb
      .channel(`lecturer-live:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: `payee_id=eq.${profile.id}` }, (payload) => {
        if (isPaidPaymentTransition(payload)) playPayment();
        void load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `created_by=eq.${profile.id}` }, () => load())
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [profile.approved, profile.id, load, playPayment]);
  useEffect(() => {
    if (!profile.approved) return undefined;
    let active = true;
    Promise.all([
      sb.rpc('get_creator_payment_options', { p_creator_id: profile.id }),
      sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle(),
    ]).then(([accountsResult, settingsResult]) => {
      if (!active) return;
      const accounts = accountsResult.data || [];
      const settings = settingsResult.data?.value || {};
      setAvailableGateways(accounts.map((account) => account.gateway).filter((gateway) => (
        gateway === 'paystack'
          ? settings.paystack_enabled !== false
          : gateway === 'opay'
            ? settings.opay_enabled === true
            : settings.flutterwave_enabled === true
      )));
    }).catch(() => {
      if (active) setAvailableGateways([]);
    });
    return () => { active = false; };
  }, [profile.approved, profile.id]);
  useEffect(() => { if (profile.approved && tab === 'Course reps') load(); }, [profile.approved, tab, load]);
  useEffect(() => {
    let active = true;
    setProgrammesError('');
    setF((current) => ({ ...current, programme_id: '', cohort_id: '' }));
    if (!profile.department_id) {
      setProgrammes([]);
      setCohorts([]);
      return () => { active = false; };
    }
    setProgrammes(null);
    setCohorts([]);
    sb.from('academic_programmes').select('id,name').eq('department_id', profile.department_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setProgrammesError(`Could not load programmes: ${error.message}`);
          setProgrammes([]);
        } else setProgrammes(sortAcademicProgression(data || []));
      })
      .catch((loadError) => {
        if (!active) return;
        setProgrammesError(`Could not load programmes: ${loadError.message}`);
        setProgrammes([]);
      });
    return () => { active = false; };
  }, [profile.department_id, programmeReload]);
  useEffect(() => {
    let active = true;
    setCohortsError('');
    if (!f.programme_id) { setCohorts([]); return () => { active = false; }; }
    setCohorts(null);
    sb.from('academic_cohorts').select('id,name').eq('programme_id', f.programme_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setCohortsError(`Could not load classes or cohorts: ${error.message}`);
          setCohorts([]);
        } else setCohorts(sortAcademicProgression(data || []));
      })
      .catch((loadError) => {
        if (!active) return;
        setCohortsError(`Could not load classes or cohorts: ${loadError.message}`);
        setCohorts([]);
      });
    return () => { active = false; };
  }, [f.programme_id]);
  useEffect(() => {
    let active = true;
    if (!profile.school_id) {
      setInstitution({ school: null, department: null });
      setInstitutionError('');
      return () => { active = false; };
    }
    Promise.all([
      sb.from('schools').select('name,short_name').eq('id', profile.school_id).maybeSingle(),
      profile.department_id
        ? sb.from('departments').select('name').eq('id', profile.department_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]).then(([schoolResult, departmentResult]) => {
      if (!active) return;
      if (schoolResult.error) throw schoolResult.error;
      if (departmentResult.error) throw departmentResult.error;
      setInstitution({ school: schoolResult.data, department: departmentResult.data });
      setInstitutionError('');
    }).catch((loadError) => {
      if (active) setInstitutionError(`Could not load institution details: ${loadError.message}`);
    });
    return () => { active = false; };
  }, [profile.department_id, profile.school_id]);
  if (!profile.approved) return (
    <DashShell title="Waiting for approval" sub="A Swint' administrator is checking your lecturer account.">
      <Empty>You can start as soon as you are approved. Until then you cannot create items or collect payments.</Empty>
    </DashShell>);
  const addCourse = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.programme_id || !f.cohort_id) { setErr('Choose the programme and class/cohort this course is for.'); return; }
    const { error } = await sb.from('courses').insert({
      code: f.code.trim().toUpperCase(),
      title: f.title.trim(),
      lecturer_id: profile.id,
      school_id: profile.school_id,
      department_id: profile.department_id,
      programme_id: f.programme_id,
      cohort_id: f.cohort_id,
    });
    if (error) setErr(error.code === '23505' ? 'You already added a course with this code.' : `Could not add the course: ${error.message}`);
    else { setF({ ...f, code: '', title: '' }); load(); }
  };
  const close = async (id) => {
    const { error } = await sb.from('items').update({ status: 'closed', closed_at: new Date().toISOString() }).eq('id', id);
    if (error) setItemsError(`Could not close the item: ${error.message}`);
    else load();
  };
  const reopen = async (id) => {
    const { error } = await sb.from('items').update({ status: 'open', closed_at: null }).eq('id', id).is('archived_at', null);
    if (error) setItemsError(`Could not reopen the item: ${error.message}`);
    else load();
  };
  const deleteClosedItem = async () => {
    if (!deleteItemTarget || deleteBusy) return;
    setDeleteBusy(true);
    setItemsError('');
    try {
      const { data, error } = await sb.rpc('lecturer_delete_closed_item', { p_item_id: deleteItemTarget.id });
      if (error) throw error;
      const imageUrls = data?.image_urls || [];
      const paths = imageUrls.map((url) => {
        try {
          const parsed = new URL(url);
          const marker = '/storage/v1/object/public/item-images/';
          return parsed.pathname.includes(marker) ? decodeURIComponent(parsed.pathname.split(marker)[1]) : null;
        } catch {
          return null;
        }
      }).filter(Boolean);
      if (paths.length) await sb.storage.from('item-images').remove(paths);
      setDeleteItemTarget(null);
      await load();
    } catch (deleteError) {
      setItemsError(deleteError.message || 'Could not delete the item.');
    } finally {
      setDeleteBusy(false);
    }
  };
  const switchGateway = async (id, gateway) => {
    if (!availableGateways.includes(gateway)) {
      setItemsError('That payment gateway is not configured or enabled.');
      return;
    }
    const { error } = await sb.from('items')
      .update({ providers: [gateway], selected_gateway: gateway })
      .eq('id', id)
      .eq('created_by', profile.id);
    if (error) setItemsError(`Could not change the preferred gateway: ${error.message}`);
    else load();
  };
  const publishDraft = async (id) => {
    const item = items.find((entry) => entry.id === id);
    if (!item) return;
    const [accountsResult, settingsResult] = await Promise.all([
      sb.rpc('get_creator_payment_options', { p_creator_id: item.payee_id }).then((result) => ({ data: result.data?.map((account) => ({ gateway: account.gateway })), error: result.error })),
      sb.from('platform_settings').select('value').eq('key', 'payments').maybeSingle(),
    ]);
    if (accountsResult.error || settingsResult.error || !settingsResult.data) {
      setItemsError(`Could not check the draft's payment options${accountsResult.error ? `: ${accountsResult.error.message}` : settingsResult.error ? `: ${settingsResult.error.message}` : '.'}`);
      return;
    }
    const enabled = settingsResult.data.value;
    const availableGateways = (accountsResult.data || []).map((account) => account.gateway).filter((gateway) => (
      (
        (gateway === 'paystack' && enabled.paystack_enabled !== false)
        || (gateway === 'opay' && enabled.opay_enabled === true)
        || (gateway === 'flutterwave' && enabled.flutterwave_enabled === true)
      )
    ));
    const selectedProviders = item.providers?.filter((gateway) => (
      accountsResult.data?.some((account) => account.gateway === gateway)
      && (
        (gateway === 'paystack' && enabled.paystack_enabled !== false)
        || (gateway === 'opay' && enabled.opay_enabled === true)
        || (gateway === 'flutterwave' && enabled.flutterwave_enabled === true)
      )
    ));
    const providers = selectedProviders?.length ? selectedProviders : availableGateways;
    if (!providers?.length) {
      setItemsError('Connect and select at least one enabled payment option before publishing this draft.');
      return;
    }
    const selectedGateway = providers.includes(item.selected_gateway) ? item.selected_gateway : providers[0];
    const { error } = await sb.from('items').update({
      is_draft: false,
      status: 'open',
      providers,
      selected_gateway: selectedGateway,
    }).eq('id', id).eq('is_draft', true);
    if (error) setItemsError(`Could not publish the draft: ${error.message}`);
    else load();
  };
  const navItems = [
    { label: 'Dashboard', icon: LayoutDashboard },
    { label: 'Items', icon: CreditCard },
    { label: 'Courses', icon: BookOpen },
    { label: 'Course reps', icon: GraduationCap },
    { label: 'Academic directory', icon: Building2 },
    { label: 'Payments', icon: CircleDollarSign },
    { label: 'Verify / Scan', icon: CheckCircle2 },
    { label: 'Support', icon: MessageSquare },
    { label: 'Chats', icon: MessageSquare },
    { label: 'Account', icon: UserRound },
  ];
  const displayName = profileDisplayName(profile);
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  const publishedItems = items.filter((item) => !item.is_draft);
  const openItemCount = publishedItems.filter((item) => item.status === 'open' && !item.archived_at).length;
  const collectedAmountKobo = Object.values(itemStats).reduce((sum, stats) => sum + Number(stats.amount_kobo || 0), 0);
  return (
    <div className={`dashboard-page dashboard-page--white lecturer-portal${sidebarOpen ? ' lecturer-sidebar-open' : ''}`}>
      <AcademicDoodleBackground />
      {sidebarOpen && <button type="button" className="lecturer-sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`lecturer-sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Lecturer navigation">
        <div className="lecturer-brand"><Logo /><span>LECTURER SPACE</span></div>
        <nav className="lecturer-nav" aria-label="Dashboard sections">
          {navItems.map(({ label, icon: Icon }) => (
            <button type="button" key={label} className={`lecturer-nav-link${tab === label ? ' is-active' : ''}`} aria-current={tab === label ? 'page' : undefined} onClick={() => { navigation.navigate(label); setSidebarOpen(false); setSelectedItem(null); }}>
              <Icon size={18} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
          <LocationSharingMenuItem className="lecturer-nav-link location-sharing-nav-link" />
        </nav>
        <div className="lecturer-sidebar-promo"><BookOpen size={25} aria-hidden="true" /><b>Teach. Organise. Collect.</b><span>Manage course items and payments in one place.</span></div>
        <Link to="/" className="lecturer-sidebar-utility"><ExternalLink size={16} aria-hidden="true" />Public site</Link>
        <PortalAccountFooter
          showMyAccount={false}
          onLogout={() => signOut(auth)}
        />
      </aside>
      <div className="lecturer-workspace">
        <header className="lecturer-topbar">
          <div className="lecturer-topbar-left">
            <button type="button" className="lecturer-menu-button" aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>
              {sidebarOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
            <div className="student-campus-context"><Building2 size={18} aria-hidden="true" /><span><b>{institution.school?.short_name || institution.school?.name || 'Your institution'}</b><small>{institution.department?.name || 'Lecturer account'}</small></span></div>
          </div>
          <div className="lecturer-topbar-right">
            <AmbientAudioDashboardStatus />
            <AlertsBell />
            {hasMultipleRoles(profile) && <Link className="student-role-switch-link" to="/role-select">Switch role</Link>}
            <div className="lecturer-topbar-profile">
              <span className="lecturer-avatar" aria-hidden="true">{initials}</span>
              <span><b>{displayName}</b></span>
              <span className="student-role-badge"><GraduationCap size={15} aria-hidden="true" />Lecturer</span>
            </div>
          </div>
        </header>
        <main className="lecturer-main" aria-busy={navigation.loading}>
          <PortalNavigationLoader active={navigation.loading} label={`Loading ${tab.toLowerCase()}…`} />
          {institutionError && <p className="error student-dashboard-error" role="alert">{institutionError}</p>}
          {tab === 'Dashboard' ? (
            courses === null ? <p role="status">Loading your lecturer dashboard…</p> : (
              <>
                {coursesError && <p className="error student-dashboard-error" role="alert">{coursesError} <button type="button" className="student-inline-button" onClick={load}>Try again</button></p>}
                <LecturerOverview profile={profile} courses={courses} items={items} itemStats={itemStats} itemStatsLoading={itemStatsLoading} itemStatsError={itemStatsError} onNavigate={navigation.navigate} />
              </>
            )
          ) : (
            <section className="student-card lecturer-section-card">
              <div className="student-tab-heading lecturer-section-heading">
                <div><span className="student-eyebrow">LECTURER SPACE</span><h1>{tab}</h1></div>
                {tab === 'Items' && <button type="button" className="student-text-action" onClick={load}>Refresh items <ArrowRight size={15} aria-hidden="true" /></button>}
              </div>
              {institutionError && <p className="error" role="alert">{institutionError}</p>}
              {coursesError && <p className="error" role="alert">{coursesError} <button type="button" className="student-inline-button" onClick={load}>Try again</button></p>}
              {tab === 'Academic directory' ? <LecturerAcademicDirectory />
                : tab === 'Account' ? <LecturerAccount />
                  : tab === 'Verify / Scan' ? <LecturerVerify />
                    : tab === 'Support' ? <SupportInbox onNavigate={navigation.navigate} />
                      : tab === 'Chats' ? <UserChats />
                      : tab === 'Payments' ? <Received items={items} />
                        : courses === null ? <p role="status">Loading…</p>
                          : tab === 'Courses' ? (
        <>
          {!profile.department_id && <p className="note">Set your faculty and department in Account to load the programmes available for your courses. <button type="button" className="student-inline-button" onClick={() => navigation.navigate('Account')}>Open Account</button></p>}
          {profile.department_id && programmes?.length === 0 && !programmesError && <p className="note">No active programmes are listed under your department. Add or activate programmes in Academic directory. <button type="button" className="student-inline-button" onClick={() => navigation.navigate('Academic directory')}>Open Academic directory</button></p>}
          <form onSubmit={addCourse} className="inline-form lecturer-course-form">
            <input className="input" placeholder="Code, e.g. CSC 301" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required />
            <input className="input" placeholder="Course title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
            <PillSelect className="input lecturer-course-select" aria-label="Programme" value={f.programme_id} onChange={(e) => setF({ ...f, programme_id: e.target.value, cohort_id: '' })} disabled={programmes === null || !programmes?.length} required>
              <option value="">{!profile.department_id ? 'Set department in Account first' : programmes === null ? 'Loading programmes...' : programmes.length ? 'Select programme' : 'No programmes listed'}</option>
              {(programmes || []).map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
            </PillSelect>
            <PillSelect className="input lecturer-course-select" aria-label="Class or cohort" value={f.cohort_id} onChange={(e) => setF({ ...f, cohort_id: e.target.value })} disabled={!f.programme_id || cohorts === null || !cohorts?.length} required>
              <option value="">{!f.programme_id ? 'Choose a programme first' : cohorts === null ? 'Loading classes...' : cohorts.length ? 'Select class / cohort' : 'No classes listed'}</option>
              {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
            </PillSelect>
            <button className="btn btn-primary lecturer-add-course" disabled={!profile.department_id || programmes === null || !programmes?.length}>Add course</button>
          </form>
          {programmesError && <p className="error" role="alert">{programmesError} <button type="button" className="student-inline-button" onClick={() => setProgrammeReload((current) => current + 1)}>Try again</button></p>}
          {cohortsError && <p className="error" role="alert">{cohortsError}</p>}
          <p className="note">Each course targets one class/cohort. Existing payment items keep the cohort they were published for; remove the course rep before changing a course target.</p>
          {err && <p className="error" role="alert">{err}</p>}
          {courses.length === 0 ? <Empty>No courses yet. Add your first one above.</Empty> : (
            <ul className="rows">{courses.map((c) => (
              <li key={c.id}>
                <div><b>{c.code}</b><span>{c.title} · {c.programme?.name || 'Programme not set'} · {c.cohort?.name || 'Cohort not set'}</span></div>
                {programmes?.length > 0 && <CourseTargetEditor key={`${c.id}-${c.programme_id}-${c.cohort_id}`} course={c} programmes={programmes} onChanged={load} />}
              </li>
            ))}</ul>)}
          <LecturerCourseEnrollmentRoster courses={courses} />
        </>) : tab === 'Course reps' ? (
        courses.length === 0 ? <Empty>Add a course first, then appoint its course rep here.</Empty> : (
          <>
            <div className="rep-toolbar">
              <p className="note">Enter the verified email on the student’s Swint' account. Prepare the invitation and send it from your email app; the student must accept while signed in to that account and be in this course’s programme and class/cohort.</p>
              <button className="btn btn-ghost btn-sm" type="button" onClick={load}>Refresh status</button>
            </div>
            {repQueryError && <p className="error" role="alert">{repQueryError}</p>}
            {repLoadError && <p className="error" role="alert">{repLoadError}</p>}
            <ul className="rows">{courses.map((c) => <RepRow key={c.id} course={c} rep={reps[c.id]} pending={pendingReps[c.id]} hasRepError={Boolean(repQueryError)} onChanged={load} />)}</ul>
          </>)) : (
        selectedItem ? <ItemPaidStudents item={selectedItem} onBack={() => setSelectedItem(null)} /> : (
          <div className="lecturer-items-section">
            <div className="lecturer-items-overview">
              <div className="lecturer-items-intro">
                <span className="lecturer-items-intro-icon"><CreditCard size={22} aria-hidden="true" /></span>
                <div><span className="student-eyebrow">COHORT COLLECTIONS</span><h2>Manage your items</h2><p>Publish items for a course or target a class/cohort anywhere in your institution.</p></div>
              </div>
              <div className="lecturer-items-stats" aria-label="Item summary">
                <article><span><ReceiptText size={15} aria-hidden="true" />Published</span><b>{itemsError ? '—' : publishedItems.length}</b></article>
                <article><span><CheckCircle2 size={15} aria-hidden="true" />Open</span><b>{itemsError ? '—' : openItemCount}</b></article>
                <article><span><CircleDollarSign size={15} aria-hidden="true" />Collected</span><b>{itemsError || itemStatsLoading || itemStatsError ? '—' : naira(collectedAmountKobo)}</b></article>
              </div>
            </div>
            <section className="lecturer-item-composer" aria-labelledby="lecturer-item-composer-title">
              <div className="lecturer-items-section-heading">
                <span className="lecturer-items-section-icon"><ReceiptText size={18} aria-hidden="true" /></span>
                <div><h2 id="lecturer-item-composer-title">Create an item</h2><p>Choose a course or select the faculty, department, programme, and cohort it is for.</p></div>
              </div>
              <ItemForm key={courses.length} courses={courses} reps={reps} onCreated={load} />
            </section>
            <section className="lecturer-published-items" aria-labelledby="lecturer-published-items-title">
              <div className="lecturer-items-section-heading">
                <span className="lecturer-items-section-icon"><BookOpen size={18} aria-hidden="true" /></span>
                <div><h2 id="lecturer-published-items-title">Your items</h2><p>Publish drafts, manage availability, and review your cohort collections.</p></div>
                <span className="lecturer-items-count">{itemsError ? '—' : items.length}</span>
              </div>
              {itemsError && <p className="error" role="alert">{itemsError}</p>}
              {itemStatsError && <p className="error" role="alert">{itemStatsError}</p>}
              <ItemList
                items={items}
                onClose={close}
                onReopen={reopen}
                onDelete={setDeleteItemTarget}
                onPublish={publishDraft}
                onGatewayChange={switchGateway}
                availableGateways={availableGateways}
                onViewPaid={setSelectedItem}
                paymentStats={itemStats}
                paymentStatsLoading={itemStatsLoading}
                paymentStatsError={Boolean(itemStatsError)}
                empty="You have not published any items yet."
              />
            </section>
          </div>
        ))}
            </section>
          )}
        </main>
        <footer className="lecturer-footer"><span>© {new Date().getFullYear()} Swint'. All rights reserved.</span><span><CheckCircle2 size={14} aria-hidden="true" />Lecturer workspace</span></footer>
      </div>
      <SupportAgentButton onClick={() => { navigation.navigate('Support'); setSidebarOpen(false); }} />
      <ConfirmDialog
        open={Boolean(deleteItemTarget)}
        title="Delete this item permanently?"
        message={deleteItemTarget ? `"${deleteItemTarget.title}" will be removed completely. This cannot be undone.` : ''}
        confirmLabel="Yes, delete"
        cancelLabel="No, keep it"
        busyLabel="Deleting…"
        busy={deleteBusy}
        tone="danger"
        onConfirm={deleteClosedItem}
        onCancel={() => { if (!deleteBusy) setDeleteItemTarget(null); }}
      />
    </div>
  );
}