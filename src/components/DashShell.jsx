import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { useAuth } from '../auth.jsx';
import Logo from './Logo.jsx';
import { Link } from 'react-router-dom';

const LABEL = { student: 'Student', lecturer: 'Lecturer', super_admin: 'Super Admin' };
export default function DashShell({ title, sub, children }) {
  const { profile } = useAuth();
  return (
    <>
      <header className="wrap nav">
        <Logo />
        <div className="nav-links">
          <Link to="/" className="btn btn-ghost btn-sm">Back to home</Link>
          <span className="chip">{profile.full_name} <em>{LABEL[profile.role]}</em></span>
          <button className="btn btn-ghost btn-sm" onClick={() => signOut(auth)}>Log out</button>
        </div>
      </header>
      <main className="wrap dash">
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
        {children}
      </main>
    </>
  );
}
export const naira = (kobo) => '₦' + (Number(kobo) / 100).toLocaleString('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
