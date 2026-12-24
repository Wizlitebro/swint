import { useCallback, useEffect, useState } from 'react';
import PillSelect from './PillSelect.jsx';
import { sb } from '../supabase';
import { useAuth } from '../auth.jsx';
import { ArrowUp, Trash2 } from 'lucide-react';
import { useConfirmDialog } from './ConfirmDialog.jsx';

export default function AdminChats() {
  const { profile } = useAuth();
  const [users, setUsers] = useState([]);
  const [recipientId, setRecipientId] = useState('');
  const [threads, setThreads] = useState([]);
  const [messages, setMessages] = useState([]);
  const [threadId, setThreadId] = useState('');
  const [draft, setDraft] = useState('');
  const [subject, setSubject] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [swipeStart, setSwipeStart] = useState(null);
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();

  const loadThreads = useCallback(async () => {
    const { data, error: loadError } = await sb
      .from('support_requests')
      .select('id,subject,status,created_at,sender_id,recipient_id,sender_role')
      .not('recipient_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(100);
    if (loadError) {
      setError(loadError.message);
      return;
    }
    const threads = data || [];
    const participantIds = [...new Set(threads.flatMap((thread) => [thread.sender_id, thread.recipient_id]).filter(Boolean))];
    let profileNames = {};
    if (participantIds.length) {
      const { data: profiles } = await sb
        .from('profiles')
        .select('id,display_name,full_name,email')
        .in('id', participantIds);
      profileNames = Object.fromEntries((profiles || []).map((profile) => [profile.id, profile]));
    }
    setThreads(threads.map((thread) => ({
      ...thread,
      sender: profileNames[thread.sender_id] || null,
      recipient: profileNames[thread.recipient_id] || null,
    })));
  }, []);

  useEffect(() => {
    let active = true;
    sb.from('profiles')
      .select('id,display_name,full_name,email,role,primary_role,available_roles,school_id')
      .is('disabled_at', null)
      .neq('role', 'super_admin')
      .order('full_name')
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(loadError.message);
        else setUsers(data || []);
      });
    loadThreads();
    return () => { active = false; };
  }, [loadThreads]);

  useEffect(() => {
    if (!threadId) return undefined;
    let active = true;
    sb.from('support_messages')
      .select('id,sender_id,sender_role,body,created_at')
      .eq('support_request_id', threadId)
      .order('created_at', { ascending: true })
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(loadError.message);
        else setMessages(data || []);
      });
    const channel = sb
      .channel(`admin-chat:${threadId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages', filter: `support_request_id=eq.${threadId}` }, () => {
        sb.from('support_messages')
          .select('id,sender_id,sender_role,body,created_at')
          .eq('support_request_id', threadId)
          .order('created_at', { ascending: true })
          .then(({ data }) => setMessages(data || []));
      })
      .subscribe();
    return () => { active = false; sb.removeChannel(channel); };
  }, [threadId]);

  useEffect(() => {
    const channel = sb
      .channel(`admin-chat-list:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_requests' }, loadThreads)
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [profile.id, loadThreads]);

  const startChat = async (event) => {
    event.preventDefault();
    if (!recipientId) return;
    setBusy(true);
    setError('');
    try {
      const recipient = users.find((user) => user.id === recipientId);
      const title = subject.trim() || `Chat with ${recipient?.display_name || recipient?.full_name || 'user'}`;
      const { data, error: insertError } = await sb
        .from('support_requests')
        .insert({
          school_id: recipient?.school_id || null,
          sender_id: profile.id,
          sender_role: 'super_admin',
          recipient_id: recipientId,
          recipient_scope: 'platform',
          kind: 'feedback',
          subject: title,
          body: 'Super Admin chat started.',
        })
        .select('id')
        .single();
      if (insertError) throw insertError;
      setThreadId(data.id);
      setSubject('');
      await loadThreads();
    } catch (sendError) {
      setError(sendError.message);
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!threadId || !body) return;
    setBusy(true);
    setError('');
    try {
      const { error: sendError } = await sb.from('support_messages').insert({
        support_request_id: threadId,
        sender_id: profile.id,
        sender_role: 'super_admin',
        body: replyTo ? `↩ ${replyTo.body}\n${body}` : body,
      });
      if (sendError) throw sendError;
      setDraft('');
      setReplyTo(null);
    } catch (sendError) {
      setError(sendError.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteChat = async () => {
    if (!threadId) return;
    const confirmed = await confirm({
      title: 'Delete this chat permanently?',
      message: 'This will permanently remove the entire conversation and its messages.',
      confirmLabel: 'Delete chat',
      cancelLabel: 'Keep chat',
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const { error: deleteError } = await sb.from('support_requests').delete().eq('id', threadId);
      if (deleteError) throw deleteError;
      setThreadId('');
      setMessages([]);
      await loadThreads();
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setBusy(false);
    }
  };

  const selectedThread = threads.find((thread) => thread.id === threadId);

  return (
    <section className="admin-chats">
      <header className="admin-panel-heading">
        <div><span className="admin-overline">DIRECT CONVERSATIONS</span><h2>Chats</h2></div>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="admin-chat-start" onSubmit={startChat}>
        <div className="admin-chat-user-picker" role="combobox" aria-label="Choose chat recipient">
          <button type="button" className="admin-chat-user-picker-trigger" onClick={(event) => event.currentTarget.nextElementSibling?.toggleAttribute('hidden')}>
            {recipientId
              ? (() => {
                  const selected = users.find((user) => user.id === recipientId);
                  return selected ? selected.display_name || selected.full_name || selected.email : 'Choose a user';
                })()
              : 'Choose a user'}
          </button>
          <div className="admin-chat-user-options" hidden>
            {users.map((user) => {
              const roles = [...new Set([user.role, user.primary_role, ...(Array.isArray(user.available_roles) ? user.available_roles : [])].filter(Boolean))]
                .map((role) => role.replaceAll('_', ' '));
              return (
                <button
                  type="button"
                  key={user.id}
                  className={recipientId === user.id ? 'is-selected' : ''}
                  onClick={() => {
                    setRecipientId(user.id);
                    const panel = document.querySelector('.admin-chat-user-options');
                    panel?.setAttribute('hidden', '');
                  }}
                >
                  <b>{user.display_name || user.full_name || user.email}</b>
                  <span>{roles.join(' / ')}</span>
                </button>
              );
            })}
          </div>
        </div>
        <input className="input" value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={120} placeholder="Chat subject (optional)" />
        <button className="btn btn-primary" type="submit" disabled={busy || !recipientId}>Start chat</button>
      </form>
      <div className="admin-chat-layout">
        <aside className="admin-chat-thread-list" aria-label="Existing chats">
          {threads.map((thread) => (
            <button type="button" key={thread.id} className={threadId === thread.id ? 'is-active' : ''} onClick={() => setThreadId(thread.id)}>
              <b>{thread.subject}</b>
              <small>{thread.sender?.display_name || thread.sender?.full_name || thread.sender_role}</small>
            </button>
          ))}
          {!threads.length && <p className="empty">No chats yet.</p>}
        </aside>
        <div className="admin-chat-pane">
          {selectedThread && (
            <header className="admin-chat-pane-header">
              <div><b>{selectedThread.recipient?.display_name || selectedThread.recipient?.full_name || 'Recipient'}</b><small>{selectedThread.subject}</small></div>
              <button type="button" className="btn btn-ghost btn-sm danger-button" onClick={deleteChat} disabled={busy}><Trash2 size={15} />Delete chat</button>
            </header>
          )}
          <div className="admin-chat-messages">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`admin-chat-message${message.sender_id === profile.id ? ' is-own' : ' is-other'}`}
                onPointerDown={(event) => setSwipeStart({ x: event.clientX, y: event.clientY, element: event.currentTarget })}
                onPointerMove={(event) => {
                  if (!swipeStart?.element) return;
                  const horizontal = event.clientX - swipeStart.x;
                  const vertical = event.clientY - swipeStart.y;
                  if (horizontal > 0 && Math.abs(vertical) < 40) {
                    swipeStart.element.style.transform = `translateX(${Math.min(horizontal, 72)}px)`;
                  }
                }}
                onPointerUp={(event) => {
                  if (!swipeStart) return;
                  const horizontal = event.clientX - swipeStart.x;
                  const vertical = event.clientY - swipeStart.y;
                  if (horizontal > 44 && Math.abs(vertical) < 40) setReplyTo(message);
                  if (swipeStart.element) swipeStart.element.style.transform = '';
                  setSwipeStart(null);
                }}
              >
                <p>{message.body}</p>
                <small>{message.sender_role === 'super_admin' ? 'Swint support' : 'User'} · {new Date(message.created_at).toLocaleString('en-NG', { dateStyle: 'short', timeStyle: 'short' })}</small>
              </div>
            ))}
            {!messages.length && threadId && <p className="empty">No messages yet.</p>}
          </div>
          {threadId && (
            <form className="admin-chat-composer" onSubmit={sendMessage}>
              {replyTo && (
                <div className="swint-chat-reply-preview">
                  <div><b>Replying to {replyTo.sender_role === 'super_admin' ? 'Swint support' : 'user'}</b><span>{replyTo.body}</span></div>
                  <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply">×</button>
                </div>
              )}
              <textarea className="input area" rows="2" maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message…" />
              <button type="submit" className="support-send-button" disabled={busy || !draft.trim()} aria-label="Send chat message"><ArrowUp size={19} /></button>
            </form>
          )}
        </div>
      </div>
      {confirmationDialog}
    </section>
  );
}
