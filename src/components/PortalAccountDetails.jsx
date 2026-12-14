export default function PortalAccountDetails({ profile, user, roleLabel }) {
  return (
    <section className="portal-account-details">
      <div>
        <p className="institution-admin-eyebrow">ACCOUNT</p>
        <h2>My Account</h2>
        <p className="portal-account-description">Your signed-in profile and portal access.</p>
      </div>
      <dl>
        <div><dt>Name</dt><dd>{profile?.full_name || user?.displayName || 'Not set'}</dd></div>
        <div><dt>Email</dt><dd>{user?.email || 'Not available'}</dd></div>
        <div><dt>Role</dt><dd>{roleLabel}</dd></div>
      </dl>
    </section>
  );
}
