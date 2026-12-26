import { useCallback, useEffect, useRef, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { ArrowUp, Check, ChevronDown, Copy, SquarePen } from 'lucide-react';
import { sb } from '../supabase';
import { useAuth } from '../auth.jsx';
import PlatformGuide from './PlatformGuide.jsx';
import { useConfirmDialog } from './ConfirmDialog.jsx';

const KIND_LABEL = {
  feedback: 'Feedback',
  complaint: 'Complaint',
  approval_request: 'Approval request',
};

const STARTER_PROMPTS = [
  { label: 'Help with a payment', kind: 'complaint', subject: 'Help with a payment', body: 'I need help with a payment.' },
  { label: 'Request an approval', kind: 'approval_request', subject: 'Request approval', body: 'I would like to request approval for:' },
  { label: 'Share feedback', kind: 'feedback', subject: 'Platform feedback', body: 'I would like to share feedback about:' },
];
const INSTITUTION_CORRECTION_PROMPT = {
  label: 'Request an institution correction',
  kind: 'complaint',
  subject: 'Institution correction request',
  body: 'I am requesting a correction to my institution. The correct institution is:',
};

function resizeComposer(textarea) {
  textarea.style.height = 'auto';
  const contentHeight = textarea.scrollHeight;
  const isMultiLine = contentHeight > 32 || textarea.value.includes('\n');
  const nextHeight = isMultiLine ? Math.min(contentHeight, 180) : 24;
  textarea.style.height = `${nextHeight}px`;
  textarea.style.overflowY = contentHeight > 180 ? 'auto' : 'hidden';
  textarea.closest('.support-composer-input')?.classList.toggle('is-multiline', isMultiLine);
}

function CloudMascot({ className = '' }) {
  return <img className={`support-cloud-mascot ${className}`} src="/images/swint-support-cloud.png" alt="Swint' support" width="699" height="445" />;
}

export default function SupportInbox({ adminMode = false, onNavigate }) {
  const { profile } = useAuth();
  const [rows, setRows] = useState(null);
  const [supportTab, setSupportTab] = useState('requests');
  const [f, setF] = useState({ kind: 'feedback', subject: '', body: '', recipient_scope: 'platform' });
  const [replies, setReplies] = useState({});
  const [schools, setSchools] = useState([]);
  const [institutionChoices, setInstitutionChoices] = useState({});
  const [archiveChoices, setArchiveChoices] = useState({});
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedResponseId, setCopiedResponseId] = useState(null);
  const [chatMessages, setChatMessages] = useState({});
  const [chatDrafts, setChatDrafts] = useState({});
  const composerRef = useRef(null);
  const [chatReplyTo, setChatReplyTo] = useState({});
  const [chatSwipeStart, setChatSwipeStart] = useState(null);
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();

  useEffect(() => {
    if (composerRef.current) resizeComposer(composerRef.current);
  }, [f.body]);

  const load = useCallback(async () => {
    setErr('');
    const query = adminMode
      ? sb.from('support_requests')
          .select('id,school_id,sender_id,sender_role,recipient_scope,kind,subject,body,status,admin_response,resolved_at,created_at')
          .is('recipient_id', null)
          .order('created_at', { ascending: false })
          .limit(100)
      : sb.from('support_requests')
          .select('id,kind,subject,body,status,admin_response,resolved_at,created_at')
          .eq('sender_id', profile.id)
          .is('recipient_id', null)
          .order('created_at', { ascending: false })
          .limit(30);
    const { data, error } = await query;
    if (error) {
      setErr(`Could not load requests: ${error.message}`);
      setRows([]);
      return;
    }
    const tickets = data || [];
    if (adminMode && tickets.length) {
      const senderIds = [...new Set(tickets.map((ticket) => ticket.sender_id).filter(Boolean))];
      const { data: senders, error: senderError } = await sb
        .from('profiles')
        .select('id,display_name,full_name,email,school_id')
        .in('id', senderIds);
      if (senderError) {
        setErr(`Could not load request senders: ${senderError.message}`);
        setRows([]);
        return;
      }
      const schoolIds = [...new Set((senders || []).map((sender) => sender.school_id).filter(Boolean))];
      const { data: schools, error: schoolError } = schoolIds.length
        ? await sb.from('schools').select('id,short_name,name').in('id', schoolIds)
        : { data: [], error: null };
      if (schoolError) {
        setErr(`Could not load sender institutions: ${schoolError.message}`);
        setRows([]);
        return;
      }
      const schoolById = new Map((schools || []).map((school) => [school.id, school]));
      const senderMap = Object.fromEntries((senders || []).map((sender) => [
        sender.id,
        { ...sender, school: schoolById.get(sender.school_id) || null },
      ]));
      for (const ticket of tickets) ticket.sender = senderMap[ticket.sender_id] || null;
    }
    setRows(tickets);
    if (tickets.length) {
      const { data: messages, error: messageError } = await sb
        .from('support_messages')
        .select('id,support_request_id,sender_id,sender_role,body,created_at')
        .in('support_request_id', tickets.map((ticket) => ticket.id))
        .order('created_at', { ascending: true });
      if (!messageError) {
        const grouped = {};
        for (const message of messages || []) {
          grouped[message.support_request_id] = [...(grouped[message.support_request_id] || []), message];
        }
        setChatMessages(grouped);
      }
    } else {
      setChatMessages({});
    }
    if (adminMode) {
      const { data: activeSchools, error: schoolError } = await sb.from('schools')
        .select('id,short_name,name').eq('active', true).order('short_name');
      if (schoolError) {
        setErr(`Could not load institutions for support requests: ${schoolError.message}`);
        setSchools([]);
      } else {
        setSchools(activeSchools || []);
      }
      setReplies(Object.fromEntries(tickets.map((r) => [r.id, r.admin_response || ''])));
      setInstitutionChoices((current) => Object.fromEntries(tickets
        .filter((r) => r.kind === 'complaint' && ['student', 'lecturer'].includes(r.sender_role))
        .map((r) => [r.id, current[r.id] || ''])));
    }
  }, [adminMode, profile.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const channel = sb
      .channel(`support-chat:${profile.id}:${adminMode ? 'admin' : 'user'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_requests' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages' }, () => load())
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [profile.id, adminMode, load]);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { data: created, error } = await sb.from('support_requests').insert({
        school_id: profile.school_id || null,
        sender_id: profile.id,
        sender_role: profile.role,
        recipient_scope: f.recipient_scope,
        kind: f.kind,
        subject: f.subject.trim(),
        body: f.body.trim(),
      }).select('id').single();
      if (error) throw error;
      if (created?.id) {
        await sb.from('support_messages').insert({
          support_request_id: created.id,
          sender_id: profile.id,
          sender_role: profile.role,
          body: f.body.trim(),
        });
      }
      setF({ ...f, subject: '', body: '' });
      setMsg(f.recipient_scope === 'institution' ? 'Sent to your Institution Admin.' : "Sent to Swint' support.");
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
      const { error } = await sb.rpc('super_admin_update_support_ticket', {
        p_ticket_id: id,
        p_status: nextStatus,
        p_admin_response: (replies[id] || '').trim() || null,
      });
      if (error) throw error;
      setMsg(`Marked as ${nextStatus.replace('_', ' ')}.`);
      await load();
    } catch (error) {
      setErr(`Could not update request: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const sendChatMessage = async (ticketId) => {
    const body = (chatDrafts[ticketId] || '').trim();
    if (!body) return;
    setErr('');
    setBusy(true);
    try {
      const { error } = await sb.from('support_messages').insert({
        support_request_id: ticketId,
        sender_id: profile.id,
        sender_role: profile.role,
        body: chatReplyTo[ticketId] ? `↩ ${chatReplyTo[ticketId].body}\n${body}` : body,
      });
      if (error) throw error;
      setChatDrafts((current) => ({ ...current, [ticketId]: '' }));
      setChatReplyTo((current) => ({ ...current, [ticketId]: null }));
      await load();
    } catch (error) {
      setErr(`Could not send chat message: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const changeProfileInstitution = async (ticket) => {
    const schoolId = institutionChoices[ticket.id];
    if (!schoolId || schoolId === ticket.sender?.school_id) {
      setErr('Choose a different active institution before processing this complaint.');
      return;
    }
    const response = (replies[ticket.id] || '').trim()
      || 'Your institution was updated following your Support complaint. Please select your faculty and department again in Account.';
    if (response.length > 400) {
      setErr('The support response must be 400 characters or fewer.');
      return;
    }
    const schoolName = schools.find((school) => school.id === schoolId)?.name || 'the selected institution';
    const confirmed = await confirm({
      title: "Change this user's institution?",
      message: `Change ${ticket.sender?.display_name || ticket.sender?.full_name || 'this user'}'s institution to ${schoolName} and resolve this complaint?`,
      confirmLabel: 'Change institution',
      cancelLabel: 'Cancel',
      tone: 'primary',
    });
    if (!confirmed) return;
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { error } = await sb.rpc('admin_change_profile_school_from_support', {
        p_profile_id: ticket.sender_id,
        p_school_id: schoolId,
        p_archive_items: Boolean(archiveChoices[ticket.id]),
        p_support_request_id: ticket.id,
        p_admin_response: response,
      });
      if (error) throw error;
      setMsg('The lecturer institution was updated and the complaint was resolved.');
      await load();
    } catch (error) {
      setErr(`Could not process the institution complaint: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const deleteTicket = async (ticket) => {
    const confirmed = await confirm({
      title: 'Delete this support request?',
      message: `Permanently delete "${ticket.subject}" from the support inbox?`,
      confirmLabel: 'Delete request',
      cancelLabel: 'Keep request',
      tone: 'danger',
    });
    if (!confirmed) return;
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      const { error } = await sb.rpc('super_admin_delete_support_ticket', { p_ticket_id: ticket.id });
      if (error) throw error;
      setMsg('Feedback entry deleted.');
      await load();
    } catch (error) {
      setErr(`Could not delete feedback: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const startPrompt = (prompt) => {
    const { label, ...request } = prompt;
    setF((current) => ({ ...current, ...request }));
    window.setTimeout(() => composerRef.current?.focus(), 0);
  };

  const startNewRequest = () => {
    setSupportTab('requests');
    setErr('');
    setMsg('');
    setF((current) => ({ ...current, kind: 'feedback', subject: '', body: '' }));
    window.setTimeout(() => composerRef.current?.focus(), 0);
  };

  const copyResponse = async (id, response) => {
    try {
      await navigator.clipboard.writeText(response);
      setCopiedResponseId(id);
      window.setTimeout(() => setCopiedResponseId(null), 1800);
    } catch (copyError) {
      setErr(`Could not copy the support response: ${copyError.message}`);
    }
  };

  return (
    <section className={`support-conversation${adminMode ? ' is-admin' : ''}`}>
      <header className="support-conversation-header">
        <div className="support-conversation-title">
          <span className="support-title-avatar"><CloudMascot /></span>
          <div>
            <h2>{supportTab === 'guide' ? 'Platform Guide' : adminMode ? 'Support inbox' : 'Support'} <ChevronDown size={17} aria-hidden="true" /></h2>
            <p>{supportTab === 'guide'
              ? 'Follow the steps for your role and use the shortcuts to open each section.'
              : adminMode
                ? 'Review requests and respond using the existing support workflow.'
                : 'Ask a question, share feedback, or request approval.'}</p>
          </div>
        </div>
        {!adminMode && supportTab === 'requests' && (
          <button type="button" className="support-new-request" onClick={startNewRequest} aria-label="Start a new support request" title="New support request">
            <SquarePen size={18} strokeWidth={1.7} aria-hidden="true" />
          </button>
        )}
      </header>

      <div className="support-page-tabs" role="tablist" aria-label="Support sections">
        <button type="button" role="tab" aria-selected={supportTab === 'requests'} className={supportTab === 'requests' ? 'is-active' : ''} onClick={() => setSupportTab('requests')}>Feedback & requests</button>
        <button type="button" role="tab" aria-selected={supportTab === 'guide'} className={supportTab === 'guide' ? 'is-active' : ''} onClick={() => setSupportTab('guide')}>Platform Guide</button>
      </div>

      {supportTab === 'guide' ? <PlatformGuide role={profile.role} onNavigate={onNavigate} /> : (
        <>
          {err && <p className="error support-alert" role="alert">{err}</p>}
          {msg && <p className="ok support-alert" role="status">{msg}</p>}

          <div className={`support-thread${rows?.length ? ' has-messages' : ' is-empty'}`} aria-live="polite">
            {rows === null ? (
              <div className="support-empty-state support-loading-state">
                <CloudMascot />
                <span>Loading support history…</span>
              </div>
            ) : rows.length === 0 && !adminMode ? (
              <div className="support-empty-state">
                <CloudMascot />
                <h3>How can we help?</h3>
                <p>Choose a starting point or write your own request.</p>
                <div className="support-starter-prompts">
                  {[...STARTER_PROMPTS, ...(profile.role === 'lecturer' || profile.role === 'student' ? [INSTITUTION_CORRECTION_PROMPT] : [])].map((prompt) => (
                    <button type="button" key={prompt.label} onClick={() => startPrompt(prompt)}>{prompt.label}</button>
                  ))}
                </div>
              </div>
            ) : rows.length === 0 ? (
              <div className="support-empty-state support-loading-state">
                <CloudMascot />
                <span>No feedback, complaints, or approval requests yet.</span>
              </div>
            ) : (
              <div className="support-message-list">
                {rows.map((r) => (
                  <article key={r.id} className={`support-ticket-thread${adminMode ? ' is-admin-thread' : ''}`}>
                    <div className={`support-user-message${adminMode ? ' is-inbox-message' : ''}`}>
                      {adminMode && <span className="support-agent-avatar" aria-hidden="true">{(r.sender?.display_name || r.sender?.full_name || 'U').trim().slice(0, 1).toUpperCase()}</span>}
                      <div className="support-user-bubble">
                        {adminMode && <small>{r.sender?.display_name || r.sender?.full_name || r.sender_id} · {r.sender_role}</small>}
                        <b>{r.subject}</b>
                        <p>{r.body}</p>
                        <span className="support-ticket-meta">
                          <span className="badge">{KIND_LABEL[r.kind] || r.kind}</span>
                          <span className={`badge ${r.status === 'open' ? 'warn' : 'ok-b'}`}>{r.status.replace('_', ' ')}</span>
                          <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                        </span>
                      </div>
                    </div>
                    {r.admin_response ? (
                      <div className={`support-response-row${adminMode ? ' is-admin-response support-admin-response' : ''}`}>
                        {!adminMode && <span className="support-agent-avatar" aria-hidden="true"><CloudMascot /></span>}
                        <div className="support-response-content">
                          <div className="support-response-text">{r.admin_response}</div>
                          <small>{adminMode ? 'Your response' : "Swint' support"} · {r.resolved_at ? new Date(r.resolved_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'Reply'}</small>
                          {!adminMode && (
                            <button type="button" className="support-copy-response" onClick={() => copyResponse(r.id, r.admin_response)} aria-label={copiedResponseId === r.id ? 'Response copied' : 'Copy response'}>
                              {copiedResponseId === r.id ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                              {copiedResponseId === r.id ? 'Copied' : 'Copy'}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : !adminMode ? (
                      <div className="support-response-row support-pending-row">
                        <span className="support-agent-avatar" aria-hidden="true"><CloudMascot /></span>
                        <div className="support-response-content">
                          <div className="support-response-text">{r.status === 'open' ? 'Your request is with the support team.' : `Request ${r.status.replace('_', ' ')}.`}</div>
                          <small>Swint' support</small>
                        </div>
                      </div>
                    ) : null}
                    {!adminMode && (chatMessages[r.id]?.length > 0) && (
                      <div className="support-chat-messages" aria-label="Support conversation">
                        {chatMessages[r.id].map((message) => (
                          <div
                            key={message.id}
                            className={`support-chat-message${message.sender_id === profile.id ? ' is-own' : ' is-other'}`}
                            onPointerDown={(event) => setChatSwipeStart({ x: event.clientX, y: event.clientY, element: event.currentTarget })}
                            onPointerMove={(event) => {
                              if (!chatSwipeStart?.element) return;
                              const horizontal = event.clientX - chatSwipeStart.x;
                              const vertical = event.clientY - chatSwipeStart.y;
                              if (horizontal > 0 && Math.abs(vertical) < 40) {
                                chatSwipeStart.element.style.transform = `translateX(${Math.min(horizontal, 72)}px)`;
                              }
                            }}
                            onPointerUp={(event) => {
                              if (!chatSwipeStart) return;
                              const horizontal = event.clientX - chatSwipeStart.x;
                              const vertical = event.clientY - chatSwipeStart.y;
                              if (horizontal > 44 && Math.abs(vertical) < 40) {
                                setChatReplyTo((current) => ({ ...current, [r.id]: message }));
                              }
                              if (chatSwipeStart.element) chatSwipeStart.element.style.transform = '';
                              setChatSwipeStart(null);
                            }}
                          >
                            <p>{message.body}</p>
                            <small>{message.sender_role === 'super_admin' ? 'Swint support' : 'You'} · {new Date(message.created_at).toLocaleString('en-NG', { dateStyle: 'short', timeStyle: 'short' })}</small>
                          </div>
                        ))}
                      </div>
                    )}
                    {!adminMode && <form
                      className="support-chat-composer"
                      onSubmit={(event) => { event.preventDefault(); sendChatMessage(r.id); }}
                    >
                      {chatReplyTo[r.id] && (
                        <div className="swint-chat-reply-preview">
                          <div><b>Replying to {chatReplyTo[r.id].sender_role === 'super_admin' ? 'Swint support' : 'user'}</b><span>{chatReplyTo[r.id].body}</span></div>
                          <button type="button" onClick={() => setChatReplyTo((current) => ({ ...current, [r.id]: null }))} aria-label="Cancel reply">×</button>
                        </div>
                      )}
                      <textarea
                        className="input area"
                        rows="1"
                        maxLength={2000}
                        placeholder={adminMode ? 'Reply to this chat…' : 'Continue this chat…'}
                        value={chatDrafts[r.id] || ''}
                        onChange={(event) => setChatDrafts((current) => ({ ...current, [r.id]: event.target.value }))}
                      />
                      <button type="submit" className="support-send-button" disabled={busy || !(chatDrafts[r.id] || '').trim()} aria-label="Send chat message">
                        <ArrowUp size={19} strokeWidth={2} aria-hidden="true" />
                      </button>
                    </form>}
                    {adminMode && (
                      <div className="support-admin-actions">
                        {r.kind === 'complaint' && ['student', 'lecturer'].includes(r.sender_role) && r.status === 'open' && (
                          <div className="stack support-institution-transfer">
                            <p className="note">
                              Institution change requests can only be processed from this open complaint.
                              Current institution: {r.sender?.school?.short_name || r.sender?.school?.name || 'Unavailable'}.
                            </p>
                            <label className="field">
                              <span>Correct institution</span>
                              <PillSelect
                                className="input"
                                value={institutionChoices[r.id] || ''}
                                onChange={(event) => setInstitutionChoices({ ...institutionChoices, [r.id]: event.target.value })}
                              >
                                <option value="">Select an active institution</option>
                                {schools.map((school) => <option key={school.id} value={school.id}>{school.short_name} — {school.name}</option>)}
                              </PillSelect>
                            </label>
                            {r.sender_role === 'lecturer' && (
                              <label className="checks">
                                <input
                                  type="checkbox"
                                  checked={Boolean(archiveChoices[r.id])}
                                  onChange={(event) => setArchiveChoices({ ...archiveChoices, [r.id]: event.target.checked })}
                                />
                                <span>Archive the lecturer's active items at the old institution</span>
                              </label>
                            )}
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={busy || !institutionChoices[r.id] || institutionChoices[r.id] === r.sender?.school_id}
                              onClick={() => changeProfileInstitution(r)}
                            >
                              Change institution and resolve complaint
                            </button>
                          </div>
                        )}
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
          </div>

          {busy && (
            <div className="support-thinking" role="status"><CloudMascot />Sending…</div>
          )}

          {!adminMode && (
            <form onSubmit={submit} className="support-composer">
              <div className={`support-select-row${profile.school_id ? ' has-recipient' : ''}`}>
                {profile.school_id && (
                  <PillSelect className="input" aria-label="Send feedback to" value={f.recipient_scope} onChange={(e) => setF({ ...f, recipient_scope: e.target.value })}>
                    <option value="platform">Swint' platform support</option>
                    <option value="institution">My Institution Admin</option>
                  </PillSelect>
                )}
                <PillSelect className="input" aria-label="Request type" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                  <option value="feedback">Feedback</option>
                  <option value="complaint">Complaint</option>
                  <option value="approval_request">Approval request</option>
                </PillSelect>
              </div>
              <input
                className="input support-topic-input"
                maxLength={120}
                placeholder="Short topic"
                aria-label="Request topic"
                value={f.subject}
                onChange={(e) => setF({ ...f, subject: e.target.value })}
                required
              />
              <div className="support-composer-input">
                <textarea
                  ref={composerRef}
                  className="input area"
                  rows="1"
                  maxLength={500}
                  placeholder="Message Swint' support…"
                  aria-label="Support request details"
                  value={f.body}
                  onChange={(e) => {
                    resizeComposer(e.currentTarget);
                    setF({ ...f, body: e.target.value });
                  }}
                  required
                />
                <div className="support-composer-footer">
                  <button type="submit" className="support-send-button" disabled={busy} aria-label={busy ? 'Sending request' : 'Send request'} title={busy ? 'Sending…' : 'Send'}>
                    {busy ? <span className="support-send-spinner" aria-hidden="true" /> : <ArrowUp size={19} strokeWidth={2} aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <small className="support-composer-note">
                Up to 3 open requests at a time · Your request is sent securely to the selected support team.
                {f.body.length > 400 && <span className="support-character-count"> {f.body.length}/500 characters</span>}
              </small>
            </form>
          )}
        </>
      )}
      {confirmationDialog}
      <footer className="support-attribution">Powered by <strong>Swint'</strong></footer>
    </section>
  );
}