import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { invokeFunction } from '../supabase';
import { Shell } from './Auth.jsx';

export default function AcceptCourseRep() {
  const [searchParams] = useSearchParams();
  const { profile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [course, setCourse] = useState(null);
  const token = searchParams.get('token') || '';
  const expired = /expired|already been used/i.test(error);

  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await invokeFunction('accept-course-rep', { token });
      setCourse(result.course);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell
      title={course ? 'Invitation accepted' : expired ? 'Invitation expired' : 'Course rep invitation'}
      sub={course ? `You are now the course rep for ${course.code} · ${course.title}.` : expired ? 'This single-use invitation has already been accepted or is no longer valid.' : 'Review and accept this invitation using the student account it was sent to.'}
      caption="One course, one rep, every payment accounted for."
      scene="course-rep-invite"
    >
      <div className="stack">
        {profile?.role !== 'student' && <p className="error" role="alert">Only the invited student account can accept a course-rep invitation.</p>}
        {!token && <p className="error" role="alert">This invitation link is missing its token. Ask your lecturer to send a new invitation.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {course ? (
          <Link className="btn btn-primary btn-block" to="/student">Go to student dashboard</Link>
        ) : (
          <button className="btn btn-primary btn-block" onClick={accept} disabled={busy || expired || !token || profile?.role !== 'student'}>
            {busy ? 'Accepting...' : 'Accept invitation'}
          </button>
        )}
      </div>
    </Shell>
  );
}
