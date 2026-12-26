import { Link } from 'react-router-dom';
import { BadgeCheck } from 'lucide-react';
import NotificationSettings from './NotificationSettings';
import DisplayNameEditor from './DisplayNameEditor.jsx';
import PasskeyManagement from './PasskeyManagement.jsx';
import { AmbientAudioPreference } from './AmbientAudioControls.jsx';
import SoundEffectsPreference from './SoundEffectsPreference.jsx';

const providerLabels = {
  password: 'Email and password',
  'google.com': 'Google',
  phone: 'Phone',
};

function formatAccountDate(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export default function PortalAccountDetails({ profile, user, roleLabel, showSecuritySummary = false }) {
  const providers = [...new Set((user?.providerData || []).map(({ providerId }) => providerLabels[providerId] || providerId))];
  const hasPasswordProvider = (user?.providerData || []).some(({ providerId }) => providerId === 'password');
  const emailStatus = user?.email ? user.emailVerified ? 'Verified' : 'Not verified' : 'Not available';
  const accountCard = (
    <section className="portal-account-details" aria-labelledby="portal-account-title">
      <div>
        <p className="institution-admin-eyebrow">ACCOUNT</p>
        <div className="portal-account-title-row">
          <h2 id="portal-account-title">My Account</h2>
          {['Super Admin', 'Institution administrator'].includes(roleLabel) && (
            <span className="portal-account-verified"><BadgeCheck size={16} aria-hidden="true" />Verified</span>
          )}
        </div>
        <p className="portal-account-description">Your signed-in profile and portal access.</p>
      </div>
      <DisplayNameEditor />
      <dl>
        <div><dt>Receipt name</dt><dd>{profile?.full_name || 'Not set'}</dd></div>
        <div><dt>Email</dt><dd>{user?.email || 'Not available'}</dd></div>
        <div><dt>Role</dt><dd>{roleLabel}</dd></div>
      </dl>
    </section>
  );

  if (!showSecuritySummary) {
    const dashboardClass = roleLabel === 'Non-academic staff'
      ? 'portal-account-dashboard portal-account-dashboard-staff'
      : 'portal-account-dashboard';
    return <div className={dashboardClass}>{accountCard}<AmbientAudioPreference /><SoundEffectsPreference /><PasskeyManagement /></div>;
  }

  return (
    <div className="portal-account-dashboard portal-account-dashboard-admin">
      {accountCard}
      <AmbientAudioPreference />
      <SoundEffectsPreference />
      <PasskeyManagement />
      <NotificationSettings />
      <section className="portal-account-panel portal-account-security" aria-labelledby="portal-account-security-title">
        <div className="portal-account-panel-heading">
          <div><p className="institution-admin-eyebrow">SECURITY</p><h2 id="portal-account-security-title">Security &amp; access</h2></div>
        </div>
        <dl className="portal-account-security-list">
          <div>
            <dt>Email verification</dt>
            <dd><span className={`portal-account-status${user?.emailVerified ? ' is-verified' : ''}`}>{emailStatus}</span></dd>
          </div>
          <div><dt>Sign-in method</dt><dd>{providers.length ? providers.join(', ') : 'Not available'}</dd></div>
          <div><dt>Credential recovery</dt><dd>{hasPasswordProvider ? 'Password reset available' : 'Managed by sign-in provider'}</dd></div>
        </dl>
        {hasPasswordProvider
          ? <Link className="portal-account-action" to="/forgot-password">Reset password</Link>
          : <p className="portal-account-provider-note">Password changes are managed by your sign-in provider.</p>}
      </section>
      <section className="portal-account-panel portal-account-activity" aria-labelledby="portal-account-activity-title">
        <div className="portal-account-panel-heading">
          <div><p className="institution-admin-eyebrow">ACCOUNT HISTORY</p><h2 id="portal-account-activity-title">Recent account activity</h2></div>
        </div>
        <ul className="portal-account-activity-list">
          <li><span>Last sign-in</span><time>{formatAccountDate(user?.metadata?.lastSignInTime)}</time></li>
          <li><span>Account created</span><time>{formatAccountDate(user?.metadata?.creationTime)}</time></li>
        </ul>
        <p className="portal-account-activity-note">This timeline shows Firebase account events. Super Admin actions are not currently logged here.</p>
      </section>
    </div>
  );
}
