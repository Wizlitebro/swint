import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PillSelect from './PillSelect.jsx';
import { ArrowLeft, ArrowRight, Bell, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { useSiteSettings, versionedAssetUrl } from '../siteSettings.jsx';
import { invokeFunction, sb } from '../supabase';
import { messagingReady } from '../firebase';
import { onMessage } from 'firebase/messaging';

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
  const { settings, faviconRevision } = useSiteSettings();
  const readStorageKey = `swint:alerts:read:${profile.id}`;
  const dismissedStorageKey = `swint:alerts:dismissed:${profile.id}`;
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [announcements, setAnnouncements] = useState([]);
  const [responses, setResponses] = useState([]);
  const [activeAnnouncementIndex, setActiveAnnouncementIndex] = useState(0);
  const [announcementDirection, setAnnouncementDirection] = useState('next');
  const [readIds, setReadIds] = useState(() => storedAlertIds(readStorageKey));
  const [dismissedIds, setDismissedIds] = useState(() => storedAlertIds(dismissedStorageKey));
  const [schools, setSchools] = useState([]);
  const [form, setForm] = useState({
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

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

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
    let unsubscribe = () => {};
    messagingReady.then((messaging) => {
      if (!messaging) return;
      unsubscribe = onMessage(messaging, (payload) => {
        if (Notification.permission !== 'granted') return;
        const notification = new Notification(payload.notification?.title || payload.data?.title || 'Swint notification', {
          body: payload.notification?.body || payload.data?.body || '',
          icon: versionedAssetUrl(settings.faviconIcons.pwa192, faviconRevision),
          data: { url: payload.data?.url || '/' },
        });
        notification.onclick = () => {
          window.focus();
          if (payload.data?.url) window.location.assign(payload.data.url);
        };
      });
    });
    return () => unsubscribe();
  }, [faviconRevision, settings.faviconIcons.pwa192]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (event.target.closest?.('.global-alerts-modal-backdrop')) return;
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
      const { data: announcementId, error: publishError } = await sb.rpc('create_platform_announcement', {
        p_title: 'Important Notice',
        p_body: form.body.trim(),
        p_scope: form.scope,
        p_target_role: form.scope === 'role' ? form.target_role : null,
        p_target_school_id: needsSchool ? form.target_school_id || profile.school_id : null,
        p_recipient_email: form.scope === 'user' ? form.recipient_email.trim() : null,
      });
      if (publishError) throw publishError;
      setForm((current) => ({ ...current, body: '', recipient_email: '' }));
      setMessage('Announcement published.');
      if (announcementId) {
        try {
          await invokeFunction('send-notifications', { announcement_id: announcementId });
        } catch (pushError) {
          console.warn('Announcement published, but push delivery was unavailable:', pushError);
        }
      }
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
  const activeAnnouncement = visibleAnnouncements[activeAnnouncementIndex];
  const count = alertIds.filter((id) => !readIds.includes(id) && !dismissedIds.includes(id)).length;
  const needsSchool = form.scope === 'institution' || (form.scope === 'role' && form.target_role !== 'super_admin');
  const moveAnnouncement = (offset) => {
    if (!visibleAnnouncements.length) return;
    setAnnouncementDirection(offset < 0 ? 'previous' : 'next');
    setActiveAnnouncementIndex((index) => (index + offset + visibleAnnouncements.length) % visibleAnnouncements.length);
  };
  const selectAnnouncement = (index) => {
    setAnnouncementDirection(index < activeAnnouncementIndex ? 'previous' : 'next');
    setActiveAnnouncementIndex(index);
  };

  useEffect(() => {
    setActiveAnnouncementIndex((index) => Math.min(index, Math.max(visibleAnnouncements.length - 1, 0)));
  }, [visibleAnnouncements.length]);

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
      {open && createPortal(
        <div className="global-alerts-modal-backdrop" onPointerDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
        <section className="global-alerts-popover" role="dialog" aria-modal="true" aria-label="Account and platform alerts">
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
            <div className="global-alerts-content">
              {activeAnnouncement && (
                <div className="testimonial-carousel global-announcement-carousel" aria-label="Platform announcements">
                  <div className="testimonial-stage">
                    <article key={activeAnnouncement.id} className="testimonial-story" data-direction={announcementDirection}>
                      <div className="testimonial-card global-announcement-card">
                        <img
                          className="global-announcement-mark"
                          src="/images/swint-announcement-glass-mark.png"
                          alt=""
                          aria-hidden="true"
                        />
                        <span className="testimonial-story-label">SWINT' ANNOUNCEMENT</span>
                        <h3>{activeAnnouncement.title || 'Important Notice'}</h3>
                        <div className="testimonial-divider" />
                        <p>{activeAnnouncement.body}</p>
                        <small className="global-announcement-date">{new Date(activeAnnouncement.created_at).toLocaleDateString('en-NG', { dateStyle: 'medium' })}</small>
                        <div className="global-announcement-actions">
                          {!readIds.includes(`announcement:${activeAnnouncement.id}`) && <button type="button" className="global-alert-read" onClick={() => markAsRead([`announcement:${activeAnnouncement.id}`])}>Mark as read</button>}
                          {canPublish && <button type="button" className="global-announcement-delete" onClick={() => remove(activeAnnouncement)}><Trash2 size={14} aria-hidden="true" />Delete</button>}
                          <button type="button" className="global-alert-dismiss" aria-label={`Dismiss ${activeAnnouncement.title || 'announcement'}`} onClick={() => dismissAlert(`announcement:${activeAnnouncement.id}`)}><X size={15} aria-hidden="true" /></button>
                        </div>
                      </div>
                    </article>
                  </div>
                  {visibleAnnouncements.length > 1 && (
                    <nav className="testimonial-controls" aria-label="Announcement navigation">
                      <button className="testimonial-arrow" type="button" aria-label="Previous announcement" onClick={() => moveAnnouncement(-1)}><ArrowLeft size={17} aria-hidden="true" /></button>
                      <div className="testimonial-pagination" role="group" aria-label="Choose an announcement">
                        {visibleAnnouncements.map((announcement, index) => (
                          <button
                            className={`testimonial-dot${index === activeAnnouncementIndex ? ' is-active' : ''}`}
                            key={announcement.id}
                            type="button"
                            aria-label={`Show announcement ${index + 1}`}
                            aria-current={index === activeAnnouncementIndex ? 'true' : undefined}
                            onClick={() => selectAnnouncement(index)}
                          />
                        ))}
                        <span className="testimonial-count" aria-live="polite">
                          {String(activeAnnouncementIndex + 1).padStart(2, '0')} / {String(visibleAnnouncements.length).padStart(2, '0')}
                        </span>
                      </div>
                      <button className="testimonial-arrow" type="button" aria-label="Next announcement" onClick={() => moveAnnouncement(1)}><ArrowRight size={17} aria-hidden="true" /></button>
                    </nav>
                  )}
                </div>
              )}
              {visibleResponses.length > 0 && (
                <div className="global-alerts-list" tabIndex={0} aria-label="Account updates">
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
            </div>
          )}
        </section>
        </div>,
        document.body,
      )}
    </div>
  );
}
