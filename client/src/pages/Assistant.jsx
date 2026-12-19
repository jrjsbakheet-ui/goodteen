import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

export default function Assistant({ ctx }) {
  const { user, requireLogin, toast, status } = ctx;
  const ai = status?.ai;
  const [messages, setMessages] = useState([{ role: 'assistant', content: 'مرحبًا! أنا مساعد GoodTeen الذكي 🤖 اسألني عن أي شيء: الرياضيات، البرمجة، اللغات، الأفكار، أو مصادر تعليمية مفيدة.' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [setupInfo, setSetupInfo] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const send = async (e) => {
    e.preventDefault();
    if (!input.trim() || busy) return;
    if (!requireLogin()) return;
    const prompt = input.trim();
    setInput('');
    const next = [...messages, { role: 'user', content: prompt }];
    setMessages(next);
    setBusy(true);
    try {
      const { reply } = await api('/ai/chat', {
        method: 'POST',
        body: { prompt, messages: next.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => ({ role: m.role, content: m.content })) },
      });
      setMessages((m) => [...m, { role: 'assistant', content: reply }]);
    } catch (err) {
      if (err.data?.error === 'not_configured') {
        setSetupInfo(err.data);
        setMessages((m) => [...m, { role: 'assistant', content: '⚠️ المساعد الذكي غير مفعّل بعد على هذا الخادم. أضف OPENAI_API_KEY في إعدادات البيئة لتشغيل الذكاء الاصطناعي الحقيقي.' }]);
      } else {
        toast(err.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>المساعد الذكي</h2>
          <p>ذكاء اصطناعي حقيقي يرد عليك ويشرح لك أي شيء</p>
        </div>
        <span className={`tag ${ai?.configured ? 'ok' : 'warn'}`}>{ai?.configured ? '● متصل وجاهز' : 'مفتاح API غير مضاف'}</span>
      </div>

      {!ai?.configured && (
        <div className="notice warn" style={{ marginBottom: 14 }}>
          <b>تشغيل المساعد:</b> أضف متغير البيئة <code>OPENAI_API_KEY</code> من Settings → Environment variables (ويمكن تغيير الموديل عبر <code>AI_MODEL</code>).
          {setupInfo?.requiredEnv?.length ? <> المطلوب: <code>{setupInfo.requiredEnv.join(', ')}</code></> : <> المطلوب: <code>OPENAI_API_KEY</code></>}
        </div>
      )}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', minHeight: 420 }}>
        <div className="chat-box" style={{ flex: 1 }}>
          {messages.map((m, i) => (
            <div key={i} className={`chat-msg ${m.role === 'user' ? 'mine' : ''}`}>
              <div className="avatar sm" style={{ background: m.role === 'user' ? (user?.color || '#7c3aed') : '#06b6d4' }}>{m.role === 'user' ? (user?.name?.[0] || '؟') : '🤖'}</div>
              <div><p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p></div>
            </div>
          ))}
          {busy && <div className="chat-msg"><div className="avatar sm" style={{ background: '#06b6d4' }}>🤖</div><div className="muted">يكتب...</div></div>}
          <div ref={endRef} />
        </div>
        <form className="row" onSubmit={send} style={{ marginTop: 10 }}>
          <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="اسأل أي شيء..." disabled={busy} />
          <button className="btn primary" disabled={!input.trim() || busy}>إرسال</button>
        </form>
      </div>
    </div>
  );
}
