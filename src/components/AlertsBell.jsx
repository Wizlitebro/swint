import { useCallback, useEffect, useRef, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { Bell, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { sb } from '../supabase';

const ROLES = ['student', 'lecturer', 'institution_admin', 'super_admin'];

function storedAlertIds(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(saved) || saved.some((id) => typeof id !== 'string')) {
      throw new Error('Saved alert state has an invalid format.');
    }
    return saved;
  } catch (error) {
    console.error('Could not read saved alert state:', error);
    return [];
  }
}

function saveAlertIds(key, ids) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
    return null;
  } catch (error) {
    return error;
  }
}

export default function AlertsBell() {
  const { profile } = useAuth();
  const readStorageKey = `swint:alerts:read:${profile.id}`;
  const dismissedStorageKey = `swint:alerts:dismissed:${profile.id}`;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [announcements, setAnnouncements] = useState([]);
  const [responses, setResponses] = useState([]);
  const [readIds, setReadIds] = useState(() => storedAlertIds(readStorageKey));
  const [dismissedIds, setDismissedIds] = useState(() => storedAlertIds(dismissedStorageKey));
  const [schools, setSchools] = useState([]);
  const [form, setForm] = useState({
    title: '',
    body: '',
    scope: profile.role === 'institution_admin' ? 'institution' : 'all',
    target_role: 'student',
    target_school_id: profile.school_id || '',
    recipient_email: '',
  });
  const rootRef = useRef(null);
  const canPublish = ['super_admin', 'institution_admin'].includes(profile.role);
  const alertIds = [
    ...announcements.map((announcement) => `announcement:${announcement.id}`),
    ...responses.map((response) => `response:${response.id}`),
  ];

  const markAsRead = useCallback((ids) => {
    const next = [...new Set([...readIds, ...ids])];
    if (next.length === readIds.length) return;
    const storageError = saveAlertIds(readStorageKey, next);
    setReadIds(next);
    if (storageError) setError(`Could not save read alerts on this device: ${storageError.message}`);
  }, [readIds, readStorageKey]);

  const dismissAlert = useCallback((id) => {
    const next = [...new Set([...dismissedIds, id])];
    const storageError = saveAlertIds(dismissedStorageKey, next);
    setDismissedIds(next);
    markAsRead([id]);
    if (storageError) setError(`Could not save dismissed alerts on this device: ${storageError.message}`);
  }, [dismissedIds, dismissedStorageKey, markAsRead]);

  useEffect(() => {
    if (open && alertIds.length) markAsRead(alertIds);
  }, [open, announcements, responses, markAsRead]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [announcementResult, responseResult] = await Promise.all([
        sb.from('platform_announcements')
          .select('id,title,body,scope,target_school_id,target_role,created_by,created_at')
          .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
          .order('created_at', { ascending: false })
          .limit(30),
        sb.from('support_requests')
          .select('id,subject,admin_response,status,created_at')
          .eq('sender_id', profile.id)
          .not('admin_response', 'is', null)
          .order('created_at', { ascending: false })
          .limit(10),
      ]);
      if (announcementResult.error) throw announcementResult.error;
      if (responseResult.error) throw responseResult.error;
      setAnnouncements(announcementResult.data || []);
      setResponses(responseResult.data || []);
      if (profile.role === 'super_admin') {
        const { data, error: schoolError } = await sb.from('schools')
          .select('id,short_name,name').eq('active', true).order('short_name');
        if (schoolError) throw schoolError;
        setSchools(data || []);
      }
    } catch (loadError) {
      setError(`Could not load alerts: ${loadError.message}`);
    } finally {
      setLoading(false);
    }
  }, [profile.id, profile.role]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    const openFromGuide = () => setOpen(true);
    window.addEventListener('swint:open-alerts', openFromGuide);
    return () => window.removeEventListener('swint:open-alerts', openFromGuide);
  }, []);

  const publish = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { error: publishError } = await sb.rpc('create_platform_announcement', {
        p_title: form.title.trim(),
        p_body: form.body.trim(),
        p_scope: form.scope,
        p_target_role: form.scope === 'role' ? form.target_role : null,
        p_target_school_id: needsSchool ? form.target_school_id || profile.school_id : null,
        p_recipient_email: form.scope === 'user' ? form.recipient_email.trim() : null,
      });
      if (publishError) throw publishError;
      setForm((current) => ({ ...current, title: '', body: '', recipient_email: '' }));
      setMessage('Announcement published.');
      await load();
    } catch (publishError) {
      setError(`Could not publish announcement: ${publishError.message}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (announcement) => {
    setError('');
    setMessage('');
    const { error: deleteError } = await sb.from('platform_announcements').delete().eq('id', announcement.id);
    if (deleteError) {
      setError(`Could not delete announcement: ${deleteError.message}`);
      return;
    }
    setAnnouncements((current) => current.filter((entry) => entry.id !== announcement.id));
    setMessage('Announcement deleted.');
  };

  const announcementExpiry = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const visibleAnnouncements = announcements.filter((announcement) =>
    Date.parse(announcement.created_at) > announcementExpiry
    && !dismissedIds.includes(`announcement:${announcement.id}`));
  const visibleResponses = responses.filter((response) =>
    !dismissedIds.includes(`response:${response.id}`));
  const count = alertIds.filter((id) => !readIds.includes(id) && !dismissedIds.includes(id)).length;
  const needsSchool = form.scope === 'institution' || (form.scope === 'role' && form.target_role !== 'super_admin');

  return (
    <div className="global-alerts" ref={rootRef}>
      <button
        type="button"
        className="global-alerts-trigger"
        aria-label={count ? `Open alerts, ${count} updates` : 'Open alerts'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={18} aria-hidden="true" />
        <span>Alerts</span>
        {count > 0 && <b>{count > 99 ? '99+' : count}</b>}
      </button>
      {open && (
        <section className="global-alerts-popover" role="dialog" aria-label="Account and platform alerts">
          <div className="global-alerts-heading">
            <div><h2>Alerts</h2><small>Platform announcements and account updates</small></div>
            <button type="button" aria-label="Refresh alerts" onClick={load} disabled={loading}>
              <RefreshCw size={16} className={loading ? 'is-spinning' : ''} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Close alerts" onClick={() => setOpen(false)}><X size={17} aria-hidden="true" /></button>
          </div>
          {error && <p className="error global-alerts-error" role="alert">{error}</p>}
          {message && <p className="ok global-alerts-message" role="status">{message}</p>}
          {loading && !visibleAnnouncements.length && !visibleResponses.length ? (
            <p className="global-alerts-empty" role="status">Loading alerts…</p>
          ) : !visibleAnnouncements.length && !visibleResponses.length ? (
            <p className="global-alerts-empty">No announcements or account updates.</p>
          ) : (
            <div className="global-alerts-list">
              {visibleAnnouncements.map((announcement) => {
                const id = `announcement:${announcement.id}`;
                return <article key={id} className={`global-alert-entry${readIds.includes(id) ? '' : ' is-unread'}`}>
                  <div><b>{announcement.title}</b><small>{new Date(announcement.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
                  <p>{announcement.body}</p>
                  {canPublish && <button type="button" aria-label={`Delete ${announcement.title}`} onClick={() => remove(announcement)}><Trash2 size={15} aria-hidden="true" />Delete</button>}
                  {!readIds.includes(id) && <button type="button" className="global-alert-read" onClick={() => markAsRead([id])}>Mark as read</button>}
                  <button type="button" className="global-alert-dismiss" aria-label={`Dismiss ${announcement.title}`} onClick={() => dismissAlert(id)}><X size={15} aria-hidden="true" /></button>
                </article>;
              })}
              {visibleResponses.map((response) => {
                const id = `response:${response.id}`;
                return <article key={id} className={`global-alert-entry${readIds.includes(id) ? '' : ' is-unread'}`}>
                  <div><b>Admin replied: {response.subject}</b><small>{response.status.replace('_', ' ')}</small></div>
                  <p>{response.admin_response}</p>
                  {!readIds.includes(id) && <button type="button" className="global-alert-read" onClick={() => markAsRead([id])}>Mark as read</button>}
                  <button type="button" className="global-alert-dismiss" aria-label={`Dismiss reply about ${response.subject}`} onClick={() => dismissAlert(id)}><X size={15} aria-hidden="true" /></button>
                </article>;
              })}
            </div>
          )}
          {canPublish && (
            <form className="global-alerts-form" onSubmit={publish}>
              <h3>Publish announcement</h3>
              <label className="field"><span>Audience</span>
                <PillSelect className="input" value={form.scope} onChange={(event) => setForm({ ...form, scope: event.target.value })}>
                  {profile.role === 'super_admin' && <option value="all">All accounts</option>}
                  <option value="institution">An institution</option>
                  <option value="role">A role</option>
                  <option value="user">One account</option>
                </PillSelect>
              </label>
              {profile.role === 'super_admin' && needsSchool && (
                <label className="field"><span>Institution</span>
                  <PillSelect className="input" value={form.target_school_id} onChange={(event) => setForm({ ...form, target_school_id: event.target.value })} required>
                    <option value="">Choose an institution</option>
                    {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} · {school.name}</option>)}
                  </PillSelect>
                </label>
              )}
              {form.scope === 'role' && (
                <label className="field"><span>Role</span>
                  <PillSelect className="input" value={form.target_role} onChange={(event) => setForm({ ...form, target_role: event.target.value, target_school_id: event.target.value === 'super_admin' ? '' : form.target_school_id })}>
                    {ROLES.filter((role) => profile.role === 'super_admin' || role !== 'super_admin').map((role) => <option key={role} value={role}>{role.replace('_', ' ')}</option>)}
                  </PillSelect>
                </label>
              )}
              {form.scope === 'user' && <label className="field"><span>Account email</span><input className="input" type="email" autoComplete="email" placeholder="name@example.com" value={form.recipient_email} onChange={(event) => setForm({ ...form, recipient_email: event.target.value })} required /></label>}
              <label className="field"><span>Title</span><input className="input" placeholder="Announcement title" maxLength={100} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
              <label className="field"><span>Message ({form.body.length}/10,000 characters)</span><textarea className="input area" rows="5" maxLength={10000} placeholder="Write the announcement message" value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} required /></label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy || (profile.role === 'super_admin' && needsSchool && !form.target_school_id)}>
                <Send size={15} aria-hidden="true" />{busy ? 'Publishing…' : 'Publish'}
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
