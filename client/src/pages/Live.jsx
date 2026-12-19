import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatTime } from '../api.js';

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

function LiveStage({ liveId, ctx, onLeave }) {
  const { user, adminAuthed, toast } = ctx;
  const [live, setLive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [viewers, setViewers] = useState(0);
  const [isHost, setIsHost] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [remoteActive, setRemoteActive] = useState(false);

  const esRef = useRef(null);
  const myConnRef = useRef(null);
  const localStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const peersRef = useRef(new Map());
  const viewerIdsRef = useRef([]);
  const chatEndRef = useRef(null);

  const sendSignal = useCallback(async (target, payload) => {
    try {
      await api(`/lives/${liveId}/signal`, { method: 'POST', body: { target, payload, from: myConnRef.current } });
    } catch {
      /* best effort */
    }
  }, [liveId]);

  const closePeer = useCallback((id) => {
    const pc = peersRef.current.get(id);
    if (pc) {
      try { pc.close(); } catch { /* ignore */ }
      peersRef.current.delete(id);
    }
  }, []);

  const offerToViewer = useCallback(async (viewerConnId) => {
    if (!localStreamRef.current) return;
    closePeer(viewerConnId);
    const pc = new RTCPeerConnection(ICE);
    peersRef.current.set(viewerConnId, pc);
    for (const track of localStreamRef.current.getTracks()) pc.addTrack(track, localStreamRef.current);
    pc.onicecandidate = (e) => {
      if (e.candidate) sendSignal(viewerConnId, { type: 'candidate', candidate: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState)) closePeer(viewerConnId);
    };
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal(viewerConnId, { type: 'offer', sdp: pc.localDescription.sdp });
    } catch {
      closePeer(viewerConnId);
    }
  }, [closePeer, sendSignal]);

  // initial load + SSE
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { live: l, messages: list } = await api(`/lives/${liveId}`);
        if (cancelled) return;
        setLive(l);
        setMessages(list);
        const host = (user && l.host?.id === user.id) || adminAuthed;
        setIsHost(Boolean(host));
        const es = new EventSource(`/api/lives/${liveId}/stream${host ? '?role=host' : ''}`, { withCredentials: true });
        esRef.current = es;
        es.addEventListener('ready', (e) => {
          const data = JSON.parse(e.data);
          myConnRef.current = data.connId;
          setViewers(data.viewers || 0);
        });
        es.addEventListener('viewers', (e) => setViewers(JSON.parse(e.data).viewers || 0));
        es.addEventListener('viewer-joined', (e) => {
          const data = JSON.parse(e.data);
          if (data.connId && !viewerIdsRef.current.includes(data.connId)) viewerIdsRef.current.push(data.connId);
          if (localStreamRef.current) offerToViewer(data.connId);
        });
        es.addEventListener('chat', (e) => {
          const msg = JSON.parse(e.data);
          setMessages((m) => (m.some((x) => x.id === msg.id) ? m : [...m, msg]));
        });
        es.addEventListener('live-started', (e) => {
          setLive(JSON.parse(e.data));
          setWaiting(true);
        });
        es.addEventListener('live-ended', () => {
          setLive((prev) => (prev ? { ...prev, active: false } : prev));
          setRemoteActive(false);
          for (const id of [...peersRef.current.keys()]) closePeer(id);
          setWaiting(false);
        });
        es.addEventListener('signal', async (e) => {
          const { from, payload } = JSON.parse(e.data);
          if (!from || !payload) return;
          if (payload.type === 'offer') {
            // viewer receives offer from host
            closePeer(from);
            const pc = new RTCPeerConnection(ICE);
            peersRef.current.set(from, pc);
            pc.ontrack = (event) => {
              setRemoteActive(true);
              setWaiting(false);
              if (remoteVideoRef.current) {
                remoteVideoRef.current.srcObject = event.streams[0];
                remoteVideoRef.current.play().catch(() => {});
              }
            };
            pc.onicecandidate = (ev) => {
              if (ev.candidate) sendSignal(from, { type: 'candidate', candidate: ev.candidate });
            };
            try {
              await pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await sendSignal(from, { type: 'answer', sdp: pc.localDescription.sdp });
            } catch {
              closePeer(from);
            }
          } else if (payload.type === 'answer') {
            const pc = peersRef.current.get(from);
            if (pc) {
              try { await pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp }); } catch { /* ignore */ }
            }
          } else if (payload.type === 'candidate') {
            const pc = peersRef.current.get(from);
            if (pc) {
              try { await pc.addIceCandidate(payload.candidate); } catch { /* ignore */ }
            }
          }
        });
      } catch (err) {
        toast(err.message);
        onLeave();
      }
    })();

    return () => {
      cancelled = true;
      esRef.current?.close();
      for (const id of [...peersRef.current.keys()]) closePeer(id);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const startBroadcast = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('المتصفح لا يدعم الكاميرا');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.muted = true;
        localVideoRef.current.play().catch(() => {});
      }
      const { live: updated } = await api(`/lives/${liveId}/start`, { method: 'POST' });
      setLive(updated);
      setBroadcasting(true);
      toast('أنت على الهواء مباشرة 🔴');
      for (const vid of viewerIdsRef.current) await offerToViewer(vid);
      // small delay then retry connected viewers in case some joined while starting
      setTimeout(() => {
        for (const vid of viewerIdsRef.current) {
          const pc = peersRef.current.get(vid);
          if (!pc || ['new', 'failed', 'closed'].includes(pc.connectionState)) offerToViewer(vid).catch(() => {});
        }
      }, 1500);
    } catch (err) {
      toast(err?.name === 'NotAllowedError' ? 'لم يتم السماح بالكاميرا/الميكروفون' : 'تعذّر بدء الكاميرا');
    }
  };

  const endBroadcast = async () => {
    try {
      await api(`/lives/${liveId}/end`, { method: 'POST' });
    } catch (err) {
      toast(err.message);
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    for (const id of [...peersRef.current.keys()]) closePeer(id);
    setBroadcasting(false);
    setLive((prev) => (prev ? { ...prev, active: false } : prev));
  };

  const sendChat = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await api(`/lives/${liveId}/chat`, { method: 'POST', body: { text } });
      setText('');
    } catch (err) {
      toast(err.message);
    }
  };

  const active = Boolean(live?.active);

  return (
    <div className="card">
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>
            {active && <span className="live-dot" />}
            {live?.title || '...'}
          </h3>
          <div className="muted">المضيف: {live?.host?.name} · {viewers} مشاهد</div>
        </div>
        <div className="row">
          {isHost && !broadcasting && (
            <button className="btn primary" onClick={startBroadcast}>🔴 بدء البث المباشر</button>
          )}
          {isHost && broadcasting && (
            <button className="btn danger" onClick={endBroadcast}>⏹ إنهاء البث</button>
          )}
          <button className="btn small" onClick={onLeave}>خروج</button>
        </div>
      </div>

      <div className="live-stage">
        {isHost ? (
          <video ref={localVideoRef} className="live-video" playsInline muted autoPlay />
        ) : null}
        {!isHost && (
          <video ref={remoteVideoRef} className="live-video" playsInline autoPlay controls={remoteActive} />
        )}
        {!broadcasting && !remoteActive && (
          <div className="live-placeholder">
            <div className="big">{active ? '⏳' : '🔴'}</div>
            {isHost
              ? 'اضغط «بدء البث المباشر» لتشغيل الكاميرا والميكروفون ومشاركة البث مع المشاهدين'
              : active
                ? (waiting || active ? 'جارٍ الاتصال ببث المضيف...' : 'البث لم يبدأ بعد')
                : 'هذا البث غير نشط حاليًا — انتظر بدء المضيف'}
          </div>
        )}
        {isHost && broadcasting && <span className="live-badge">مباشر الآن</span>}
      </div>

      {!isHost && active && remoteActive && (
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn small primary" onClick={() => remoteVideoRef.current?.play().catch(() => {})}>🔊 تشغيل الصوت</button>
          <span className="muted">إن لم يظهر الفيديو فورًا انتظر لحظات للاتصال</span>
        </div>
      )}

      <div className="chat-box" style={{ marginTop: 12 }}>
        {messages.length === 0 && <div className="muted" style={{ textAlign: 'center', padding: 12 }}>لا توجد تعليقات — اكتب أول تعليق على البث!</div>}
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.user?.id === user?.id ? 'mine' : ''}`}>
            <div className="avatar sm" style={{ background: m.user?.color || '#94a3b8' }}>{m.user?.name?.[0] || '؟'}</div>
            <div>
              <b>{m.user?.name}</b> <span className="muted">{formatTime(m.at)}</span>
              <p>{m.text}</p>
            </div>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>
      <form className="row" onSubmit={sendChat} style={{ marginTop: 10 }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب تعليقًا على البث..." />
        <button className="btn primary" disabled={!text.trim()}>إرسال</button>
      </form>
    </div>
  );
}

export default function Live({ ctx }) {
  const { user, requireLogin, toast, adminAuthed } = ctx;
  const [lives, setLives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(null);
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const { lives: list } = await api('/lives');
      setLives(list);
    } catch (err) {
      toast(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const create = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    if (title.trim().length < 2) return;
    try {
      const { live } = await api('/lives', { method: 'POST', body: { title } });
      setLives((p) => [live, ...p]);
      setTitle('');
      setCreating(false);
      setActive(live.id);
    } catch (err) {
      toast(err.message);
    }
  };

  const remove = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('حذف هذا البث؟')) return;
    try {
      await api(`/lives/${id}`, { method: 'DELETE' });
      setLives((p) => p.filter((l) => l.id !== id));
      toast('تم الحذف');
    } catch (err) {
      toast(err.message);
    }
  };

  if (active) {
    return (
      <div>
        <div className="page-head"><button className="btn small" onClick={() => { setActive(null); load(); }}>← كل البثوث</button></div>
        <LiveStage liveId={active} ctx={ctx} onLeave={() => { setActive(null); load(); }} />
      </div>
    );
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>بث مباشر</h2>
          <p>ابدأ بثًا مباشرًا من كاميرتك وتفاعل مع المشاهدين بتعليقات لحظية</p>
        </div>
        <button className="btn primary" onClick={() => (requireLogin() ? setCreating(!creating) : null)}>＋ بث جديد</button>
      </div>

      {creating && (
        <form className="card" style={{ marginBottom: 16 }} onSubmit={create}>
          <div className="row wrap">
            <input className="input" style={{ flex: 1, minWidth: 220 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان البث المباشر" maxLength={100} />
            <button className="btn primary" disabled={title.trim().length < 2}>إنشاء غرفة بث</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="empty">⏳ جارٍ التحميل...</div>
      ) : lives.length === 0 ? (
        <div className="empty"><div className="big">🔴</div>لا توجد بثوث بعد — أنشئ أول بث!</div>
      ) : (
        <div className="grid cols-2">
          {lives.map((l) => (
            <div key={l.id} className="card live-card" onClick={() => (requireLogin() ? setActive(l.id) : null)} role="button">
              <div className="row between">
                <div className="row">
                  <div className="avatar lg" style={{ background: `linear-gradient(135deg, ${l.host?.color || '#7c3aed'}, #ec4899)` }}>📺</div>
                  <div>
                    <b>{l.title}</b>
                    <div className="muted">المضيف: {l.host?.name}</div>
                  </div>
                </div>
                <div className="row">
                  {l.active ? <span className="tag live">● مباشر</span> : <span className="tag">غير نشط</span>}
                  <span className="tag">👁️ {l.viewers || 0}</span>
                  {(l.host?.id === user?.id || adminAuthed) && (
                    <button className="btn ghost small" onClick={(e) => remove(l.id, e)}>🗑️</button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
