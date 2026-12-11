import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../auth.jsx';
import { invokeFunction, sb } from '../supabase';
import DashShell from '../components/DashShell.jsx';
import ItemForm from '../components/ItemForm.jsx';
import ItemList from '../components/ItemList.jsx';
import Tabs from '../components/Tabs.jsx';
import PayPanel from '../components/PayPanel.jsx';
import PaymentList from '../components/PaymentList.jsx';
import Received from '../components/Received.jsx';
import StudentAccount from '../components/StudentAccount.jsx';
import LecturerAcademicDirectory from '../components/LecturerAcademicDirectory.jsx';
import LecturerVerify from '../components/LecturerVerify.jsx';
import SupportInbox from '../components/SupportInbox.jsx';

function CoursesTab() {
  const { profile } = useAuth();
  const [courses, setCourses] = useState(null); const [mine, setMine] = useState(new Set()); const [q, setQ] = useState('');
  const load = useCallback(async () => {
    if (!profile.cohort_id) { setCourses([]); setMine(new Set()); return; }
    const [c, e] = await Promise.all([
      sb.from('courses').select('id,code,title,lecturer_name,programme:academic_programmes(name),cohort:academic_cohorts(name)')
        .eq('cohort_id', profile.cohort_id).order('code'),
      sb.from('enrollments').select('course_id').eq('student_id', profile.id),
    ]);
    setCourses(c.data || []); setMine(new Set((e.data || []).map((x) => x.course_id)));
  }, [profile.cohort_id, profile.id]);
  useEffect(() => { load(); }, [load]);
  const toggle = async (id) => { mine.has(id) ? await sb.from('enrollments').delete().eq('course_id', id).eq('student_id', profile.id) : await sb.from('enrollments').insert({ course_id: id, student_id: profile.id }); load(); };
  if (!courses) return <p>Loading...</p>;
  const list = courses.filter((c) => (c.code + c.title + (c.lecturer_name || '') + (c.programme?.name || '') + (c.cohort?.name || '')).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <p className="note">These courses are for your selected class/cohort. Join the courses you take to see their payment items.</p>
      <input className="input" placeholder="Search by code, title or lecturer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search courses" />
      {list.length === 0 ? <Empty>{courses.length ? 'No course matches your search.' : profile.cohort_id ? 'No courses have been listed for your class/cohort yet.' : 'Choose your programme and class/cohort under Account before joining courses.'}</Empty> : (
        <ul className="rows">{list.map((c) => (
          <li key={c.id}><div><b>{c.code}</b><span>{c.title} · {c.programme?.name} · {c.cohort?.name}{c.lecturer_name ? ` · ${c.lecturer_name}` : ''}</span></div>
            <button className={'btn btn-sm ' + (mine.has(c.id) ? 'btn-ghost' : 'btn-primary')} onClick={() => toggle(c.id)}>{mine.has(c.id) ? 'Leave' : 'Join'}</button></li>))}</ul>)}
    </>
  );
}

const Empty = ({ children }) => <p className="empty">{children}</p>;
const ITEM_COLS = 'id,title,description,image_urls,amount_kobo,deadline,providers,status,payee_name,created_by,archived_at,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name)';

export function Student() {
  const { profile } = useAuth();
  const [tab, setTab] = useState('To pay');
  const [toPay, setToPay] = useState(null);
  const [repCourses, setRepCourses] = useState([]);
  const [paid, setPaid] = useState([]);
  const [paying, setPaying] = useState(null);
  const load = useCallback(() => {
    sb.from('items').select(ITEM_COLS).eq('status', 'open').neq('created_by', profile.id).order('deadline', { nullsFirst: false }).then(({ data }) => setToPay(data || []));
    sb.from('course_reps').select('course:courses(id,code,title)').eq('student_id', profile.id).then(({ data }) => setRepCourses((data || []).map((r) => r.course)));
    sb.from('payments').select('id,item_id,status,tx_code,total_kobo,paid_at,item:items(title,description,deadline,payee_name,programme:academic_programmes(name,department:departments(name,academic_unit:academic_units(name),school:schools(short_name,name))),cohort:academic_cohorts(name),course:courses(code,title,lecturer_name))').eq('payer_id', profile.id).eq('status', 'success').order('paid_at', { ascending: false }).then(({ data }) => setPaid(data || []));
  }, [profile.id]);
  useEffect(load, [load]);
  const paidIds = new Set(paid.map((p) => p.item_id));
  return (
    <DashShell title={`Hello, ${profile.full_name.split(' ')[0]}`} sub="Pay what you owe and keep your receipts in one place.">
      {repCourses.length > 0 && <div className="panel"><h3>Course rep</h3><p>You are the course rep for {repCourses.map((c) => c.code).join(', ')}. Your lecturer can choose you to receive a collection.</p></div>}
      <Tabs tabs={['To pay', 'Receipts', 'My courses', 'Support', 'Account']} value={tab} onChange={setTab} />
      {tab === 'To pay' ? (
        <>
          {paying && <PayPanel item={paying} onClose={() => setPaying(null)} />}
          {toPay === null ? <p>Loading...</p> : <ItemList items={toPay} paidIds={paidIds} onPay={setPaying} empty="Nothing to pay right now. Join your courses under My courses to see items published by your lecturers." />}
        </>) : tab === 'Receipts' ? (
        <PaymentList rows={paid} mode="paid" empty="No receipts yet. Once you pay for an item, your receipt and QR code appear here." />
        ) : tab === 'My courses' ? <CoursesTab /> : tab === 'Support' ? <SupportInbox /> : <StudentAccount />}
    </DashShell>
  );
}

