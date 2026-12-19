import { useState } from 'react';
import { useSearchParams, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { invokeFunction } from '../supabase';
import { Shell } from './Auth';

export default function AcceptGeneralCourseRep() {
  const [params] = useSearchParams();
  const location = useLocation();
  const token = params.get('token') || '';
  const { user, profile, refresh } = useAuth();
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const from = { pathname: location.pathname, search: location.search };

  const accept = async (event) => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await invokeFunction('accept-general-course-rep-invite', { token, full_name: profile?.full_name || fullName.trim() });
      await refresh();
      window.location.assign('/general-course-rep');
    } catch (acceptError) {
      setError(acceptError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="General Course Rep invitation" sub="Accept the department and cohort assignment." caption="One cohort. A clear student progression list." scene="course-rep-invite">
      <div className="stack">
        {!token && <p className="error" role="alert">The invitation link is missing its token.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {!user ? <>
          <p>Sign in or sign up with the invited email address, then return to this link.</p>
          <Link className="btn btn-primary btn-block" to="/login" state={{ from }}>Sign in</Link>
          <Link className="btn btn-ghost btn-block" to="/signup" state={{ from }}>Create account</Link>
        </> : !user.emailVerified ? <Link className="btn btn-primary btn-block" to="/verify-email" state={{ from }}>Verify email</Link> : (
          <form className="stack" onSubmit={accept}>
            {profile?.id
              ? <p className="note">Your existing receipt name ({profile.full_name}) will stay unchanged. You can edit your Swint' display name from My Account.</p>
              : <label className="field"><span>Full name</span><input className="auth-input" autoComplete="name" maxLength={200} placeholder="Enter your full name" value={fullName} onChange={(event) => setFullName(event.target.value)} required /></label>}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy || (!profile?.id && !fullName.trim())}>{busy ? 'Accepting...' : 'Accept invitation'}</button>
          </form>
        )}
      </div>
    </Shell>
  );
}
