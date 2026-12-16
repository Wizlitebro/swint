import { useEffect, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { useAuth } from '../auth.jsx';
import { sb } from '../supabase';

const CHANGE_LIMIT = 3;

export default function StudentAccount() {
  const { profile, refresh } = useAuth();
  const [institution, setInstitution] = useState(null);
  const [units, setUnits] = useState(null);
  const [departments, setDepartments] = useState(null);
  const [programmes, setProgrammes] = useState(null);
  const [cohorts, setCohorts] = useState(null);
  const [academicUnitId, setAcademicUnitId] = useState(profile.academic_unit_id || '');
  const [departmentId, setDepartmentId] = useState(profile.department_id || '');
  const [programmeId, setProgrammeId] = useState(profile.programme_id || '');
  const [cohortId, setCohortId] = useState(profile.cohort_id || '');
  const [changes, setChanges] = useState(profile.academic_profile_changes || 0);
  const [hasRep, setHasRep] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [matricNumber, setMatricNumber] = useState(profile.matric_number || '');
  const [matricBusy, setMatricBusy] = useState(false);
  const [matricError, setMatricError] = useState('');
  const [matricMessage, setMatricMessage] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      profile.school_id
        ? sb.from('schools').select('id,name,short_name').eq('id', profile.school_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      sb.from('course_reps').select('id').eq('student_id', profile.id).limit(1),
    ]).then(([schoolResult, repResult]) => {
      if (!active) return;
      if (schoolResult.error || repResult.error) {
        setError('Could not load your account settings. Refresh the page and try again.');
      } else {
        setInstitution(schoolResult.data);
        setHasRep((repResult.data || []).length > 0);
      }
      setLoading(false);
    }).catch(() => {
      if (active) {
        setError('Could not load your account settings. Refresh the page and try again.');
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [profile.id, profile.school_id]);

  useEffect(() => {
    setAcademicUnitId(profile.academic_unit_id || '');
    setDepartmentId(profile.department_id || '');
    setProgrammeId(profile.programme_id || '');
    setCohortId(profile.cohort_id || '');
    setChanges(profile.academic_profile_changes || 0);
    setMatricNumber(profile.matric_number || '');
  }, [profile.academic_profile_changes, profile.academic_unit_id, profile.cohort_id, profile.department_id, profile.matric_number, profile.programme_id]);

  useEffect(() => {
    let active = true;
    if (!profile.school_id) { setUnits([]); return () => { active = false; }; }
    setUnits(null);
    setDepartments(null);
    sb.from('academic_units').select('id,name,unit_type').eq('school_id', profile.school_id).eq('active', true).order('name')
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) {
          setError('Could not load faculties and schools for this institution.');
          setUnits([]);
        } else setUnits(data || []);
      })
      .catch(() => {
        if (active) {
          setError('Could not load faculties and schools for this institution.');
          setUnits([]);
        }
      });
    return () => { active = false; };
  }, [profile.school_id]);

  useEffect(() => {
    let active = true;
    if (!academicUnitId) { setDepartments([]); return () => { active = false; }; }
    setDepartments(null);
    sb.from('departments').select('id,name').eq('academic_unit_id', academicUnitId).eq('active', true).order('name')
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) {
          setError('Could not load departments for this faculty or school.');
          setDepartments([]);
        } else setDepartments(data || []);
      })
      .catch(() => {
        if (active) {
          setError('Could not load departments for this faculty or school.');
          setDepartments([]);
        }
      });
    return () => { active = false; };
  }, [academicUnitId]);
  useEffect(() => {
    let active = true;
    if (!departmentId) { setProgrammes([]); return () => { active = false; }; }
    setProgrammes(null);
    setCohorts(null);
    sb.from('academic_programmes').select('id,name').eq('department_id', departmentId).eq('active', true).order('name')
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) {
          setError('Could not load programmes for this department.');
          setProgrammes([]);
        } else setProgrammes(data || []);
      })
      .catch(() => {
        if (active) {
          setError('Could not load programmes for this department.');
          setProgrammes([]);
        }
      });
    return () => { active = false; };
  }, [departmentId]);

  useEffect(() => {
    let active = true;
    if (!programmeId) { setCohorts([]); return () => { active = false; }; }
    setCohorts(null);
    sb.from('academic_cohorts').select('id,name').eq('programme_id', programmeId).eq('active', true).order('name')
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) {
          setError('Could not load classes or cohorts for this programme.');
          setCohorts([]);
        } else setCohorts(data || []);
      })
      .catch(() => {
        if (active) {
          setError('Could not load classes or cohorts for this programme.');
          setCohorts([]);
        }
      });
    return () => { active = false; };
  }, [programmeId]);

  const changed = (academicUnitId || null) !== (profile.academic_unit_id || null)
    || (departmentId || null) !== (profile.department_id || null)
    || (programmeId || null) !== (profile.programme_id || null)
    || (cohortId || null) !== (profile.cohort_id || null);
  const limitReached = changes >= CHANGE_LIMIT;

  const save = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const { error: saveError } = await sb.rpc('update_student_academic_profile', {
        p_school_id: profile.school_id,
        p_academic_unit_id: academicUnitId,
        p_department_id: departmentId,
        p_programme_id: programmeId,
        p_cohort_id: cohortId,
      });
      if (saveError) throw saveError;

      const session = await refresh();
      if (!session?.profile) {
        setMessage('Your changes were saved. Refresh the page to update your account view.');
      } else {
        setChanges(session.profile.academic_profile_changes || 0);
        setMessage('Your academic profile and student cohort have been updated.');
      }
    } catch (saveError) {
      setError(saveError.message || 'Could not save your account changes. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const saveMatricNumber = async (event) => {
    event.preventDefault();
    setMatricError('');
    setMatricMessage('');
    const identifier = matricNumber.trim();
    if (!identifier) {
      setMatricError('Enter your matric number or application number.');
      return;
    }
    setMatricBusy(true);
    try {
      const { error: saveError } = await sb.rpc('update_my_matric_number', { p_matric_number: identifier });
      if (saveError) throw saveError;
      const session = await refresh();
      setMatricNumber(session?.profile?.matric_number || identifier);
      setMatricMessage('Your student identifier has been saved.');
    } catch (saveError) {
      setMatricError(saveError.message || 'Could not save your student identifier. Try again.');
    } finally {
      setMatricBusy(false);
    }
  };

  if (loading) return <p>Loading account settings...</p>;

  return (
    <div className="account-layout">
    <div className="account-main-column">
    <section className="panel account-panel" aria-labelledby="account-title">
      <div className="account-heading">
        <div>
          <p className="eyebrow">STUDENT ACCOUNT</p>
          <h2 id="account-title">Academic profile</h2>
        </div>
        <span className="change-count">{changes} of {CHANGE_LIMIT} changes used</span>
      </div>
      <p className="note">You can update your academic details up to three times. Your institution is fixed after onboarding; file a Support complaint for Super Admin review if it needs correcting. Your payment history and receipts stay with your account.</p>
      {hasRep && <p className="account-notice">You are a course rep. Ask your lecturer to remove that role before changing your academic profile so it stays aligned with your assigned course.</p>}
      <form className="account-form" onSubmit={save}>
        <label className="field">
          <span>Institution</span>
          <input
            className="input"
            value={institution ? `${institution.name} (${institution.short_name})` : profile.school_id ? 'Loading institution...' : 'No institution assigned'}
            readOnly
          />
          <small className="note">Institution changes require a complaint through Support and Super Admin review.</small>
        </label>
        <label className="field">
          <span>Faculty or school</span>
          <PillSelect
            className="input"
            value={academicUnitId}
            onChange={(event) => { setAcademicUnitId(event.target.value); setDepartmentId(''); setProgrammeId(''); setCohortId(''); setMessage(''); }}
            disabled={busy || limitReached || hasRep || units === null || units.length === 0}
            required
          >
            <option value="">{units === null ? 'Loading faculties and schools...' : units.length ? 'Select your faculty or school' : 'No faculties or schools listed'}</option>
            {(units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'} · {unit.name}</option>)}
          </PillSelect>
        </label>
        <label className="field">
          <span>Department</span>
          <PillSelect
            className="input"
            value={departmentId}
            onChange={(event) => { setDepartmentId(event.target.value); setProgrammeId(''); setCohortId(''); setMessage(''); }}
            disabled={busy || limitReached || hasRep || departments === null || departments.length === 0}
            required
          >
            <option value="">{!academicUnitId ? 'Choose a faculty or school first' : departments === null ? 'Loading departments...' : departments.length ? 'Select a department' : 'No departments listed under this unit'}</option>
            {(departments || []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </PillSelect>
        </label>
        <label className="field">
          <span>Programme</span>
          <PillSelect
            className="input"
            value={programmeId}
            onChange={(event) => { setProgrammeId(event.target.value); setCohortId(''); setMessage(''); }}
            disabled={busy || limitReached || hasRep || !departmentId || programmes === null || programmes.length === 0}
            required
          >
            <option value="">{!departmentId ? 'Choose a department first' : programmes === null ? 'Loading programmes...' : programmes.length ? 'Select your programme' : 'No programmes listed'}</option>
            {(programmes || []).map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
          </PillSelect>
        </label>
        <label className="field">
          <span>Class / cohort</span>
          <PillSelect
            className="input"
            value={cohortId}
            onChange={(event) => { setCohortId(event.target.value); setMessage(''); }}
            disabled={busy || limitReached || hasRep || !programmeId || cohorts === null || cohorts.length === 0}
            required
          >
            <option value="">{!programmeId ? 'Choose a programme first' : cohorts === null ? 'Loading classes and cohorts...' : cohorts.length ? 'Select your class or cohort' : 'No classes or cohorts listed'}</option>
            {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
          </PillSelect>
        </label>
        {limitReached && <p className="note">You have used all three academic detail changes. For an institution correction, file a Support complaint for Super Admin review.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="ok" role="status">{message}</p>}
        <div>
          <button className="btn btn-primary" type="submit" disabled={busy || !changed || limitReached}>
            {busy ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
    </section>
    <section className="panel account-panel" aria-labelledby="matric-title">
      <div className="account-heading">
        <div>
          <p className="eyebrow">STUDENT IDENTIFICATION</p>
          <h2 id="matric-title">Student identifier</h2>
        </div>
      </div>
      <p className="note">Your matric or application number appears on your payment receipts and helps lecturers identify your payments.</p>
      <form className="account-form" onSubmit={saveMatricNumber}>
        <label className="field">
          <span>Matric number or application number</span>
          <input className="input" placeholder="Enter your matric or application number" value={matricNumber} onChange={(event) => { setMatricNumber(event.target.value); setMatricMessage(''); }} maxLength={64} autoComplete="off" disabled={matricBusy} required />
          <small className="note student-identifier-help">If you don't have a matric number, enter your application number.</small>
        </label>
        {matricError && <p className="error" role="alert">{matricError}</p>}
        {matricMessage && <p className="ok" role="status">{matricMessage}</p>}
        <div>
          <button className="btn btn-primary" type="submit" disabled={matricBusy || !matricNumber.trim() || matricNumber.trim() === (profile.matric_number || '')}>
            {matricBusy ? 'Saving...' : 'Save identifier'}
          </button>
        </div>
      </form>
    </section>
    </div>
    </div>
  );
}
