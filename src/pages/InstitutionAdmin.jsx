import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { Link } from 'react-router-dom';
import { BookOpen, Building2, ClipboardList, LayoutDashboard, Menu, MessageSquare, Percent, Repeat2, UserCheck, X } from 'lucide-react';
import AcademicDoodleBackground from '../components/AcademicDoodleBackground.jsx';
import { hasMultipleRoles, profileDisplayName, useAuth } from '../auth.jsx';
import { auth } from '../firebase';
import { naira } from '../components/DashShell.jsx';
import Logo from '../components/Logo.jsx';
import { AcademicDirectory, LecturerApprovals } from './Admin.jsx';
import { sb } from '../supabase';
import AlertsBell from '../components/AlertsBell.jsx';
import SupportInbox from '../components/SupportInbox.jsx';
import LocationSharingMenuItem from '../components/LocationSharingMenuItem.jsx';
import SupportAgentButton from '../components/SupportAgentButton.jsx';
import NairaIcon from '../components/NairaIcon.jsx';
import PortalAccountFooter from '../components/PortalAccountFooter.jsx';
import { AmbientAudioDashboardStatus } from '../components/AmbientAudioControls.jsx';
import PortalAccountDetails from '../components/PortalAccountDetails.jsx';
import GeneralCourseRepInvites from '../components/GeneralCourseRepInvites';
import { PortalNavigationLoader, usePortalNavigation } from '../components/PortalNavigation.jsx';
import { InstitutionFeeRequest } from '../components/InstitutionFeePolicy.jsx';

const TABS = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Academic directory', icon: BookOpen },
  { label: 'Lecturer approvals', icon: UserCheck },
  { label: "Swint' fee", icon: Percent },
  { label: 'General Course Reps', icon: UserCheck },
  { label: 'Support Inbox', icon: MessageSquare },
];

function Metric({ label, value, note, icon: Icon }) {
  return (
    <article className="institution-admin-metric">
      <span><Icon size={17} aria-hidden="true" />{label}</span>
      <b>{value}</b>
      <small>{note}</small>
    </article>
  );
}

