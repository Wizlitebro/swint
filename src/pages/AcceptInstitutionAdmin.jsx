import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { invokeFunction } from '../supabase';
import { Shell } from './Auth.jsx';

export default function AcceptInstitutionAdmin() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, refresh } = useAuth();
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [school, setSchool] = useState(null);
  const token = searchParams.get('token') || '';
  const from = { pathname: location.pathname, search: location.search };

  const accept = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await invokeFunction('accept-institution-admin-invite', {
        token,
        full_name: fullName.trim(),
      });
      const session = await refresh();
      if (session?.profile?.role !== 'institution_admin') {
        throw new Error('The invitation was accepted but the administrator profile could not be loaded. Please sign out and back in.');
      }
      setSchool(result.school);
      navigate('/institution-admin', { replace: true });
    } catch (acceptError) {
      setError(acceptError.message);
    } finally {
      setBusy(false);
    }
  };

  const title = school ? 'Invitation accepted' : 'Institution administrator invitation';
  return (
    <Shell
      title={title}
      sub={school ? `You now administer ${school.name} on Swint'.` : "Accept a single-use invitation to manage one institution on Swint'."}
      caption="One institution, one clear view of its academic activity."
      scene="course-rep-invite"
    >
      <div className="stack">
        {!token && <p className="error" role="alert">This invitation link is missing its token. Ask the Super Admin to prepare a new invitation.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {school ? <Link className="btn btn-primary btn-block" to="/institution-admin">Open your dashboard</Link>
          : !user ? <>
            <p>Sign up or sign in with the email address that received this invitation. You must verify that email before accepting.</p>
            <Link className="btn btn-primary btn-block" to="/signup" state={{ from }}>Create an account</Link>
            <Link className="btn btn-ghost btn-block" to="/login" state={{ from }}>Sign in</Link>
          </> : !user.emailVerified ? <>
            <p className="error" role="alert">Verify {user.email} before accepting this invitation.</p>
            <Link className="btn btn-primary btn-block" to="/verify-email" state={{ from }}>Verify email</Link>
          </> : profile ? (
            <p className="error" role="alert">This email already has a Swint' profile. Institution-admin invitations require a dedicated account. Contact the Super Admin if you need access.</p>
          ) : !token ? null : (
            <form className="stack" onSubmit={accept}>
              <label className="field">
                <span>Full name</span>
                <input className="input" placeholder="Enter your full name" autoComplete="name" maxLength={200} value={fullName} onChange={(event) => setFullName(event.target.value)} required />
              </label>
              <p className="note">This account will have access only to the institution named in the invitation. Existing Swint' profiles cannot accept this dedicated-role invitation.</p>
              <button className="btn btn-primary btn-block" type="submit" disabled={busy || !fullName.trim()}>
                {busy ? 'Accepting invitation...' : 'Accept invitation'}
              </button>
            </form>
          )}
      </div>
    </Shell>
  );
}
