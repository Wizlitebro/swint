import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PillSelect from './PillSelect.jsx';
import { hasMultipleRoles, useAuth } from '../auth.jsx';
import { sb } from '../supabase';
import NotificationSettings from './NotificationSettings';
import DisplayNameEditor from './DisplayNameEditor.jsx';
import PasskeyManagement from './PasskeyManagement.jsx';
import { AmbientAudioPreference } from './AmbientAudioControls.jsx';
import SoundEffectsPreference from './SoundEffectsPreference.jsx';
import { sortAcademicProgression } from '../lib/academicOrdering.js';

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
  const [hasRep, setHasRep] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [matricNumber, setMatricNumber] = useState(profile.matric_number || '');
  const [matricBusy, setMatricBusy] = useState(false);
  const [matricError, setMatricError] = useState('');
  const [matricMessage, setMatricMessage] = useState('');
  const [transferRequests, setTransferRequests] = useState([]);

  useEffect(() => {
    sb.from('student_cohort_transfers')
      .select('id,status,from_cohort_id,to_cohort_id,carryover_course_ids,stay_in_carryover_courses,from_cohort:academic_cohorts!student_cohort_transfers_from_cohort_id_fkey(name),to_cohort:academic_cohorts!student_cohort_transfers_to_cohort_id_fkey(name,programme:academic_programmes(name))')
      .eq('student_id', profile.id).in('status', ['pending', 'accepted', 'declined'])
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data, error: loadError }) => {
        if (loadError) setError(`Could not load cohort move requests: ${loadError.message}`);
        else setTransferRequests(data || []);
      });
  }, [profile.id]);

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
    setMatricNumber(profile.matric_number || '');
  }, [profile.academic_unit_id, profile.cohort_id, profile.department_id, profile.matric_number, profile.programme_id]);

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
        } else setProgrammes(sortAcademicProgression(data || []));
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
        } else setCohorts(sortAcademicProgression(data || []));
      })
      .catch(() => {
        if (active) {
          setError('Could not load classes or cohorts for this programme.');
          setCohorts([]);
        }
      });
    return () => { active = false; };
  }, [programmeId]);

  const needsMoveApproval = (programmeId || null) !== (profile.programme_id || null)
    || (cohortId || null) !== (profile.cohort_id || null);
  const pendingTransfer = transferRequests.find((request) => request.status === 'pending');

  const save = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (needsMoveApproval) {
        if (academicUnitId !== (profile.academic_unit_id || '') || departmentId !== (profile.department_id || '')) {
          throw new Error('Programme and cohort move requests must stay within your current department. Contact Support if your department needs correction.');
        }
        if (!cohortId) throw new Error('Choose a target programme and cohort before requesting a move.');
        if (pendingTransfer) throw new Error('You already have a cohort move request waiting for approval.');
        const { error: requestError } = await sb.rpc('request_student_cohort_transfer', {
          p_to_cohort_id: cohortId,
        });
        if (requestError) throw requestError;
        const { data: requests, error: loadError } = await sb.from('student_cohort_transfers')
          .select('id,status,from_cohort_id,to_cohort_id,carryover_course_ids,stay_in_carryover_courses,from_cohort:academic_cohorts!student_cohort_transfers_from_cohort_id_fkey(name),to_cohort:academic_cohorts!student_cohort_transfers_to_cohort_id_fkey(name,programme:academic_programmes(name))')
          .eq('student_id', profile.id).in('status', ['pending', 'accepted', 'declined'])
          .order('created_at', { ascending: false }).limit(1);
        if (loadError) throw loadError;
        setTransferRequests(requests || []);
        setMessage('Your move request was sent to the General Course Rep for approval. Your programme and cohort will change after approval.');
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
    {transferRequests.map((request) => (
      <section className="panel cohort-transfer-prompt" key={request.id} aria-labelledby={`cohort-transfer-${request.id}`}>
        <h2 id={`cohort-transfer-${request.id}`}>{request.status === 'pending' ? 'Move request awaiting approval' : `Move request ${request.status}`}</h2>
        <p>Your request to move from <b>{request.from_cohort?.name}</b> to <b>{[request.to_cohort?.programme?.name, request.to_cohort?.name].filter(Boolean).join(' · ')}</b> was {request.status === 'pending' ? 'sent to your General Course Rep for approval' : request.status}.</p>
      </section>
    ))}
    {hasMultipleRoles(profile) && <Link className="btn btn-ghost" to="/role-select">Switch role</Link>}
    <DisplayNameEditor />
    <NotificationSettings />
    <AmbientAudioPreference />
    <SoundEffectsPreference />
    <PasskeyManagement />
    <section className="panel account-panel" aria-labelledby="account-title">
      <div className="account-heading">
        <div>
          <p className="eyebrow">STUDENT ACCOUNT</p>
          <h2 id="account-title">Programme and cohort</h2>
        </div>
      </div>
      <p className="note">Request a programme or cohort move here; your General Course Rep must approve before it takes effect. Your institution, faculty/school, and department are fixed. Contact Support for corrections. Your payment history and receipts stay with your account.</p>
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
            disabled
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
            disabled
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
            disabled={busy || hasRep || Boolean(pendingTransfer) || !departmentId || programmes === null || programmes.length === 0}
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
            disabled={busy || hasRep || Boolean(pendingTransfer) || !programmeId || cohorts === null || cohorts.length === 0}
            required
          >
            <option value="">{!programmeId ? 'Choose a programme first' : cohorts === null ? 'Loading classes and cohorts...' : cohorts.length ? 'Select your class or cohort' : 'No classes or cohorts listed'}</option>
            {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
          </PillSelect>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="ok" role="status">{message}</p>}
        <div>
          <button className="btn btn-primary" type="submit" disabled={busy || !needsMoveApproval || Boolean(pendingTransfer)}>
            {busy ? 'Submitting...' : 'Request programme / cohort move'}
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
