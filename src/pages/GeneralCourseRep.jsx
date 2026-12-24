import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sb } from '../supabase';
import { hasMultipleRoles, profileDisplayName, useAuth } from '../auth';
import HamburgerMenu from '../components/HamburgerMenu.jsx';
import Logo from '../components/Logo.jsx';
import DisplayNameEditor from '../components/DisplayNameEditor.jsx';
import PasskeyManagement from '../components/PasskeyManagement.jsx';
import { AmbientAudioDashboardStatus, AmbientAudioPreference } from '../components/AmbientAudioControls.jsx';
import SoundEffectsPreference from '../components/SoundEffectsPreference.jsx';

export default function GeneralCourseRep() {
  const { profile } = useAuth();
  const displayName = profileDisplayName(profile) || 'General Course Rep';
  const firstName = displayName.trim().split(/\s+/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  const [assignments, setAssignments] = useState([]);
  const [assignmentId, setAssignmentId] = useState('');
  const [students, setStudents] = useState([]);
  const [transferRequests, setTransferRequests] = useState([]);
  const [reviewingRequestId, setReviewingRequestId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    if (accountOpen) {
      document.getElementById('general-course-rep-account')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [accountOpen]);

  useEffect(() => {
    sb.from('general_course_rep_assignments').select('*,department:departments(name),programme:academic_programmes(name),cohort:academic_cohorts(id,name,programme_id)').eq('rep_id', profile.id).eq('active', true)
      .then(({ data, error: loadError }) => {
        if (loadError) setError(loadError.message);
        else {
          setAssignments(data || []);
          if (data?.length) setAssignmentId(data[0].id);
        }
      });
  }, [profile.id]);

  const selectedAssignment = assignments.find((assignment) => assignment.id === assignmentId);

  useEffect(() => {
    if (!selectedAssignment) return;
    Promise.all([
      sb.rpc('general_rep_students', { p_cohort_id: selectedAssignment.cohort_id }),
      sb.rpc('general_rep_transfer_requests', { p_cohort_id: selectedAssignment.cohort_id }),
    ]).then(([studentsResult, requestsResult]) => {
      if (studentsResult.error) setError(studentsResult.error.message);
      else setStudents(studentsResult.data || []);
      if (requestsResult.error) setError(requestsResult.error.message);
      else setTransferRequests(requestsResult.data || []);
    });
  }, [selectedAssignment]);

  const reviewTransfer = async (requestId, decision) => {
    setError('');
    setMessage('');
    setReviewingRequestId(requestId);
    try {
      const { error: reviewError } = await sb.rpc('review_student_cohort_transfer', {
        p_request_id: requestId,
        p_decision: decision,
      });
      if (reviewError) throw reviewError;

      const [studentsResult, requestsResult] = await Promise.all([
        sb.rpc('general_rep_students', { p_cohort_id: selectedAssignment.cohort_id }),
        sb.rpc('general_rep_transfer_requests', { p_cohort_id: selectedAssignment.cohort_id }),
      ]);
      if (studentsResult.error) throw studentsResult.error;
      if (requestsResult.error) throw requestsResult.error;
      setStudents(studentsResult.data || []);
      setTransferRequests(requestsResult.data || []);
      setMessage(decision === 'accepted' ? 'Move approved. The student is now in the new programme and cohort.' : 'Move request declined.');
    } catch (reviewError) {
      setError(reviewError.message || 'Could not review this move request.');
    } finally {
      setReviewingRequestId('');
    }
  };

  return (
    <div className="general-course-rep-page">
      <header className="wrap nav general-course-rep-nav">
        <Logo />
        <div className="general-course-rep-nav-profile" aria-label={`Signed in as ${displayName}`}>
          <span className="general-course-rep-avatar" aria-hidden="true">{initials}</span>
          <span><small>GENERAL COURSE REP</small><b>{displayName}</b></span>
        </div>
        <HamburgerMenu label="Open main menu" className="general-course-rep-menu">
          <nav className="menu-items" aria-label="Main navigation">
            <Link className="menu-item" to="/">Home</Link>
            <Link className="menu-item" to="/#how">How it works</Link>
            <Link className="menu-item" to="/#spaces">Who it is for</Link>
            <button
              className="menu-item"
              type="button"
              aria-expanded={accountOpen}
              aria-controls="general-course-rep-account-content"
              onClick={() => setAccountOpen((open) => !open)}
            >
              My Account
            </button>
            {hasMultipleRoles(profile) && <Link className="menu-item" to="/role-select">Switch role</Link>}
          </nav>
        </HamburgerMenu>
      </header>
      <main className="wrap general-course-rep">
        <header className="general-course-rep-heading">
          <div><p className="eyebrow">GENERAL COURSE REP</p><h1>{greeting}, {firstName}</h1><p className="general-course-rep-heading-subtitle">Department cohort progress</p></div>
          <AmbientAudioDashboardStatus />
          {hasMultipleRoles(profile) && <Link className="btn btn-ghost" to="/role-select">Switch role</Link>}
        </header>
        {!assignments.length ? <p className="empty">No department/cohort assignment is active.</p> : (
          <>
            <label className="field general-course-rep-cohort-selector"><span>Assigned cohort</span>
              <select className="input" value={assignmentId} onChange={(event) => setAssignmentId(event.target.value)}>
                {assignments.map((assignment) => <option key={assignment.id} value={assignment.id}>{assignment.department?.name} · {assignment.programme?.name} · {assignment.cohort?.name}</option>)}
              </select>
            </label>
            <section className="panel general-course-rep-students">
              <h2>Students in this programme and cohort</h2>
              <p className="note">Only students registered on Swint' in the selected programme and cohort appear here.</p>
              {!students.length ? <p className="empty">No students are enrolled in this cohort.</p> : (
                <ul className="rows">{students.map((student) => <li key={student.student_id}><div><b>{student.full_name}</b><span>{selectedAssignment.programme?.name} · {selectedAssignment.cohort?.name}</span>{student.matric_number && <span>Matric/Application No.: {student.matric_number}</span>}</div></li>)}</ul>
              )}
            </section>
            <section className="panel general-course-rep-transfer">
              <h2>Programme and cohort move requests</h2>
              <p className="note">Students request their own move. Review the destination and approve or decline requests for your assigned cohort.</p>
              {!transferRequests.length ? <p className="empty">No move requests are waiting for review.</p> : (
                <ul className="rows">{transferRequests.map((request) => (
                  <li key={request.request_id}>
                    <div><b>{request.student_name}</b>{request.matric_number && <span>Matric/Application No.: {request.matric_number}</span>}<span>{request.from_cohort_name} → {request.to_programme_name} · {request.to_cohort_name}</span></div>
                    <div className="cta">
                      <button type="button" className="btn btn-primary" disabled={reviewingRequestId !== ''} onClick={() => reviewTransfer(request.request_id, 'accepted')}>{reviewingRequestId === request.request_id ? 'Reviewing...' : 'Approve move'}</button>
                      <button type="button" className="btn btn-ghost" disabled={reviewingRequestId !== ''} onClick={() => reviewTransfer(request.request_id, 'declined')}>Decline</button>
                    </div>
                  </li>
                ))}</ul>
              )}
              {error && <p className="error" role="alert">{error}</p>}
              {message && <p className="ok" role="status">{message}</p>}
            </section>
          </>
        )}
        <section id="general-course-rep-account" className="panel general-course-rep-account" aria-labelledby="general-course-rep-account-title">
          <button
            id="general-course-rep-account-title"
            className="general-course-rep-account-toggle"
            type="button"
            aria-expanded={accountOpen}
            aria-controls="general-course-rep-account-content"
            onClick={() => setAccountOpen((open) => !open)}
          >
            <span><span className="eyebrow">ACCOUNT</span><strong>My Account</strong></span>
            <span>{accountOpen ? 'Hide account' : 'Show account'}</span>
          </button>
          <div id="general-course-rep-account-content" className="general-course-rep-account-content" hidden={!accountOpen}>
            <DisplayNameEditor />
            <AmbientAudioPreference />
            <SoundEffectsPreference />
            <PasskeyManagement />
          </div>
        </section>
      </main>
    </div>
  );
}
