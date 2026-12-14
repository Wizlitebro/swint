import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { sb } from '../supabase';
import { Shell, Field } from './Auth.jsx';
import { Camera, CameraOff, RotateCcw } from 'lucide-react';

const PROFILE_TITLES = [
  'Mr.', 'Mrs.', 'Miss', 'Ms.', 'Mx.', 'Dr.', 'Prof.', 'Rev.', 'Pastor',
  'Imam', 'Alhaji', 'Alhaja', 'Chief', 'Engr.', 'Barr.', 'Hon.', 'Senator',
  'Sir', 'Dame', 'Sheikh', 'Sultan', 'Elder', 'Apostle', 'Bishop', 'Deacon',
  'Capt.', 'Maj.', 'Lt.', 'Col.', 'Brigadier', 'General', 'Ambassador',
  'H.E.', 'H.R.H.',
];

export default function Onboarding() {
  const nav = useNavigate();
  const { user, onboard, refresh } = useAuth();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [schools, setSchools] = useState(null);
  const [units, setUnits] = useState(null);
  const [departments, setDepartments] = useState(null);
  const [programmes, setProgrammes] = useState(null);
  const [cohorts, setCohorts] = useState(null);
  const [f, setF] = useState({ role: 'student', title: '', custom_title: '', school_id: '', academic_unit_id: '', department_id: '', programme_id: '', cohort_id: '', full_name: user?.displayName || '', matric_number: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOpen(false);
    setCameraReady(false);
  };

  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);
  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch((error) => setCameraError(`Could not start the camera preview: ${error.message}`));
    }
  }, [cameraOpen]);

  const startCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera capture is not supported by this browser. You can continue without a photo.');
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user' } });
      setCameraOpen(true);
    } catch (error) {
      setCameraError(`Could not access your camera: ${error.message}`);
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError('Wait for the camera preview before taking a photo.');
      return;
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 960 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Could not prepare your photo. Try again.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError('Could not capture your photo. Try again.');
        return;
      }
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhoto(blob);
      setPhotoUrl(URL.createObjectURL(blob));
      setCameraError('');
      stopCamera();
    }, 'image/jpeg', 0.84);
  };
  useEffect(() => {
    sb.from('schools').select('id,name,short_name').eq('active', true).order('name')
      .then(({ data, error }) => {
        if (error) setErr('Could not load institutions. Refresh the page and try again.');
        else setSchools(data);
      })
      .catch(() => setErr('Could not load institutions. Refresh the page and try again.'));
  }, []);
  useEffect(() => {
    if (!f.school_id) { setUnits([]); return; }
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
  }, [f.school_id]);
  useEffect(() => {
    if (!f.academic_unit_id) { setDepartments([]); return; }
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
  }, [f.academic_unit_id]);
  useEffect(() => {
    if (!f.department_id) { setProgrammes([]); return; }
    let active = true;
    setProgrammes(null);
    setCohorts(null);
    sb.from('academic_programmes').select('id,name').eq('department_id', f.department_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr('Could not load programmes for this department.');
          setProgrammes([]);
        } else setProgrammes(data || []);
      })
      .catch(() => {
        if (active) {
          setErr('Could not load programmes for this department.');
          setProgrammes([]);
        }
      });
    return () => { active = false; };
  }, [f.department_id]);
  useEffect(() => {
    if (!f.programme_id) { setCohorts([]); return; }
    let active = true;
    setCohorts(null);
    sb.from('academic_cohorts').select('id,name').eq('programme_id', f.programme_id).eq('active', true).order('name')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setErr('Could not load classes or cohorts for this programme.');
          setCohorts([]);
        } else setCohorts(data || []);
      })
      .catch(() => {
        if (active) {
          setErr('Could not load classes or cohorts for this programme.');
          setCohorts([]);
        }
      });
    return () => { active = false; };
  }, [f.programme_id]);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await onboard(f);
      if (photo && f.role === 'lecturer') {
        const path = `${user.uid}/lecturer-${Date.now()}.jpg`;
        const { error: uploadError } = await sb.storage.from('profile-photos').upload(path, photo, {
          cacheControl: '3600',
          contentType: 'image/jpeg',
          upsert: false,
        });
        if (uploadError) throw new Error(`Your account was set up, but your photo could not be uploaded: ${uploadError.message}`);
        const { error: saveError } = await sb.rpc('set_my_profile_photo', { p_object_path: path });
        if (saveError) throw new Error(`Your account was set up, but your photo could not be saved: ${saveError.message}`);
        await refresh();
      }
      nav('/dashboard', { replace: true });
    } catch (x) {
      const detail = x instanceof Error ? x.message : String(x);
      setErr(/choose (your )?(academic )?level/i.test(detail)
        ? 'The registration service is still using the old level-based setup. Ask the administrator to apply migration 013 and redeploy the session function, then sign in again to finish setting up this account.'
        : detail);
    } finally { setBusy(false); }
  };
  return (
    <Shell title="Set up your space" sub="Choose how you will use Swint'. You cannot change this later without an administrator." caption="Choose your campus. Find your place." scene="pair">
      <form onSubmit={submit} className="stack">
        <div className="choice" role="radiogroup" aria-label="I am a">
          {['student', 'lecturer'].map((r) => (
            <button type="button" key={r} role="radio" aria-checked={f.role === r} className={'btn ' + (f.role === r ? 'btn-primary' : 'btn-ghost')} onClick={() => { stopCamera(); setPhoto(null); if (photoUrl) URL.revokeObjectURL(photoUrl); setPhotoUrl(''); setF({ ...f, role: r }); }}>
              {r === 'student' ? 'Student' : 'Lecturer'}
            </button>
          ))}
        </div>
        {f.role === 'lecturer' && <p className="note">Lecturer accounts are checked by a Swint' administrator before you can collect payments.</p>}
        <label className="field">
          <span>Title <small>(optional)</small></span>
          <select
            className="input"
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value, custom_title: '' })}
          >
            <option value="">No title</option>
            {PROFILE_TITLES.map((title) => <option key={title} value={title}>{title}</option>)}
            <option value="__other">Other title…</option>
          </select>
        </label>
        {f.title === '__other' && (
          <Field
            label="Enter your title"
            value={f.custom_title}
            onChange={(e) => setF({ ...f, custom_title: e.target.value })}
            maxLength={40}
            autoComplete="honorific-prefix"
            required
          />
        )}
        <Field label="Full name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required />
        {f.role === 'lecturer' && (
          <div className="onboarding-photo">
            <span className="field-label">Profile photo <small>(optional)</small></span>
            {photoUrl && <img src={photoUrl} alt="Lecturer profile preview" />}
            {cameraOpen && <video ref={videoRef} autoPlay muted playsInline onCanPlay={() => setCameraReady(true)} aria-label="Camera preview" />}
            {cameraError && <p className="error" role="alert">{cameraError}</p>}
            <div className="cta">
              {!cameraOpen && !photo && <button type="button" className="btn btn-ghost btn-sm" onClick={startCamera}><Camera size={16} aria-hidden="true" />Take photo</button>}
              {cameraOpen && <>
                <button type="button" className="btn btn-primary btn-sm" onClick={capturePhoto} disabled={!cameraReady}><Camera size={16} aria-hidden="true" />Capture photo</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={stopCamera}><CameraOff size={16} aria-hidden="true" />Cancel</button>
              </>}
              {photo && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setPhoto(null); if (photoUrl) URL.revokeObjectURL(photoUrl); setPhotoUrl(''); startCamera(); }}><RotateCcw size={16} aria-hidden="true" />Retake</button>}
            </div>
          </div>
        )}
        {f.role === 'student' && (
          <label className="field">
            <span>Matric number (optional)</span>
            <input className="input" value={f.matric_number} onChange={(e) => setF({ ...f, matric_number: e.target.value })} maxLength={64} autoComplete="off" />
            <small className="note">This helps lecturers identify your payment in an item roster.</small>
          </label>
        )}
        <label className="field"><span>Institution</span>
          <select className="input" value={f.school_id} onChange={(e) => setF({ ...f, school_id: e.target.value, academic_unit_id: '', department_id: '', programme_id: '', cohort_id: '' })} required>
            <option value="" disabled>Select your school</option>
            {(schools || []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.short_name})</option>)}
          </select>
        </label>
        <label className="field"><span>Faculty or school</span>
          <select className="input" value={f.academic_unit_id} onChange={(e) => setF({ ...f, academic_unit_id: e.target.value, department_id: '', programme_id: '', cohort_id: '' })} disabled={!f.school_id || units === null || units.length === 0} required>
            <option value="">{!f.school_id ? 'Choose an institution first' : units === null ? 'Loading faculties and schools...' : units.length ? 'Select your faculty or school' : 'No faculties or schools listed yet'}</option>
            {(units || []).map((unit) => <option key={unit.id} value={unit.id}>{unit.unit_type === 'faculty' ? 'Faculty' : 'School'} · {unit.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Department</span>
          <select className="input" value={f.department_id} onChange={(e) => setF({ ...f, department_id: e.target.value, programme_id: '', cohort_id: '' })} disabled={!f.academic_unit_id || departments === null || departments.length === 0} required>
            <option value="">{!f.academic_unit_id ? 'Choose a faculty or school first' : departments === null ? 'Loading departments...' : departments.length ? 'Select your department' : 'No departments listed yet'}</option>
            {(departments || []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        {f.role === 'student' && <>
          <label className="field"><span>Programme</span>
            <select className="input" value={f.programme_id} onChange={(e) => setF({ ...f, programme_id: e.target.value, cohort_id: '' })} disabled={!f.department_id || programmes === null || programmes.length === 0} required>
              <option value="">{!f.department_id ? 'Choose a department first' : programmes === null ? 'Loading programmes...' : programmes.length ? 'Select your programme' : 'No programmes listed yet'}</option>
              {(programmes || []).map((programme) => <option key={programme.id} value={programme.id}>{programme.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Class / cohort</span>
            <select className="input" value={f.cohort_id} onChange={(e) => setF({ ...f, cohort_id: e.target.value })} disabled={!f.programme_id || cohorts === null || cohorts.length === 0} required>
              <option value="">{!f.programme_id ? 'Choose a programme first' : cohorts === null ? 'Loading classes and cohorts...' : cohorts.length ? 'Select your class or cohort' : 'No classes or cohorts listed yet'}</option>
              {(cohorts || []).map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.name}</option>)}
            </select>
            <small className="note">Choose the class or cohort that should see and pay for its own course collections.</small>
          </label>
        </>}
        {f.school_id && (!units?.length || !departments?.length || (f.role === 'student' && (!programmes?.length || !cohorts?.length))) && (
          <p className="note">If an entry is missing, ask a Super Admin to add it to the institution directory.</p>
        )}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving...' : 'Continue'}</button>
      </form>
    </Shell>
  );
}
