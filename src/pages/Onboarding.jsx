import { useEffect, useState } from 'react';
import PillSelect from '../components/PillSelect.jsx';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { sb } from '../supabase';
import { Shell, Field } from './Auth.jsx';
import { sortAcademicProgression } from '../lib/academicOrdering.js';
import OnboardingIdentityCapture from '../components/OnboardingIdentityCapture.jsx';

const PROFILE_TITLES = {
  student: ['Mr.', 'Miss'],
  lecturer: ['Mr.', 'Mrs.', 'Miss', 'Dr.', 'Prof.', 'Engr.', 'Barr.'],
  non_academic_staff: ['Mr.', 'Mrs.', 'Miss', 'Dr.', 'Prof.', 'Engr.', 'Barr.'],
};

export default function Onboarding() {
  const nav = useNavigate();
  const { user, onboard, ready } = useAuth();
  const [schools, setSchools] = useState(null);
  const [units, setUnits] = useState(null);
  const [departments, setDepartments] = useState(null);
  const [programmes, setProgrammes] = useState(null);
  const [cohorts, setCohorts] = useState(null);
  const [f, setF] = useState({ role: 'student', title: '', school_id: '', academic_unit_id: '', department_id: '', programme_id: '', cohort_id: '', full_name: user?.displayName || '', matric_number: '' });
  const [registrationConfirmed, setRegistrationConfirmed] = useState(false);
  const [identityPhoto, setIdentityPhoto] = useState('');
  const [identityPhotoConsent, setIdentityPhotoConsent] = useState(false);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!ready || !user) return undefined;
    let active = true;
    setSchools(null);
    sb.from('schools').select('id,name,short_name').eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setErr('Could not load institutions. Refresh the page and try again.');
        else setSchools(data || []);
      })
      .catch(() => {
        if (active) setErr('Could not load institutions. Refresh the page and try again.');
      });
    return () => { active = false; };
  }, [ready, user]);
  useEffect(() => {
    if (!f.school_id || f.role !== 'student') { setUnits([]); return; }
    let active = true;
    setUnits(null);
    setDepartments(null);
    sb.from('academic_units').select('id,name,unit_type').eq('school_id', f.school_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (active) {
          if (error) {
            setErr('Could not load faculties and schools for this institution.');
            setUnits([]);
          }
          else setUnits(data || []);
        }
      })
      .catch(() => {
        if (active) {
          setErr('Could not load faculties and schools for this institution.');
          setUnits([]);
        }
      });
    return () => { active = false; };
  }, [f.school_id, f.role]);
  useEffect(() => {
    if (!f.academic_unit_id || f.role !== 'student') { setDepartments([]); return; }
    let active = true;
    setDepartments(null);
    sb.from('departments').select('id,name').eq('academic_unit_id', f.academic_unit_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr('Could not load departments for this faculty or school.');
          setDepartments([]);
        } else setDepartments(data || []);
      })
      .catch(() => {
        if (active) {
          setErr('Could not load departments for this faculty or school.');
          setDepartments([]);
        }
      });
    return () => { active = false; };
  }, [f.academic_unit_id, f.role]);
  useEffect(() => {
    if (!f.department_id || f.role !== 'student') { setProgrammes([]); return; }
    let active = true;
    setProgrammes(null);
    setCohorts(null);
    sb.from('academic_programmes').select('id,name').eq('department_id', f.department_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr('Could not load programmes for this department.');
          setProgrammes([]);
        } else setProgrammes(sortAcademicProgression(data || []));
      })
      .catch(() => {
        if (active) {
          setErr('Could not load programmes for this department.');
          setProgrammes([]);
        }
      });
    return () => { active = false; };
  }, [f.department_id, f.role]);
  useEffect(() => {
    if (!f.programme_id || f.role !== 'student') { setCohorts([]); return; }
    let active = true;
    setCohorts(null);
    sb.from('academic_cohorts').select('id,name').eq('programme_id', f.programme_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr('Could not load classes or cohorts for this programme.');
          setCohorts([]);
        } else setCohorts(sortAcademicProgression(data || []));
      })
      .catch(() => {
        if (active) {
          setErr('Could not load classes or cohorts for this programme.');
          setCohorts([]);
        }
      });
    return () => { active = false; };
  }, [f.programme_id, f.role]);
  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (f.role === 'student' && !f.matric_number.trim()) {
      setErr('Enter your matric number or application number.');
      return;
    }
    const needsIdentityReview = ['lecturer', 'non_academic_staff'].includes(f.role);
    if (needsIdentityReview && (!identityPhoto || !identityPhotoConsent)) {
      setErr('Take a live camera photo and confirm the temporary identity-review notice before continuing.');
      return;
    }
    setBusy(true);
    try {
      await onboard({
        ...f,
        registration_confirmed: registrationConfirmed,
        ...(needsIdentityReview ? {
          identity_photo_data_url: identityPhoto,
          identity_photo_consent: identityPhotoConsent,
        } : {}),
      });
      nav('/dashboard', { replace: true });
    } catch (x) {
      const detail = x instanceof Error ? x.message : String(x);
      setErr(/choose (your )?(academic )?level/i.test(detail)
        ? 'The registration service is still using the old level-based setup. Ask the administrator to apply migration 013 and redeploy the session function, then sign in again to finish setting up this account.'
        : detail);
    } finally { setBusy(false); }
  };
  return (
    <Shell title="Set up your space" sub="Choose how you will use Swint'. You cannot change this later without an administrator." caption="Choose your campus. Find your place." scene="pair" scrollable>
      <form onSubmit={submit} className="stack">
        <div className="choice onboarding-role-choice" role="radiogroup" aria-label="I am a">
          {['student', 'lecturer', 'non_academic_staff'].map((r) => (
            <button type="button" key={r} role="radio" aria-checked={f.role === r} className={'btn ' + (f.role === r ? 'btn-primary' : 'btn-ghost')} onClick={() => {
              setF((current) => ({ ...current, role: r, title: PROFILE_TITLES[r].includes(current.title) ? current.title : '' }));
              if (r !== f.role) {
                setIdentityPhoto('');
                setIdentityPhotoConsent(false);
              }
            }}>
              {r === 'student' ? 'Student' : r === 'lecturer' ? 'Lecturer' : 'Non-academic staff'}
            </button>
          ))}
        </div>
        <p className="note">General Course Reps are assigned to a cohort by an Institution Admin through an email invitation from the Institution Admin portal.</p>
        {f.role === 'lecturer' && <p className="note">Enter your name and institution to request lecturer access. A Super Admin or institution administrator must approve your account before you can collect payments.</p>}
        {f.role === 'non_academic_staff' && <p className="note">Submit a non-academic staff application for your institution. Academic details are not required. A Super Admin reviews your identity and grants this role before staff access is enabled. Institution Admin access is granted separately through an invitation.</p>}
        <label className="field">
          <span>Title <small>(optional)</small></span>
          <PillSelect
            className="input"
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
          >
            <option value="">No title</option>
            {PROFILE_TITLES[f.role].map((title) => <option key={title} value={title}>{title}</option>)}
          </PillSelect>
        </label>
        <Field label="Full name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required />
        {['lecturer', 'non_academic_staff'].includes(f.role) && (
          <>
            <OnboardingIdentityCapture photo={identityPhoto} onChange={setIdentityPhoto} />
            <label className="checks onboarding-registration-confirmation">
              <input type="checkbox" checked={identityPhotoConsent} onChange={(event) => setIdentityPhotoConsent(event.target.checked)} required />
              <span>I consent to this temporary private identity photo being reviewed by authorized administrators and deleted under the retention period shown above.</span>
            </label>
          </>
        )}
        {f.role === 'student' && (
          <label className="field onboarding-student-identifier-field">
            <span>Matric number or application number</span>
            <input className="input" placeholder="Enter your matric or application number" value={f.matric_number} onChange={(e) => setF({ ...f, matric_number: e.target.value })} maxLength={64} autoComplete="off" required />
            <small className="note student-identifier-help">If you don't have a matric number, enter your application number. This identifier will appear on your payment receipts.</small>
          </label>
        )}
        <label className="field"><span>Institution</span>
          <PillSelect className="input" value={f.school_id} onChange={(e) => setF({ ...f, school_id: e.target.value, academic_unit_id: '', department_id: '', programme_id: '', cohort_id: '' })} required>
            <option value="" disabled>{schools === null ? 'Loading institutions...' : schools.length ? 'Select your school' : 'No active institutions available'}</option>
            {(schools || []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.short_name})</option>)}
          </PillSelect>
          {schools?.length === 0 && <small className="note" role="status">No active institutions are available. Contact Swint' support for help.</small>}
        </label>
        {f.role === 'student' && <label className="field"><span>Faculty or school</span>
          <PillSelect className="input" value={f.academic_unit_id} onChange={(e) => setF({ ...f, academic_unit_id: e.target.value, department_id: '', programme_id: '', cohort_id: '' })} disabled={!f.school_id || units === null || units.length === 0} required>
            <option value="">{!f.school_id ? 'Choose an institution first' : units === null ? 'Loading faculties and schools...' : units.length ? 'Select your faculty or school' : 'No faculties or schools listed yet'}</option>
            {(units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'} · {unit.name}</option>)}
          </PillSelect>
        </label>}
        {f.role === 'student' && <label className="field"><span>Department</span>
          <PillSelect className="input" value={f.department_id} onChange={(e) => setF({ ...f, department_id: e.target.value, programme_id: '', cohort_id: '' })} disabled={!f.academic_unit_id || departments === null || departments.length === 0} required>
            <option value="">{!f.academic_unit_id ? 'Choose a faculty or school first' : departments === null ? 'Loading departments...' : departments.length ? 'Select your department' : 'No departments listed yet'}</option>
            {(departments || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </PillSelect>
        </label>}
        {f.role === 'student' && <>
          <label className="field"><span>Programme</span>
            <PillSelect className="input" value={f.programme_id} onChange={(e) => setF({ ...f, programme_id: e.target.value, cohort_id: '' })} disabled={!f.department_id || programmes === null || programmes.length === 0} required>
              <option value="">{!f.department_id ? 'Choose a department first' : programmes === null ? 'Loading programmes...' : programmes.length ? 'Select your programme' : 'No programmes listed yet'}</option>
              {(programmes || []).map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
            </PillSelect>
          </label>
          <label className="field"><span>Class / cohort</span>
            <PillSelect className="input" value={f.cohort_id} onChange={(e) => setF({ ...f, cohort_id: e.target.value })} disabled={!f.programme_id || cohorts === null || cohorts.length === 0} required>
              <option value="">{!f.programme_id ? 'Choose a programme first' : cohorts === null ? 'Loading classes and cohorts...' : cohorts.length ? 'Select your class or cohort' : 'No classes or cohorts listed yet'}</option>
              {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
            </PillSelect>
            <small className="note">Choose the class or cohort that should see and pay for its own course collections.</small>
          </label>
        </>}
        {f.role === 'student' && f.school_id && (!units?.length || !departments?.length || !programmes?.length || !cohorts?.length) && (
          <p className="note">If an entry is missing, ask a Super Admin to add it to the institution directory.</p>
        )}
        <label className="checks onboarding-registration-confirmation">
          <input
            type="checkbox"
            checked={registrationConfirmed}
            onChange={(event) => setRegistrationConfirmed(event.target.checked)}
            required
          />
          <span>{f.role === 'lecturer'
            ? 'I confirm my name and institution are correct. I understand my lecturer request must be approved before I can collect payments.'
            : f.role === 'non_academic_staff'
            ? 'I confirm my name and institution are correct. I understand institution changes after onboarding require a complaint to Support for Super Admin review.'
            : 'I confirm that my institution and academic details are correct. I understand institution changes after onboarding require a complaint to Support for Super Admin review.'}</span>
        </label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy || !schools?.length || !f.school_id || !registrationConfirmed || (f.role === 'student' && !f.matric_number.trim()) || (['lecturer', 'non_academic_staff'].includes(f.role) && (!identityPhoto || !identityPhotoConsent))}>{busy ? 'Saving...' : 'Continue'}</button>
      </form>
    </Shell>
  );
}
