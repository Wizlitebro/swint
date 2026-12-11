import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { homeFor, useAuth } from '../auth.jsx';
import Logo from './Logo.jsx';
import { Link } from 'react-router-dom';
import { useSiteSettings } from '../siteSettings.jsx';
import { ExternalLink, LayoutDashboard, LogOut } from 'lucide-react';

export default function DashShell({ title, sub, children, headerNavigation }) {
  const { profile } = useAuth();
  const { settings } = useSiteSettings();
  const receiptBackground = settings.dashboardReceiptBackground !== false;
  return (
    <div className={receiptBackground ? 'dashboard-page dashboard-page--receipt' : 'dashboard-page'}>
      <header className={`wrap nav${headerNavigation ? ' nav-with-header-nav' : ''}`}>
        <Logo />
        <nav className="account-nav" aria-label="Account navigation">
          <Link to={homeFor(profile.role)} className="account-nav-link"><LayoutDashboard size={17} aria-hidden="true" />Dashboard</Link>
          <Link to="/" className="account-nav-link"><ExternalLink size={17} aria-hidden="true" />Public site</Link>
          <button type="button" className="account-nav-link" onClick={() => signOut(auth)}><LogOut size={17} aria-hidden="true" />Log out</button>
        </nav>
        {headerNavigation && <div className="dashboard-header-nav">{headerNavigation}</div>}
      </header>
      <main className="wrap dash">
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
        <div className="dashboard-content">{children}</div>
      </main>
    </div>
  );
}
export const naira = (kobo) => '₦' + (Number(kobo) / 100).toLocaleString('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
