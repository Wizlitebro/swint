import { Navigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { homeFor, useAuth } from '../auth.jsx';
import { auth } from '../firebase';
import PasskeyManagement from '../components/PasskeyManagement.jsx';

export default function AdminSecurity() {
  const { profile } = useAuth();
  if (!profile?.passkey_required) return <Navigate to={homeFor(profile?.role)} replace />;

  return (
    <main className="wrap" style={{ maxWidth: 620, padding: '4rem 1rem' }}>
      <section className="panel stack">
        <p className="eyebrow">ADMIN ACCOUNT SECURITY</p>
        <h1>Secure your administrator account</h1>
        <p className="sub">A passkey is required before you can continue to the admin workspace. Use your device PIN or passcode, biometric unlock, or a security key. Swint does not create or store a separate PIN.</p>
        <p className="note">If you use more than one device, add a passkey on each device or use a passkey synced by your platform account.</p>
        <PasskeyManagement required />
        <button type="button" className="btn btn-ghost" onClick={() => signOut(auth)}>Log out</button>
      </section>
    </main>
  );
}
