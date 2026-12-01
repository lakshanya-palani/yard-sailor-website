import { AccountLayout } from '../components/layout/AccountLayout';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusMessage } from '../components/ui/StatusMessage';
import { FormAlert } from '../components/ui/FormAlert';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useCart } from '../context/CartContext';
import { commerceError, rpc } from '../lib/commerce';
import { loadMessagePage } from '../lib/messageHistory';
import './Commerce.css';

import { formatMessageTime as time } from '../lib/format';
import { Avatar } from '../components/ui/Avatar';
import { Field } from '../components/ui/Field';
import { TextArea } from '../components/ui/TextArea';

function InboxLoading() {
  return (
    <div aria-hidden="true">
      {[0, 1, 2].map(index => (
        <div className="dm-conversation dm-conversation--loading" key={index}>
          <Skeleton className="dm-skeleton-avatar" width={38} height={38} radius="50%" />
          <div className="dm-conversation-copy">
            <Skeleton width="54%" height={16} />
            <Skeleton width="83%" height={14} />
            <Skeleton width="35%" height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

function HistoryLoading() {
  return (
    <div aria-hidden="true">
      {[false, true, false].map((mine, index) => (
        <div className={`dm-message dm-message--loading${mine ? ' mine' : ''}`} key={index}>
          <Skeleton width="38%" height={12} />
          <Skeleton height={16} />
          <Skeleton width="32%" height={12} />
        </div>
      ))}
    </div>
  );
}

function ThreadLoading() {
  return (
    <div className="dm-thread-loading" aria-hidden="true">
      <div className="dm-header">
        <Skeleton className="dm-skeleton-avatar" width={38} height={38} radius="50%" />
        <Skeleton width="min(60%, 180px)" height={24} />
      </div>
      <div className="dm-product">
        <Skeleton className="dm-skeleton-avatar" width={44} height={44} />
        <Skeleton width="min(65%, 180px)" height={16} />
      </div>
      <div className="dm-history"><HistoryLoading /></div>
      <div className="dm-compose">
        <Skeleton width="min(60%, 160px)" height={16} />
        <Skeleton height={96} />
        <Skeleton className="commerce-skeleton-action" width={90} />
      </div>
    </div>
  );
}

export default function Messages() {
  const { userId } = useCart();
  const [params] = useSearchParams();
  return <MessagesForUser key={`${userId ?? 'signed-out'}:${params.get('conversation') ?? ''}`} userId={userId} />;
}
function MessagesForUser({ userId }) {
  const [params, setParams] = useSearchParams();
  const activeId = params.get('conversation');
  const [conversations, setConversations] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(Boolean(activeId));
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [hasOlder, setHasOlder] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [olderError, setOlderError] = useState('');
  const mounted = useRef(false);
  const listRequest = useRef(0);
  const historyRequest = useRef(0);
  const messageRows = useRef([]);
  const olderBusy = useRef(false);
  const pendingSend = useRef(null);
  const sendingRef = useRef(false);
  const viewport = useRef(null);
  const composer = useRef(null);
  const earlierButton = useRef(null);
  const earlierAnchor = useRef(null);
  const followLatest = useRef(true);
  const markThrough = useRef(null);
  const selected = conversations.find(c => c.id === activeId);
  const selectedId = selected?.id;

  useLayoutEffect(() => {
    const listGeneration = listRequest;
    const historyGeneration = historyRequest;
    mounted.current = true;
    return () => { mounted.current = false; listGeneration.current++; historyGeneration.current++; };
  }, []);

  const loadList = useCallback(async () => {
    if (!mounted.current || !userId) return;
    const request = ++listRequest.current;
    try {
      const data = await rpc('list_product_conversations');
      if (mounted.current && request === listRequest.current) { setConversations(data || []); setError(''); }
    } catch(e) { if (mounted.current && request === listRequest.current) setError(commerceError(e)); }
    finally { if (mounted.current && request === listRequest.current) setLoading(false); }
  }, [userId]);
  const loadHistory = useCallback(async () => {
    if (!mounted.current || !activeId || !userId) return;
    const request = ++historyRequest.current;
    let after = messageRows.current.at(-1);
    const isCurrent = () => mounted.current && request === historyRequest.current;
    try {
      const latest = await loadMessagePage(supabase, activeId);
      if (!isCurrent()) return;
      if (!after) {
        setHasOlder(latest.hasMore);
        messageRows.current = latest.rows;
        setHistory(latest.rows);
      } else if (latest.rows.some(row => row.id === after.id)) {
        // Re-read one overlapping page so that a slightly older message that
        // commits after the most recent one still appears in the right place.
        const recentIds = new Set(latest.rows.map(row => row.id));
        const previous = messageRows.current.filter(row => !recentIds.has(row.id));
        if (previous.length + latest.rows.length !== messageRows.current.length) {
          messageRows.current = [...previous, ...latest.rows];
          setHistory(messageRows.current);
        }
      } else if (latest.rows.length) {
        // More than one page may have arrived while the tab was in the background.
        let hasMore;
        do {
          const page = await loadMessagePage(supabase, activeId, { after });
          if (!isCurrent()) return;
          if (page.rows.length) {
            messageRows.current = [...messageRows.current, ...page.rows];
            setHistory(messageRows.current);
            after = page.rows.at(-1);
          }
          hasMore = page.hasMore;
        } while (hasMore);
      }
      setHistoryError('');
      setHistoryLoading(false);
      const last = messageRows.current.at(-1);
      if (last && followLatest.current && document.visibilityState === 'visible' && document.hasFocus() && markThrough.current !== last.id) {
        markThrough.current = last.id;
        try {
          await rpc('mark_product_conversation_read',{p_conversation_id:activeId,p_message_id:last.id});
          if (isCurrent()) void loadList();
        } catch {
          if (markThrough.current === last.id) markThrough.current = null;
        }
      }
    } catch(e) { if (isCurrent()) setHistoryError(commerceError(e)); }
    finally { if (isCurrent()) setHistoryLoading(false); }
  }, [activeId,userId,loadList]);

  async function loadEarlier() {
    const before = messageRows.current[0];
    if (!before || !hasOlder || olderBusy.current) return;
    olderBusy.current = true;
    setOlderLoading(true);
    setOlderError('');
    try {
      const { rows, hasMore } = await loadMessagePage(supabase, activeId, { before });
      if (!mounted.current) return;
      const anchor = viewport.current?.querySelector('.dm-message');
      if (anchor) {
        earlierAnchor.current = {
          element: anchor,
          top: anchor.getBoundingClientRect().top,
          focus: document.activeElement === earlierButton.current,
        };
      }
      setHasOlder(hasMore);
      messageRows.current = [...rows, ...messageRows.current];
      setHistory(messageRows.current);
    } catch (e) {
      if (mounted.current) setOlderError(commerceError(e));
    } finally {
      olderBusy.current = false;
      if (mounted.current) setOlderLoading(false);
    }
  }

  useEffect(() => {
    const generation = listRequest;
    const initial = setTimeout(loadList, 0);
    return () => { generation.current++; clearTimeout(initial); };
  }, [loadList]);
  useEffect(() => {
    const generation = historyRequest;
    const initial = setTimeout(loadHistory, 0);
    return () => { generation.current++; clearTimeout(initial); };
  }, [loadHistory]);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const refresh = () => { if (active && document.visibilityState === 'visible') { loadList(); loadHistory(); } };
    const channel = supabase.channel(`messages-${userId}-${activeId || 'list'}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'conversations'},loadList);
    if (activeId) channel.on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:`conversation_id=eq.${activeId}`},loadHistory);
    channel.subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
    const poll = setInterval(refresh,15000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return () => { active = false; supabase.removeChannel(channel); clearInterval(poll); window.removeEventListener('focus',refresh); document.removeEventListener('visibilitychange',refresh); };
  }, [userId,activeId,loadList,loadHistory]);
  useLayoutEffect(() => {
    const list = viewport.current;
    if (!list) return;
    const anchor = earlierAnchor.current;
    if (anchor) {
      earlierAnchor.current = null;
      list.scrollTop += anchor.element.getBoundingClientRect().top - anchor.top;
      if (anchor.focus) anchor.element.focus({ preventScroll: true });
    } else if (followLatest.current) {
      list.scrollTop = list.scrollHeight;
    }
  }, [history, selectedId]);

  function handleHistoryScroll(event) {
    const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
    followLatest.current = scrollHeight - clientHeight - scrollTop < 48;
  }

  async function send(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = draft.trim();
    if (!body || body.length > 4000 || !selected || sendingRef.current) return;
    sendingRef.current = true; setSending(true); setSendError('');
    const conversation = activeId;
    if (!pendingSend.current || pendingSend.current.body !== body || pendingSend.current.conversation_id !== conversation) {
      pendingSend.current = {id:crypto.randomUUID(),conversation_id:conversation,body};
    }
    const message = pendingSend.current;
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!mounted.current) return;
      const session = data?.session;
      if (sessionError || session?.user?.id !== userId || !session.access_token) {
        setSendError('Sign in again to send this message.');
        return;
      }
      const { error: insertError } = await supabase.from('messages').insert(message)
        .setHeader('Authorization', `Bearer ${session.access_token}`);
      if (insertError && insertError.code !== '23505') throw insertError;
      // UUID retries are idempotent, including an ambiguous network response.
      if (!mounted.current) return;
      setDraft('');
      pendingSend.current = null;
      if (form.contains(document.activeElement)) composer.current?.focus({ preventScroll: true });
      followLatest.current = true;
      void loadHistory();
      void loadList();
    } catch(e) { if (mounted.current) setSendError(commerceError(e)); }
    finally {
      sendingRef.current = false;
      if (mounted.current) setSending(false);
    }
  }
  const inboxOnly = !activeId && !loading && conversations.length === 0;
  const waitingForHistory = selected && historyLoading && history.length === 0;
  return <AccountLayout title="Direct Messages" className="commerce-account">
    {error && conversations.length > 0 && <FormAlert onRetry={loadList}>{error}</FormAlert>}
    {(loading || waitingForHistory) && (
      <p className="sr-only" role="status">{activeId ? 'Loading conversation…' : 'Loading conversations…'}</p>
    )}
    <div className={`dm-layout ${activeId ? 'has-conversation' : ''}${inboxOnly ? ' is-inbox-only' : ''}`}>
      <aside className="dm-list commerce-panel" aria-label="Conversations"><h2>Conversations</h2>
        {loading ? <InboxLoading /> : error && conversations.length === 0 ? (
          <StatusMessage compact kind="error" title="Unable to load conversations." onRetry={loadList} />
        ) : conversations.length === 0 ? (
          <StatusMessage compact title="No messages yet" action={<Button to="/shop" variant="secondary">Browse items</Button>} />
        ) : conversations.map(c => <button type="button" className={`dm-conversation ${activeId === c.id ? 'selected' : ''}`} key={c.id} onClick={() => setParams({conversation:c.id})} aria-current={activeId === c.id ? 'true' : undefined}>
          <Avatar size={38} alt="" src={c.other_avatar} name={c.other_name} /><span className="dm-conversation-copy"><strong>{c.other_name}</strong><span>{c.last_body || `About ${c.product_title || 'a removed listing'}`}</span><time dateTime={c.last_at}>{time(c.last_at)}</time></span>
          {c.product_image && <img className="dm-product-thumb" src={c.product_image} alt="" />}{Number(c.unread_count)>0 && <span className="dm-unread" aria-label={`${c.unread_count} unread messages`}>{c.unread_count}</span>}
        </button>)}
      </aside>
      {!inboxOnly && <section className="dm-active commerce-panel" aria-label="Active conversation">
        <Button variant="secondary" className="dm-back" onClick={() => setParams({})}>← Conversations</Button>
        {!activeId ? <StatusMessage title="Choose a conversation" /> : loading ? <ThreadLoading /> : !selected ? (
          <StatusMessage title={error ? 'Unable to load this conversation.' : 'Conversation unavailable'}
            kind={error ? 'error' : 'empty'} onRetry={loadList} />
        ) : <>
          <header className="dm-header"><Avatar size={38} alt="" src={selected.other_avatar} name={selected.other_name} /><h2>{selected.other_name}</h2></header>
          {selected.product_id ? <Link className="dm-product" to={`/products/${selected.product_id}`}>{selected.product_image && <img src={selected.product_image} alt="" />}<span>{selected.product_title || 'View listing'} ↗</span></Link> : <p className="commerce-muted">This listing has been removed. Your conversation is still available.</p>}
          <div className="dm-history" ref={viewport} onScroll={handleHistoryScroll} role="log" aria-live="polite" aria-relevant="additions" aria-label="Message history" aria-busy={historyLoading || olderLoading} tabIndex={0}>
            {hasOlder && <Button ref={earlierButton} variant="secondary" aria-disabled={olderLoading || undefined} onClick={loadEarlier}>{olderLoading ? 'Loading earlier messages…' : 'Load earlier messages'}</Button>}
            {olderError && <FormAlert>{olderError}</FormAlert>}
            {waitingForHistory ? <HistoryLoading /> : history.length === 0 && !historyError ? <p>Say hello or ask a question about this item.</p> : history.map(m => <article className={`dm-message ${m.sender_id === userId ? 'mine' : ''}`} key={m.id} tabIndex={-1}><span className="dm-sender">{m.sender_id === userId ? 'You' : selected.other_name}</span><p>{m.body}</p><time dateTime={m.created_at}>{time(m.created_at)}</time></article>)}
          </div>
          {historyError && <FormAlert onRetry={loadHistory} retryLabel="Reload history">{historyError}</FormAlert>}
          {sendError && <FormAlert>{sendError} Your draft is still here. Use Send to retry.</FormAlert>}
          <form className="dm-compose" onSubmit={send}><Field label={`Message ${selected.other_name}`} id="message-body" count={draft.length} max={4000}><TextArea ref={composer} id="message-body" value={draft} onChange={event => setDraft(event.target.value)} maxLength={4000} rows={3} readOnly={sending} placeholder="Ask about this item…" /></Field><Button variant="primary" type="submit" disabled={!draft.trim()} aria-disabled={sending || undefined}>{sending ? 'Sending…' : 'Send'}</Button></form>
        </>}
      </section>}
    </div>
  </AccountLayout>;
}