function LecturerAccount() {
  const { profile, refresh } = useAuth();
  const [schools, setSchools] = useState([]);
  const [schoolId, setSchoolId] = useState(profile.school_id || '');
  const [units, setUnits] = useState(null);
  const [academicUnitId, setAcademicUnitId] = useState(profile.academic_unit_id || '');
  const [departments, setDepartments] = useState(null);
  const [departmentId, setDepartmentId] = useState(profile.department_id || '');
  const [archiveItems, setArchiveItems] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    sb.from('schools').select('id,name,short_name').eq('active', true).order('short_name')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load institutions: ${loadError.message}`);
        else setSchools(data || []);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!schoolId) { setUnits([]); return () => { active = false; }; }
    setUnits(null);
    setDepartments(null);
    sb.from('academic_units').select('id,name,unit_type').eq('school_id', schoolId).eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(`Could not load faculties and schools: ${loadError.message}`);
        else setUnits(data || []);
      });
    return () => { active = false; };
  }, [schoolId]);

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
    setSchoolId(profile.school_id || '');
    setAcademicUnitId(profile.academic_unit_id || '');
    setDepartmentId(profile.department_id || '');
  }, [profile.academic_unit_id, profile.department_id, profile.school_id]);

  const changed = schoolId !== profile.school_id
    || (academicUnitId || null) !== (profile.academic_unit_id || null)
    || (departmentId || null) !== (profile.department_id || null);

  const changeInstitution = async (event) => {
    event.preventDefault();
    if (!schoolId || !academicUnitId || !departmentId) {
      setError('Choose your institution, faculty or school, and department.');
      return;
    }
    const changingSchool = schoolId !== profile.school_id;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { error: rpcError } = await sb.rpc('update_my_lecturer_academic_profile', {
        p_school_id: schoolId,
        p_academic_unit_id: academicUnitId,
        p_department_id: departmentId,
        p_archive_items: archiveItems,
      });
      if (rpcError) throw rpcError;
      await refresh();
      setMessage(changingSchool
        ? archiveItems
          ? 'Your academic profile changed. Existing items were archived and remain available to Super Admin.'
          : 'Your academic profile changed. Existing items stay active at their previous institution.'
        : 'Your faculty or school and department have been updated.');
    } catch (changeError) {
      setError(`Could not change your institution: ${changeError.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>Academic profile</h2>
      <p>Your current institution is <b>{schools.find((school) => school.id === profile.school_id)?.name || 'loading...'}</b>.</p>
      <p className="note">Choose the institution, faculty or school, and department from the directory. Existing items stay attached to their original institution so student access and payment history remain consistent.</p>
      <form className="stack" onSubmit={changeInstitution}>
        <label className="field"><span>Institution</span>
          <select className="input" value={schoolId} onChange={(event) => { setSchoolId(event.target.value); setAcademicUnitId(''); setDepartmentId(''); setArchiveItems(false); }} required>
            <option value="" disabled>Choose an institution</option>
            {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} — {school.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Faculty or school</span>
          <select className="input" value={academicUnitId} onChange={(event) => { setAcademicUnitId(event.target.value); setDepartmentId(''); }} disabled={!schoolId || units === null || units.length === 0} required>
            <option value="">{!schoolId ? 'Choose an institution first' : units === null ? 'Loading faculties and schools...' : units.length ? 'Select your faculty or school' : 'No faculties or schools listed'}</option>
            {(units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'} · {unit.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Department</span>
          <select className="input" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} disabled={!academicUnitId || departments === null || departments.length === 0} required>
            <option value="">{!academicUnitId ? 'Choose a faculty or school first' : departments === null ? 'Loading departments...' : departments.length ? 'Select your department' : 'No departments listed under this unit'}</option>
            {(departments || []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
        </label>
        {schoolId !== profile.school_id && (
          <fieldset className="institution-item-choice">
            <legend>What should happen to your current items at the old institution?</legend>
            <label><input type="radio" name="lecturer-item-transfer" checked={!archiveItems} onChange={() => setArchiveItems(false)} /> Keep them active at the previous institution</label>
            <label><input type="radio" name="lecturer-item-transfer" checked={archiveItems} onChange={() => setArchiveItems(true)} /> Archive them (they remain stored for Super Admin)</label>
          </fieldset>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="ok" role="status">{message}</p>}
        <button className="btn btn-primary" disabled={busy || !changed || !academicUnitId || !departmentId}>{busy ? 'Saving...' : 'Save academic profile'}</button>
      </form>
    </section>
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
          } else setCohorts(data || []);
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
        <select className="input" aria-label={`Programme for ${course.code}`} value={programmeId} onChange={(event) => { setProgrammeId(event.target.value); setCohortId(''); }} required>
          <option value="">Select programme</option>
          {programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
        </select>
        <select className="input" aria-label={`Class or cohort for ${course.code}`} value={cohortId} onChange={(event) => setCohortId(event.target.value)} disabled={!programmeId || cohorts === null || !cohorts?.length} required>
          <option value="">{!programmeId ? 'Choose a programme first' : cohorts === null ? 'Loading cohorts...' : 'Select class / cohort'}</option>
          {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
        </select>
        <button className="btn btn-ghost btn-sm" disabled={busy || cohorts === null || !cohortId || (course.programme_id === programmeId && course.cohort_id === cohortId)}>
          {busy ? 'Saving...' : course.cohort_id ? 'Update target' : 'Set target'}
        </button>
        {error && <p className="error wide" role="alert">{error}</p>}
      </form>
    );
}

export function Lecturer() {
  const { profile } = useAuth();
  const [tab, setTab] = useState('Items');
  const [courses, setCourses] = useState(null);
  const [reps, setReps] = useState({});
  const [pendingReps, setPendingReps] = useState({});
  const [repLoadError, setRepLoadError] = useState('');
  const [repQueryError, setRepQueryError] = useState('');
  const [items, setItems] = useState([]);
  const [programmes, setProgrammes] = useState(null);
  const [cohorts, setCohorts] = useState(null);
  const [f, setF] = useState({ code: '', title: '', programme_id: '', cohort_id: '' });
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const pendingRequest = invokeFunction('list-course-rep-invitations', {})
      .then((data) => ({ data }))
      .catch((error) => ({ error }));
    const [c, r, i, pendingResult] = await Promise.all([
      sb.from('courses').select('id,code,title,programme_id,cohort_id,programme:academic_programmes(name),cohort:academic_cohorts(name)')
        .eq('lecturer_id', profile.id).eq('school_id', profile.school_id).order('code'),
      sb.from('course_reps').select('course_id,student_id,student:profiles!course_reps_student_id_fkey(full_name,email)').eq('assigned_by', profile.id),
      sb.from('items').select(ITEM_COLS).eq('created_by', profile.id).order('created_at', { ascending: false }),
      pendingRequest,
    ]);
    setCourses(c.data || []); setItems(i.data || []);
    if (r.error) {
      setRepQueryError(`Could not load active course reps: ${r.error.message}`);
      setReps({});
    } else {
      setRepQueryError('');
      setReps(Object.fromEntries((r.data || []).map((x) => [x.course_id, { student_id: x.student_id, name: x.student?.full_name || x.student?.email, email: x.student?.email }])));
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
  useEffect(() => { if (profile.approved && tab === 'Course reps') load(); }, [profile.approved, tab, load]);
  useEffect(() => {
    let active = true;
    if (!profile.department_id) { setProgrammes([]); return () => { active = false; }; }
    setProgrammes(null);
    sb.from('academic_programmes').select('id,name').eq('department_id', profile.department_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr(`Could not load programmes: ${error.message}`);
          setProgrammes([]);
        } else setProgrammes(data || []);
      });
    return () => { active = false; };
  }, [profile.department_id]);
  useEffect(() => {
    let active = true;
    if (!f.programme_id) { setCohorts([]); return () => { active = false; }; }
    setCohorts(null);
    sb.from('academic_cohorts').select('id,name').eq('programme_id', f.programme_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr(`Could not load classes or cohorts: ${error.message}`);
          setCohorts([]);
        } else setCohorts(data || []);
      });
    return () => { active = false; };
  }, [f.programme_id]);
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
  const close = async (id) => { await sb.from('items').update({ status: 'closed' }).eq('id', id); load(); };
  return (
    <DashShell title="Lecturer space" sub="Add courses, appoint a course rep for each, and publish what students pay for.">
      <Tabs tabs={['Items', 'Courses', 'Course reps', 'Academic directory', 'Payments', 'Verify / Scan', 'Support', 'Account']} value={tab} onChange={setTab} />
      {tab === 'Academic directory' ? <LecturerAcademicDirectory /> : tab === 'Account' ? <LecturerAccount /> : tab === 'Verify / Scan' ? <LecturerVerify /> : tab === 'Support' ? <SupportInbox /> : courses === null ? <p>Loading...</p> : tab === 'Payments' ? <Received /> : tab === 'Courses' ? (
        <>
          {programmes?.length === 0 && <p className="note">No programmes are listed under your department yet. Ask a Super Admin to add programmes and class/cohort entries in Academic directory.</p>}
          <form onSubmit={addCourse} className="inline-form">
            <input className="input" placeholder="Code, e.g. CSC 301" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required />
            <input className="input" placeholder="Course title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
            <select className="input" aria-label="Programme" value={f.programme_id} onChange={(e) => setF({ ...f, programme_id: e.target.value, cohort_id: '' })} disabled={programmes === null || !programmes?.length} required>
              <option value="">{programmes === null ? 'Loading programmes...' : programmes.length ? 'Select programme' : 'No programmes listed'}</option>
              {(programmes || []).map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
            </select>
            <select className="input" aria-label="Class or cohort" value={f.cohort_id} onChange={(e) => setF({ ...f, cohort_id: e.target.value })} disabled={!f.programme_id || cohorts === null || !cohorts?.length} required>
              <option value="">{!f.programme_id ? 'Choose a programme first' : cohorts === null ? 'Loading classes...' : cohorts.length ? 'Select class / cohort' : 'No classes listed'}</option>
              {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
            </select>
            <button className="btn btn-primary" disabled={programmes === null || !programmes?.length}>Add course</button>
          </form>
          <p className="note">Each course targets one class/cohort. Existing payment items keep the cohort they were published for; remove the course rep before changing a course target.</p>
          {err && <p className="error" role="alert">{err}</p>}
          {courses.length === 0 ? <Empty>No courses yet. Add your first one above.</Empty> : (
            <ul className="rows">{courses.map((c) => (
              <li key={c.id}>
                <div><b>{c.code}</b><span>{c.title} · {c.programme?.name || 'Programme not set'} · {c.cohort?.name || 'Cohort not set'}</span></div>
                {programmes?.length > 0 && <CourseTargetEditor key={`${c.id}-${c.programme_id}-${c.cohort_id}`} course={c} programmes={programmes} onChanged={load} />}
              </li>
            ))}</ul>)}
        </>) : tab === 'Course reps' ? (
        courses.length === 0 ? <Empty>Add a course first, then appoint its course rep here.</Empty> : (
          <>
            <div className="rep-toolbar">
              <p className="note">Enter the verified email on the student’s Swint account. Prepare the invitation and send it from your email app; the student must accept while signed in to that account and be in this course’s programme and class/cohort.</p>
              <button className="btn btn-ghost btn-sm" type="button" onClick={load}>Refresh status</button>
            </div>
            {repQueryError && <p className="error" role="alert">{repQueryError}</p>}
            {repLoadError && <p className="error" role="alert">{repLoadError}</p>}
            <ul className="rows">{courses.map((c) => <RepRow key={c.id} course={c} rep={reps[c.id]} pending={pendingReps[c.id]} hasRepError={Boolean(repQueryError)} onChanged={load} />)}</ul>
          </>)) : (
        courses.length === 0 ? <Empty>Add a course first. Every item belongs to one of your courses.</Empty> : (
          <>
            <ItemForm key={courses.length} courses={courses} reps={reps} courseRequired onCreated={load} />
            <h2>Your items</h2>
            <ItemList items={items} onClose={close} empty="You have not published any items yet." />
          </>))}
    </DashShell>
  );
}