export default function InstitutionAdmin() {
  const { profile, user } = useAuth();
  const [tab, setTab] = useState(() => sessionStorage.getItem(`swint:${profile?.id || 'institution-admin'}:institution-tab`) || 'Overview');
  const navigation = usePortalNavigation(tab, setTab, `swint:${profile?.id || 'institution-admin'}:institution-tab`);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    sb.rpc('institution_admin_overview').then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) setError(`Could not load institution reports: ${loadError.message}`);
      else setOverview(data);
    }).catch((loadError) => {
      if (active) setError(`Could not load institution reports: ${loadError.message}`);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [profile?.school_id]);

  const title = overview?.school?.name || 'Institution dashboard';
  const InstitutionAnnouncementPublisher = () => {
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const publish = async (event) => {
      event.preventEvent?.();
      event.preventDefault();
      setBusy(true); setMessage(''); setError('');
      try {
        const { error: publishError } = await sb.rpc('create_platform_announcement', {
          p_title: 'Important Notice',
          p_body: body.trim(),
          p_scope: 'institution',
          p_target_role: null,
          p_target_school_id: profile.school_id,
          p_recipient_email: null,
        });
        if (publishError) throw publishError;
        setBody('');
        setMessage('Announcement published.');
      } catch (publishError) {
        setError(publishError.message || 'Could not publish announcement.');
      } finally {
        setBusy(false);
      }
    };
    return (
      <section className="panel">
        <h2>Publish announcement</h2>
        <p className="note">Publish an Important Notice to users in {title}.</p>
        <form className="stack" onSubmit={publish}>
          <label className="field"><span>Announcement message</span><textarea className="input area publish-announcement-textarea institution-announcement-textarea" rows="5" maxLength={10000} placeholder="Write the announcement message" value={body} onChange={(event) => setBody(event.target.value)} required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="ok" role="status">{message}</p>}
          <button className="btn btn-primary publish-announcement-button" type="submit" disabled={busy}>{busy ? 'Publishing...' : 'Publish announcement'}</button>
        </form>
      </section>
    );
  };

  return (
    <div className="institution-admin-workspace">
      <AcademicDoodleBackground />
      {sidebarOpen && <button type="button" className="institution-admin-sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`institution-admin-sidebar${sidebarOpen ? ' is-open' : ''}`} aria-label="Institution admin navigation">
        <div className="institution-admin-brand"><Logo /><span>INSTITUTION ADMIN</span></div>
        <p className="institution-admin-sidebar-label">WORKSPACE</p>
        <nav className="institution-admin-nav">
          {TABS.map(({ label, icon: Icon }) => (
            <button type="button" key={label} className={`institution-admin-nav-link${tab === label ? ' is-active' : ''}`} aria-current={tab === label ? 'page' : undefined} onClick={() => { navigation.navigate(label); setSidebarOpen(false); }}>
              <Icon size={17} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
          <LocationSharingMenuItem className="institution-admin-nav-link location-sharing-nav-link" />
        </nav>
        {hasMultipleRoles(profile) && (
          <Link to="/role-select" className="institution-admin-nav-link institution-admin-role-switch">
            <Repeat2 size={17} aria-hidden="true" />
            <span>Switch Role</span>
          </Link>
        )}
        <PortalAccountFooter
          myAccountActive={tab === 'My Account'}
          onMyAccount={() => { navigation.navigate('My Account'); setSidebarOpen(false); }}
          onLogout={() => signOut(auth)}
        />
      </aside>
      <div className="institution-admin-content">
        <header className="institution-admin-topbar">
          <button type="button" className="institution-admin-menu-toggle" aria-label={sidebarOpen ? 'Close menu' : 'Open menu'} aria-expanded={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}>
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div><strong>{title}</strong></div>
          <div className="institution-admin-topbar-actions">
            <AmbientAudioDashboardStatus />
            <AlertsBell />
            <span className="institution-admin-role"><Building2 size={14} aria-hidden="true" /> Institution administrator</span>
            <span className="institution-admin-user">{profileDisplayName(profile)}</span>
          </div>
        </header>
        <main className="institution-admin-main" aria-busy={loading}>
          <PortalNavigationLoader active={navigation.loading} label={`Loading ${tab.toLowerCase()}…`} />
          <div className="institution-admin-heading">
            <div><span className="institution-admin-eyebrow">{overview?.school?.short_name || 'INSTITUTION'}</span><h1>{tab}</h1></div>
            {tab === 'Overview' && <p>Institution activity and academic administration at a glance.</p>}
          </div>
          {tab === 'My Account' ? (
            <>
              <PortalAccountDetails profile={profile} user={user} roleLabel="Institution administrator" />
              {hasMultipleRoles(profile) && (
                <section className="panel">
                  <h2>Switch portal role</h2>
                  <p className="note">Choose any role assigned to this account.</p>
                  <Link className="btn btn-primary" to="/role-select">
                    Switch Role
                  </Link>
                </section>
              )}
              <InstitutionAnnouncementPublisher />
            </>
          ) : error ? <p className="error" role="alert">{error}</p> : loading && !overview ? (
            <p className="institution-admin-loading" role="status"><span className="portal-navigation-spinner" />Loading institution dashboard...</p>
          ) : tab === 'Overview' ? (
            overview ? <>
              <section className="institution-admin-metrics" aria-label="Institution metrics">
                <Metric label="Students" value={Number(overview.students || 0).toLocaleString('en-NG')} note="Active student profiles" icon={ClipboardList} />
                <Metric label="Lecturers" value={Number(overview.lecturers || 0).toLocaleString('en-NG')} note="Approved lecturer accounts" icon={UserCheck} />
                <Metric label="Payments awaiting confirmation" value={Number(overview.pending_payments || 0).toLocaleString('en-NG')} note="Pending or initiated transactions" icon={ClipboardList} />
                <Metric label="Collected" value={naira(Number(overview.volume_kobo || 0))} note={`${Number(overview.payments || 0).toLocaleString('en-NG')} successful payments`} icon={NairaIcon} />
                <Metric label="Courses" value={Number(overview.courses || 0).toLocaleString('en-NG')} note="Courses in this institution" icon={BookOpen} />
                <Metric label="Open support" value={Number(overview.open_support || 0).toLocaleString('en-NG')} note="Support requests from this institution" icon={ClipboardList} />
              </section>
              <section className="institution-admin-note">
                <h2>Institution-only access</h2>
                <p>Your reports and management tools are scoped to {title}. You can maintain its academic directory and review its lecturer accounts; platform-wide settings and other institutions remain restricted.</p>
              </section>
            </> : <p className="institution-admin-empty">No institution report is available.</p>
          ) : tab === 'Academic directory' ? (
            <AcademicDirectory fixedSchoolId={profile?.school_id || ''} />
          ) : tab === 'Lecturer approvals' ? (
            <LecturerApprovals fixedSchoolId={profile?.school_id || ''} />
          ) : tab === "Swint' fee" ? (
            <InstitutionFeeRequest schoolId={profile?.school_id || ''} />
          ) : tab === 'General Course Reps' ? (
            <GeneralCourseRepInvites fixedSchoolId={profile?.school_id || ''} />
          ) : (
            <SupportInbox adminMode onNavigate={navigation.navigate} />
          )}
        </main>
      </div>
      <SupportAgentButton onClick={() => navigation.navigate('Support Inbox')} />
    </div>
  );
}
