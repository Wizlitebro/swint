import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { ArrowRight, Check, Clock3, LogOut, ShieldCheck, UserRound, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { auth } from '../firebase';
import { hasMultipleRoles, useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import PortalAccountDetails from '../components/PortalAccountDetails.jsx';

export default function NonAcademicAccount() {
  const { profile, user, refresh } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const reviewStatus = profile?.lecturer_approval_status || 'pending';
  const approved = Boolean(profile?.approved);
  const declined = !approved && ['rejected', 'revoked'].includes(reviewStatus);

  const refreshStatus = async () => {
    setRefreshing(true);
    setStatusMessage('');
    setError('');
    try {
      const session = await refresh();
      if (!session?.profile) {
        setError('Could not refresh your application status. Please try again.');
        return;
      }
      setStatusMessage('Your application status is up to date.');
    } catch (refreshError) {
      setError(`Could not refresh your application status: ${refreshError.message}`);
    } finally {
      setRefreshing(false);
    }
  };

  const signOutUser = async () => {
    setError('');
    try {
      await signOut(auth);
    } catch (signOutError) {
      setError(`Could not sign out: ${signOutError.message}`);
    }
  };

  const statusHeading = approved
    ? 'Your staff role is active'
    : reviewStatus === 'rejected'
      ? 'Your application was not approved'
      : reviewStatus === 'revoked'
        ? 'Your staff access is paused'
        : 'Your application is being reviewed';
  const statusCopy = approved
    ? "The Super Admin approved your non-academic staff role. This is your dedicated Swint' staff access page."
    : reviewStatus === 'rejected'
      ? "Your non-academic staff application was declined. Contact Swint' support if you believe this is a mistake."
      : reviewStatus === 'revoked'
        ? "Your non-academic staff role was revoked. Contact Swint' support for assistance."
        : 'Your identity and institution details are waiting for Super Admin review. Staff access will be enabled after approval.';
  const StatusIcon = approved ? ShieldCheck : declined ? X : Clock3;

  return (
    <main className="staff-access-page">
      <header className="staff-access-header">
        <Logo />
        <div className="staff-access-user">
          <span><UserRound size={16} aria-hidden="true" />{profile?.display_name || profile?.full_name || user?.email}</span>
          <button type="button" className="staff-access-signout" onClick={signOutUser}>
            <LogOut size={16} aria-hidden="true" />Sign out
          </button>
        </div>
      </header>

      <div className="staff-access-main">
        <div className="staff-access-layout">
          <section className={`staff-access-card${approved ? ' is-approved' : declined ? ' is-declined' : ''}`} aria-labelledby="staff-access-title">
            <div className="staff-access-icon"><StatusIcon size={28} aria-hidden="true" /></div>
            <p className="staff-access-eyebrow">NON-ACADEMIC STAFF ACCESS</p>
            <h1 id="staff-access-title">{statusHeading}</h1>
            <p className="staff-access-copy">{statusCopy}</p>
            <div className={`staff-access-status${approved ? ' is-approved' : declined ? ' is-declined' : ''}`} role="status">
              {!approved && <span className="staff-access-status-dot" />}
              {approved ? 'Role granted' : declined ? (reviewStatus === 'rejected' ? 'Application declined' : 'Access revoked') : 'Awaiting Super Admin'}
            </div>

            <ol className="staff-access-steps" aria-label="Application progress">
              <li className="is-complete">
                <span className="staff-access-step-icon"><Check size={16} aria-hidden="true" /></span>
                <span><b>Application received</b><small>Your staff application has been submitted.</small></span>
              </li>
              <li className={approved ? 'is-complete' : declined ? 'is-declined' : 'is-current'} aria-current={!approved && !declined ? 'step' : undefined}>
                <span className="staff-access-step-icon">{approved ? <Check size={16} aria-hidden="true" /> : declined ? <X size={16} aria-hidden="true" /> : <Clock3 size={16} aria-hidden="true" />}</span>
                <span><b>Identity and institution review</b><small>{approved ? 'Review completed by the Super Admin.' : declined ? 'The application did not pass review.' : 'The Super Admin is checking your application.'}</small></span>
              </li>
              <li className={approved ? 'is-complete' : 'is-locked'} aria-current={approved ? 'step' : undefined}>
                <span className="staff-access-step-icon">{approved ? <Check size={16} aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}</span>
                <span><b>Staff role access</b><small>{approved ? "Your non-academic staff role is active." : 'Enabled once the Super Admin approves your application.'}</small></span>
              </li>
            </ol>

            {error && <p className="staff-access-error" role="alert">{error}</p>}
            {statusMessage && <p className="staff-access-success" role="status">{statusMessage}</p>}
            <div className="staff-access-actions">
              {!approved && (
                <button type="button" className="btn btn-primary" onClick={refreshStatus} disabled={refreshing}>
                  {refreshing ? 'Checking...' : 'Check application status'} <ArrowRight size={16} aria-hidden="true" />
                </button>
              )}
              <Link className="staff-access-help" to="/help">Help Centre</Link>
              {hasMultipleRoles(profile) && <Link className="staff-access-help" to="/role-select">Switch role</Link>}
            </div>
          </section>

          <aside className="staff-access-account" aria-label="Non-academic staff account settings">
            <PortalAccountDetails profile={profile} user={user} roleLabel="Non-academic staff" />
          </aside>
        </div>
      </div>

      <footer className="staff-access-footer">
        <span>Institution Admin access is granted separately by invitation.</span>
        <Link to="/">Return to Swint'</Link>
      </footer>
    </main>
  );
}
