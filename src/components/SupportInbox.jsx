import { useCallback, useEffect, useState } from 'react';
import { sb } from '../supabase';
import { useAuth } from '../auth.jsx';
import PlatformGuide from './PlatformGuide.jsx';

const KIND_LABEL = {
  feedback: 'Feedback',
  complaint: 'Complaint',
  approval_request: 'Approval request',
};

export default function SupportInbox({ adminMode = false, onNavigate }) {
  const { profile } = useAuth();
  const [rows, setRows] = useState(null);
  const [supportTab, setSupportTab] = useState('requests');
  const [f, setF] = useState({ kind: 'feedback', subject: '', body: '', recipient_scope: 'platform' });
  const [replies, setReplies] = useState({});
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    const query = adminMode
      ? sb.from('support_requests')
          .select('id,school_id,sender_id,sender_role,recipient_scope,kind,subject,body,status,admin_response,resolved_at,created_at,sender:profiles(full_name,email)')
          .order('created_at', { ascending: false })
          .limit(100)
      : sb.from('support_requests')
          .select('id,kind,subject,body,status,admin_response,resolved_at,created_at')
          .eq('sender_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(30);
    const { data, error } = await query;
    if (error) {
      setErr(`Could not load requests: ${error.message}`);
      setRows([]);
      return;
    }
    setRows(data || []);
    if (adminMode) {
      setReplies(Object.fromEntries((data || []).map((r) => [r.id, r.admin_response || ''])));
    }
  }, [adminMode, profile.id]);

  useEffect(() => { load(); }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { error } = await sb.from('support_requests').insert({
        school_id: profile.school_id || null,
        sender_id: profile.id,
        sender_role: profile.role,
        recipient_scope: f.recipient_scope,
        kind: f.kind,
        subject: f.subject.trim(),
        body: f.body.trim(),
      });
      if (error) throw error;
      setF({ ...f, subject: '', body: '' });
      setMsg(f.recipient_scope === 'institution' ? 'Sent to your Institution Admin.' : 'Sent to Swint support.');
      await load();
    } catch (error) {
      setErr(error.message.includes('row-level security')
        ? 'You already have 3 open requests. Wait for one to be resolved or approved before sending another.'
        : `Could not send request: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const updateTicket = async (id, nextStatus) => {
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { error } = await sb.from('support_requests').update({
        status: nextStatus,
        admin_response: (replies[id] || '').trim() || null,
        resolved_at: nextStatus === 'open' ? null : new Date().toISOString(),
      }).eq('id', id);
      if (error) throw error;
      setMsg(`Marked as ${nextStatus.replace('_', ' ')}.`);
      await load();
    } catch (error) {
      setErr(`Could not update request: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const deleteTicket = async (ticket) => {
    if (!window.confirm(`Permanently delete "${ticket.subject}" from the support inbox?`)) return;
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { error } = await sb.from('support_requests').delete().eq('id', ticket.id);
      if (error) throw error;
      setMsg('Feedback entry deleted.');
      await load();
    } catch (error) {
      setErr(`Could not delete feedback: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel stack">
      <div>
        <h2>{supportTab === 'guide' ? 'Platform Guide / Walkthrough' : 'Feedback, complaints & approvals'}</h2>
        <p className="note">
          {supportTab === 'guide'
            ? 'Follow the steps for your role and use the shortcuts to open each section.'
            : adminMode
            ? 'Review student and lecturer submissions, leave a short note, and approve or resolve items.'
            : 'Send feedback, report an issue, or request approval (max 500 characters; up to 3 open items at a time).' }
        </p>
      </div>

      <div className="support-page-tabs" role="tablist" aria-label="Support sections">
        <button type="button" role="tab" aria-selected={supportTab === 'requests'} className={supportTab === 'requests' ? 'is-active' : ''} onClick={() => setSupportTab('requests')}>Feedback & requests</button>
        <button type="button" role="tab" aria-selected={supportTab === 'guide'} className={supportTab === 'guide' ? 'is-active' : ''} onClick={() => setSupportTab('guide')}>Platform Guide</button>
      </div>

      {supportTab === 'guide' ? <PlatformGuide role={profile.role} onNavigate={onNavigate} /> : (
        <>
          {!adminMode && (
            <form onSubmit={submit} className="stack support-feedback-form">
              <div className={`support-select-row${profile.school_id ? ' has-recipient' : ''}`}>
                {profile.school_id && (
                  <select className="input" aria-label="Send feedback to" value={f.recipient_scope} onChange={(e) => setF({ ...f, recipient_scope: e.target.value })}>
                    <option value="platform">Swint platform support</option>
                    <option value="institution">My Institution Admin</option>
                  </select>
                )}
                <select className="input" aria-label="Request type" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                  <option value="feedback">Feedback</option>
                  <option value="complaint">Complaint</option>
                  <option value="approval_request">Approval request</option>
                </select>
              </div>
              <input className="input support-topic-input" maxLength={120} placeholder="Short topic (e.g. Request approval for extra tutorial fee)" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} required />
              <label className="field support-details-field">
                <span>Details ({f.body.length}/500)</span>
                <textarea className="input area" rows="3" maxLength={500} placeholder="Write a concise note for Admin..." value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required />
              </label>
              <button className="btn btn-primary support-send-button" disabled={busy}>{busy ? 'Sending...' : 'Send'}</button>
            </form>
          )}

          {err && <p className="error" role="alert">{err}</p>}
          {msg && <p className="ok" role="status">{msg}</p>}

          {rows === null ? <p>Loading...</p> : rows.length === 0 ? (
            <p className="empty">{adminMode ? 'No feedback, complaints, or approval requests yet.' : 'You have not sent any requests yet.'}</p>
          ) : (
            <div className="ticket-list">
              {rows.map((r) => (
                <article key={r.id} className="ticket-card">
                  <div className="ticket-meta">
                    <div>
                      <b>{r.subject}</b>{' '}
                      <span className="badge">{KIND_LABEL[r.kind] || r.kind}</span>{' '}
                      <span className={'badge ' + (r.status === 'open' ? 'warn' : 'ok-b')}>{r.status.replace('_', ' ')}</span>
                    </div>
                    <small>
                      {adminMode && `${r.sender?.full_name || r.sender_id} (${r.sender_role}) · `}
                      {new Date(r.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}
                    </small>
                  </div>
                  <p>{r.body}</p>
                  {r.admin_response && <div className="ticket-reply"><b>Admin note:</b> {r.admin_response}</div>}
                  {adminMode && (
                    <div className="stack">
                      <input
                        className="input"
                        maxLength={400}
                        placeholder="Optional note or decision reason..."
                        value={replies[r.id] ?? ''}
                        onChange={(e) => setReplies({ ...replies, [r.id]: e.target.value })}
                      />
                      <div className="cta">
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => updateTicket(r.id, 'approved')}>Approve</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => updateTicket(r.id, 'resolved')}>Mark resolved</button>
                        {r.status !== 'open' && <button type="button" className="linkbtn" disabled={busy} onClick={() => updateTicket(r.id, 'open')}>Reopen</button>}
                        <button type="button" className="linkbtn danger-button" disabled={busy} onClick={() => deleteTicket(r)}>Delete</button>
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}