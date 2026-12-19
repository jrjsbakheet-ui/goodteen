import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatTime } from '../api.js';

export default function Chat({ ctx }) {
  const { user, requireLogin, toast } = ctx;
  const [convs, setConvs] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const endRef = useRef(null);
  const activeRef = useRef(null);
  activeRef.current = activeId;

  const loadConvs = useCallback(async () => {
    if (!user) return;
    try {
      const { conversations } = await api('/chat/conversations');
      setConvs(conversations);
      setConvs((prev) => prev);
    } catch (err) {
      toast(err.message);
    }
  }, [user, toast]);

  useEffect(() => { loadConvs(); }, [loadConvs]);

  // global realtime stream
  useEffect(() => {
    if (!user) return undefined;
    const es = new EventSource('/api/chat/stream', { withCredentials: true });
    es.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.conversationId === activeRef.current) {
        setMessages((m) => (m.some((x) => x.id === msg.id) ? m : [...m, { ...msg, mine: msg.userId === user.id }]));
      }
      setConvs((prev) => {
        const found = prev.find((c) => c.id === msg.conversationId);
        if (!found) {
          loadConvs();
          return prev;
        }
        const updated = prev
          .map((c) =>
            c.id === msg.conversationId
              ? { ...c, lastMessage: { text: msg.text, at: msg.at, mine: msg.userId === user.id }, updatedAt: msg.at }
              : c,
          )
          .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        return updated;
      });
    });
    es.onerror = () => { /* EventSource reconnects automatically */ };
    return () => es.close();
  }, [user, loadConvs]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const openConv = async (id) => {
    setActiveId(id);
    setMessages([]);
    try {
      const { messages: list } = await api(`/chat/conversations/${id}`);
      setMessages(list);
    } catch (err) {
      toast(err.message);
    }
  };

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || !activeId) return;
    const body = text;
    setText('');
    try {
      const { message } = await api(`/chat/conversations/${activeId}/messages`, { method: 'POST', body: { text: body } });
      setMessages((m) => (m.some((x) => x.id === message.id) ? m : [...m, message]));
    } catch (err) {
      toast(err.message);
      setText(body);
    }
  };

  const doSearch = async (e) => {
    e?.preventDefault();
    setSearching(true);
    try {
      const { users: list } = await api(`/chat/users?q=${encodeURIComponent(search)}`);
      setResults(list);
    } catch (err) {
      toast(err.message);
    } finally {
      setSearching(false);
    }
  };

  const startConversation = async (peer) => {
    try {
      const { conversation } = await api('/chat/conversations', { method: 'POST', body: { userId: peer.id } });
      setConvs((prev) => {
        const exists = prev.find((c) => c.id === conversation.id);
        return exists ? prev : [conversation, ...prev];
      });
      setResults([]);
      setSearch('');
      openConv(conversation.id);
    } catch (err) {
      toast(err.message);
    }
  };

  if (!user) {
    return (
      <div className="empty">
        <div className="big">💬</div>
        <p>سجّل الدخول لبدء محادثات فورية مع أصدقائك</p>
        <button className="btn primary" onClick={() => requireLogin()}>تسجيل الدخول</button>
      </div>
    );
  }

  const activeConv = convs.find((c) => c.id === activeId);

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>الرسائل</h2>
          <p>محادثات فورية تصل لحظيًا لأصدقائك</p>
        </div>
      </div>

      <div className="chat-layout">
        <aside className="card chat-side">
          <form className="row" onSubmit={doSearch} style={{ marginBottom: 10 }}>
            <input className="input" placeholder="ابحث عن أصدقاء..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <button className="btn small primary" disabled={searching}>🔍</button>
          </form>
          {results.length > 0 && (
            <div className="search-results">
              {results.map((r) => (
                <div key={r.id} className="conv-item" onClick={() => startConversation(r)} role="button">
                  <div className="avatar sm" style={{ background: r.color }}>{r.name?.[0] || '؟'}</div>
                  <div>
                    <b>{r.name}</b>
                    <div className="muted" dir="ltr">@{r.username}</div>
                  </div>
                  <span className="btn small primary" style={{ marginInlineStart: 'auto' }}>مراسلة</span>
                </div>
              ))}
            </div>
          )}
          <div className="convs">
            {convs.length === 0 && <div className="muted" style={{ padding: 10, textAlign: 'center' }}>لا توجد محادثات بعد — ابحث عن صديق وابدأ!</div>}
            {convs.map((c) => (
              <div key={c.id} className={`conv-item ${c.id === activeId ? 'active' : ''}`} onClick={() => openConv(c.id)} role="button">
                <div className="avatar sm" style={{ background: c.peer?.color || '#7c3aed' }}>{c.peer?.name?.[0] || '؟'}</div>
                <div style={{ minWidth: 0 }}>
                  <b>{c.peer?.name || 'مستخدم'}</b>
                  <div className="muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 180 }}>
                    {c.lastMessage ? `${c.lastMessage.mine ? 'أنت: ' : ''}${c.lastMessage.text}` : 'ابدأ المحادثة'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </aside>

        <section className="card chat-main">
          {!activeConv ? (
            <div className="empty"><div className="big">💬</div>اختر محادثة أو ابحث عن صديق لبدء واحدة</div>
          ) : (
            <>
              <div className="row" style={{ paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
                <div className="avatar sm" style={{ background: activeConv.peer?.color || '#7c3aed' }}>{activeConv.peer?.name?.[0] || '؟'}</div>
                <b>{activeConv.peer?.name}</b>
                <span className="muted" dir="ltr">@{activeConv.peer?.username}</span>
              </div>
              <div className="chat-box" style={{ flex: 1 }}>
                {messages.map((m) => (
                  <div key={m.id} className={`chat-msg ${m.mine ? 'mine' : ''}`}>
                    {!m.mine && <div className="avatar sm" style={{ background: activeConv.peer?.color || '#94a3b8' }}>{activeConv.peer?.name?.[0] || '؟'}</div>}
                    <div>
                      <span className="muted">{formatTime(m.at)}</span>
                      <p>{m.text}</p>
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              <form className="row" onSubmit={send} style={{ marginTop: 10 }}>
                <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالتك..." />
                <button className="btn primary" disabled={!text.trim()}>إرسال</button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
