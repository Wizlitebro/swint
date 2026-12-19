import { useEffect, useState } from 'react';
import PillSelect from './PillSelect';
import { invokeFunction, sb } from '../supabase';
import { sortAcademicProgression } from '../lib/academicOrdering.js';

export default function GeneralCourseRepInvites({ fixedSchoolId = '' }) {
  const [schools, setSchools] = useState([]);
  const [schoolId, setSchoolId] = useState(fixedSchoolId);
  const [departments, setDepartments] = useState([]);
  const [programmes, setProgrammes] = useState([]);
  const [cohorts, setCohorts] = useState([]);
  const [departmentId, setDepartmentId] = useState('');
  const [programmeId, setProgrammeId] = useState('');
  const [cohortId, setCohortId] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (fixedSchoolId) {
      setSchoolId(fixedSchoolId);
      return;
    }
    sb.from('schools').select('id,name,short_name').eq('active', true).order('name')
      .then(({ data }) => setSchools(data || []));
  }, [fixedSchoolId]);

  useEffect(() => {
    setDepartmentId(''); setDepartments([]);
    if (!schoolId) return;
    sb.from('departments').select('id,name').eq('school_id', schoolId).eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message);
        else setDepartments(data || []);
      });
  }, [schoolId]);

  useEffect(() => {
    setProgrammeId(''); setCohorts([]); setCohorts([]);
    if (!departmentId) return;
    sb.from('academic_programmes').select('id,name').eq('department_id', departmentId).eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message);
        else setProgrammes(sortAcademicProgression(data || []));
      });
  }, [departmentId]);

  useEffect(() => {
    setCohortId('');
    if (!programmeId) return;
    sb.from('academic_cohorts').select('id,name').eq('programme_id', programmeId).eq('active', true).order('name')
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message);
        else setCohorts(sortAcademicProgression(data || []));
      });
  }, [programmeId]);

  const prepare = async (event) => {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await invokeFunction('create-general-course-rep-invite', {
        email: email.trim(), school_id: schoolId, department_id: departmentId,
        programme_id: programmeId, cohort_id: cohortId,
      });
      const url = new URL('/accept-general-course-rep', window.location.origin);
      url.searchParams.set('token', result.token);
      const subject = `General Course Rep invitation on Swint'`;
      const body = `Hello,\n\nYou have been invited to be General Course Rep for ${result.department} · ${result.programme} · ${result.cohort} on Swint'.\n\nSign in or create your account with ${result.email}, verify the email, then open:\n${url.toString()}\n\nThis invitation expires in seven days.\n\nSwint'`;
      const recipient = result.email.split('@').map(encodeURIComponent).join('@');
      const mailto = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setMessage(`Invitation draft is ready for ${result.email}.`);
      window.location.href = mailto;
    } catch (prepareError) {
      setError(prepareError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2>Invite a General Course Rep</h2>
      <p className="note">Assign one representative to a department, programme and cohort. Existing Swint users can accept using their current credentials.</p>
      <form className="stack" onSubmit={prepare}>
        {!fixedSchoolId && <label className="field"><span>Institution</span><PillSelect className="input" value={schoolId} onChange={(event) => setSchoolId(event.target.value)} required><option value="">Choose institution</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} · {school.name}</option>)}</PillSelect></label>}
        <label className="field"><span>Department</span><PillSelect className="input" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)} disabled={!schoolId} required><option value="">Choose department</option>{departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</PillSelect></label>
        <label className="field"><span>Programme</span><PillSelect className="input" value={programmeId} onChange={(event) => setProgrammeId(event.target.value)} disabled={!departmentId} required><option value="">Choose programme</option>{programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}</PillSelect></label>
        <label className="field"><span>Cohort / level</span><PillSelect className="input" value={cohortId} onChange={(event) => setCohortId(event.target.value)} disabled={!programmeId} required><option value="">Choose cohort</option>{cohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}</PillSelect></label>
        <label className="field general-course-rep-invite-email"><span>Invitee email</span><input className="input" type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="ok" role="status">{message}</p>}
        <button className="btn btn-primary general-course-rep-prepare-button" type="submit" disabled={busy}>{busy ? 'Preparing...' : 'Prepare invitation email'}</button>
      </form>
    </section>
  );
}
