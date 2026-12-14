import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { sb } from '../supabase';

const CHANGE_LIMIT = 3;

export default function StudentAccount() {
  const { profile, refresh } = useAuth();
  const [schools, setSchools] = useState(null);
  const [units, setUnits] = useState(null);
  const [departments, setDepartments] = useState(null);
  const [programmes, setProgrammes] = useState(null);
  const [cohorts, setCohorts] = useState(null);
  const [schoolId, setSchoolId] = useState(profile.school_id);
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
      sb.from('schools').select('id,name,short_name,active').order('name'),
      sb.from('course_reps').select('id').eq('student_id', profile.id).limit(1),
    ]).then(([schoolResult, repResult]) => {
      if (!active) return;
      if (schoolResult.error || repResult.error) {
        setError('Could not load your account settings. Refresh the page and try again.');
      } else {
        setSchools(schoolResult.data);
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
  }, [profile.id]);

  useEffect(() => {
    setSchoolId(profile.school_id);
    setAcademicUnitId(profile.academic_unit_id || '');
    setDepartmentId(profile.department_id || '');
    setProgrammeId(profile.programme_id || '');
    setCohortId(profile.cohort_id || '');
    setChanges(profile.academic_profile_changes || 0);
    setMatricNumber(profile.matric_number || '');
  }, [profile.academic_profile_changes, profile.academic_unit_id, profile.cohort_id, profile.department_id, profile.matric_number, profile.programme_id, profile.school_id]);

  useEffect(() => {
    let active = true;
    if (!schoolId) { setUnits([]); return () => { active = false; }; }
    setUnits(null);
    setDepartments(null);
    sb.from('academic_units').select('id,name,unit_type').eq('school_id', schoolId).eq('active', true).order('name')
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
  }, [schoolId]);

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

  const visibleSchools = useMemo(
    () => (schools || []).filter((school) => school.active || school.id === profile.school_id),
    [profile.school_id, schools],
  );
  const changed = schoolId !== profile.school_id
    || (academicUnitId || null) !== (profile.academic_unit_id || null)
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
        p_school_id: schoolId,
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
    setMatricBusy(true);
    try {
      const { error: saveError } = await sb.rpc('update_my_matric_number', { p_matric_number: matricNumber });
      if (saveError) throw saveError;
      const session = await refresh();
      setMatricNumber(session?.profile?.matric_number || matricNumber.trim());
      setMatricMessage('Your matric number has been saved.');
    } catch (saveError) {
      setMatricError(saveError.message || 'Could not save your matric number. Try again.');
    } finally {
      setMatricBusy(false);
    }
  };

  if (loading) return <p>Loading account settings...</p>;

  return (
    <>
    <section className="panel account-panel" aria-labelledby="account-title">
      <div className="account-heading">
        <div>
          <p className="eyebrow">STUDENT ACCOUNT</p>
          <h2 id="account-title">Academic profile</h2>
        </div>
        <span className="change-count">{changes} of {CHANGE_LIMIT} changes used</span>
      </div>
      <p className="note">You can update your academic profile up to three times. Your payment history and receipts stay with your account.</p>
      {hasRep && <p className="account-notice">You are a course rep. Ask your lecturer to remove that role before changing your academic profile so it stays aligned with your assigned course.</p>}
      <form className="account-form" onSubmit={save}>
        <label className="field">
          <span>Institution</span>
          <select
            className="input"
            value={schoolId}
            onChange={(event) => { setSchoolId(event.target.value); setAcademicUnitId(''); setDepartmentId(''); setProgrammeId(''); setCohortId(''); setMessage(''); }}
            disabled={busy || limitReached || hasRep}
            required
          >
            {visibleSchools.map((school) => <option key={school.id} value={school.id}>{school.name} ({school.short_name})</option>)}
          </select>
        </label>
        <label className="field">
          <span>Faculty or school</span>
          <select
            className="input"
            value={academicUnitId}
            onChange={(event) => { setAcademicUnitId(event.target.value); setDepartmentId(''); setProgrammeId(''); setCohortId(''); setMessage(''); }}
            disabled={busy || limitReached || hasRep || units === null || units.length === 0}
            required
          >
            <option value="">{units === null ? 'Loading faculties and schools...' : units.length ? 'Select your faculty or school' : 'No faculties or schools listed'}</option>
            {(units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'} · {unit.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Department</span>
          <select
            className="input"
            value={departmentId}
            onChange={(event) => { setDepartmentId(event.target.value); setProgrammeId(''); setCohortId(''); setMessage(''); }}
            disabled={busy || limitReached || hasRep || departments === null || departments.length === 0}
            required
          >
            <option value="">{!academicUnitId ? 'Choose a faculty or school first' : departments === null ? 'Loading departments...' : departments.length ? 'Select a department' : 'No departments listed under this unit'}</option>
            {(departments || []).map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Programme</span>
          <select
            className="input"
            value={programmeId}
            onChange={(event) => { setProgrammeId(event.target.value); setCohortId(''); setMessage(''); }}
            disabled={busy || limitReached || hasRep || !departmentId || programmes === null || programmes.length === 0}
            required
          >
            <option value="">{!departmentId ? 'Choose a department first' : programmes === null ? 'Loading programmes...' : programmes.length ? 'Select your programme' : 'No programmes listed'}</option>
            {(programmes || []).map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Class / cohort</span>
          <select
            className="input"
            value={cohortId}
            onChange={(event) => { setCohortId(event.target.value); setMessage(''); }}
            disabled={busy || limitReached || hasRep || !programmeId || cohorts === null || cohorts.length === 0}
            required
          >
            <option value="">{!programmeId ? 'Choose a programme first' : cohorts === null ? 'Loading classes and cohorts...' : cohorts.length ? 'Select your class or cohort' : 'No classes or cohorts listed'}</option>
            {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
          </select>
        </label>
        {limitReached && <p className="note">You have used all three changes. Contact support if your institution details need correcting.</p>}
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
          <h2 id="matric-title">Matric number</h2>
        </div>
      </div>
      <p className="note">Adding your matric number helps lecturers identify your payments. It is only shown with payments for items they own.</p>
      <form className="account-form" onSubmit={saveMatricNumber}>
        <label className="field">
          <span>Matric number (optional)</span>
          <input className="input" value={matricNumber} onChange={(event) => { setMatricNumber(event.target.value); setMatricMessage(''); }} maxLength={64} autoComplete="off" disabled={matricBusy} />
        </label>
        {matricError && <p className="error" role="alert">{matricError}</p>}
        {matricMessage && <p className="ok" role="status">{matricMessage}</p>}
        <div>
          <button className="btn btn-primary" type="submit" disabled={matricBusy || matricNumber.trim() === (profile.matric_number || '')}>
            {matricBusy ? 'Saving...' : 'Save matric number'}
          </button>
        </div>
      </form>
    </section>
    </>
  );
}
