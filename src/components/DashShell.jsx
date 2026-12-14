import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { homeFor, useAuth } from '../auth.jsx';
import Logo from './Logo.jsx';
import { Link } from 'react-router-dom';
import { useSiteSettings } from '../siteSettings.jsx';
import { ExternalLink, LayoutDashboard, LogOut } from 'lucide-react';
import Notification from './Notification.jsx';
import AlertsBell from './AlertsBell.jsx';

export default function DashShell({ title, sub, children, headerNavigation, notification }) {
  const { profile } = useAuth();
  const { settings } = useSiteSettings();
  const isStudentOrLecturer = profile.role === 'student' || profile.role === 'lecturer';
  const receiptBackground = !isStudentOrLecturer && (settings.dashboardReceiptBackground !== false);
  return (
    <div className={receiptBackground ? 'dashboard-page dashboard-page--receipt' : 'dashboard-page dashboard-page--white'}>
      <header className={`wrap nav${headerNavigation ? ' nav-with-header-nav' : ''}`}>
        <Logo />
        <nav className="account-nav" aria-label="Account navigation">
          <AlertsBell />
          <Link to={homeFor(profile.role)} className="account-nav-link"><LayoutDashboard size={17} aria-hidden="true" />Dashboard</Link>
          <Link to="/" className="account-nav-link"><ExternalLink size={17} aria-hidden="true" />Public site</Link>
          <button type="button" className="account-nav-link" onClick={() => signOut(auth)}><LogOut size={17} aria-hidden="true" />Log out</button>
        </nav>
        {headerNavigation && <div className="dashboard-header-nav">{headerNavigation}</div>}
      </header>
      {notification && <Notification type={notification.type} message={notification.message} />}
      <main className={`wrap dash ${isStudentOrLecturer ? 'dash--user' : ''}`}>
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
        <div className="dashboard-content">{children}</div>
      </main>
    </div>
  );
}
export const naira = (kobo) => '₦' + (Number(kobo) / 100).toLocaleString('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
