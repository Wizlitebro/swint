import { useCallback, useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { sb } from '../supabase';
import { useAuth } from '../auth.jsx';

export default function UserChats() {
  const { profile } = useAuth();
  const [threads, setThreads] = useState([]);
  const [threadId, setThreadId] = useState('');
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadThreads = useCallback(async () => {
    const { data, error: loadError } = await sb
      .from('support_requests')
      .select('id,subject,status,created_at,sender_id,recipient_id,sender_role')
      .or(`recipient_id.eq.${profile.id},sender_id.eq.${profile.id}`)
      .not('recipient_id', 'is', null)
      .order('created_at', { ascending: false });
    if (loadError) setError(loadError.message);
    else setThreads(data || []);
  }, [profile.id]);

  useEffect(() => {
    loadThreads();
    const threadChannel = sb
      .channel(`user-chat-threads:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_requests' }, loadThreads)
      .subscribe();
    return () => { sb.removeChannel(threadChannel); };
  }, [loadThreads, profile.id]);

  useEffect(() => {
    if (!threadId) return undefined;
    let active = true;
    const loadMessages = async () => {
      const { data, error: messageError } = await sb
        .from('support_messages')
        .select('id,sender_id,sender_role,body,created_at')
        .eq('support_request_id', threadId)
        .order('created_at', { ascending: true });
      if (!active) return;
      if (messageError) setError(messageError.message);
      else setMessages(data || []);
    };
    loadMessages();
    const messageChannel = sb
      .channel(`user-chat:${threadId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages', filter: `support_request_id=eq.${threadId}` }, loadMessages)
      .subscribe();
    return () => { active = false; sb.removeChannel(messageChannel); };
  }, [threadId]);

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
        sender_role: profile.role,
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

  return (
    <section className="user-chats">
      <header className="portal-chat-heading">
        <div><span className="institution-admin-eyebrow">DIRECT CONVERSATIONS</span><h2>Chats</h2></div>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="user-chat-layout">
        <aside className="user-chat-thread-list" aria-label="Chat conversations">
          {threads.map((thread) => (
            <button type="button" key={thread.id} className={threadId === thread.id ? 'is-active' : ''} onClick={() => setThreadId(thread.id)}>
              <b>{thread.subject}</b>
              <small>Swint' Super Admin</small>
            </button>
          ))}
          {!threads.length && <p className="empty">No direct chats yet. The Super Admin can start one for you.</p>}
        </aside>
        <div className="user-chat-pane">
          <header className="user-chat-pane-header">
            <b>{threads.find((thread) => thread.id === threadId)?.subject || 'Select a chat'}</b>
            <small>Swint' Super Admin</small>
          </header>
          <div className="user-chat-messages">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`user-chat-message${message.sender_id === profile.id ? ' is-own' : ' is-other'}`}
                onPointerDown={(event) => event.currentTarget.dataset.swipeX = String(event.clientX)}
                onPointerUp={(event) => {
                  const start = Number(event.currentTarget.dataset.swipeX || event.clientX);
                  if (event.clientX - start > 44) setReplyTo(message);
                  event.currentTarget.style.transform = '';
                }}
                onPointerMove={(event) => {
                  if (!event.currentTarget.dataset.swipeX) return;
                  const start = Number(event.currentTarget.dataset.swipeX);
                  const distance = event.clientX - start;
                  if (distance > 0) event.currentTarget.style.transform = `translateX(${Math.min(distance, 72)}px)`;
                }}
              >
                <p>{message.body}</p>
                <small>{message.sender_role === 'super_admin' ? 'Swint Super Admin' : 'You'} · {new Date(message.created_at).toLocaleString('en-NG', { dateStyle: 'short', timeStyle: 'short' })}</small>
              </div>
            ))}
            {!messages.length && threadId && <p className="empty">No messages yet.</p>}
          </div>
          {threadId && (
            <form className="user-chat-composer" onSubmit={sendMessage}>
              {replyTo && (
                <div className="swint-chat-reply-preview">
                  <div><b>Replying to {replyTo.sender_role === 'super_admin' ? 'Swint Super Admin' : 'your message'}</b><span>{replyTo.body}</span></div>
                  <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply">×</button>
                </div>
              )}
              <textarea className="input area" rows="2" maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message…" />
              <button type="submit" className="support-send-button" disabled={busy || !draft.trim()} aria-label="Send chat message"><ArrowUp size={19} /></button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
