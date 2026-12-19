import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatTime } from '../api.js';

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

function RoomStage({ roomId, ctx, onLeave }) {
  const { user, toast } = ctx;
  const [room, setRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [micOn, setMicOn] = useState(false);
  const [speakingPeers, setSpeakingPeers] = useState(0);
  const esRef = useRef(null);
  const myConnRef = useRef(null);
  const localStreamRef = useRef(null);
  const peersRef = useRef(new Map()); // connId -> RTCPeerConnection
  const audioElsRef = useRef(new Map()); // connId -> audio element
  const messagesEndRef = useRef(null);

  const sendSignal = useCallback(async (target, payload) => {
    try {
      await api(`/rooms/${roomId}/signal`, { method: 'POST', body: { target, payload, from: myConnRef.current } });
    } catch {
      /* signaling is best-effort */
    }
  }, [roomId]);

  const cleanupPeer = useCallback((connId) => {
    const pc = peersRef.current.get(connId);
    if (pc) {
      try { pc.close(); } catch { /* ignore */ }
      peersRef.current.delete(connId);
    }
    const el = audioElsRef.current.get(connId);
    if (el) {
      el.pause();
      el.srcObject = null;
      audioElsRef.current.delete(connId);
    }
  }, []);

  const createPeer = useCallback((target, initiator) => {
    cleanupPeer(target);
    const pc = new RTCPeerConnection(ICE);
    peersRef.current.set(target, pc);

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) pc.addTrack(track, localStreamRef.current);
    }
    if (initiator) {
      // receive remote audio too
      pc.ontrack = (event) => {
        let el = audioElsRef.current.get(target);
        if (!el) {
          el = document.createElement('audio');
          el.autoplay = true;
          audioElsRef.current.set(target, el);
          setSpeakingPeers(audioElsRef.current.size);
        }
        el.srcObject = event.streams[0];
      };
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) sendSignal(target, { type: 'candidate', candidate: e.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
        cleanupPeer(target);
        setSpeakingPeers(audioElsRef.current.size);
      }
    };
    if (initiator) {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => sendSignal(target, { type: 'offer', sdp: pc.localDescription.sdp }))
        .catch(() => cleanupPeer(target));
    }
    return pc;
  }, [cleanupPeer, sendSignal]);

  // join + SSE stream
  useEffect(() => {
    let cancelled = false;
    api(`/rooms/${roomId}`)
      .then(({ room: r, messages: list }) => {
        if (cancelled) return;
        setRoom(r);
        setMessages(list);
      })
      .catch((err) => {
        toast(err.message);
        onLeave();
      });
    api(`/rooms/${roomId}/join`, { method: 'POST' }).catch(() => {});

    const es = new EventSource(`/api/rooms/${roomId}/stream`, { withCredentials: true });
    esRef.current = es;
    es.addEventListener('ready', (e) => {
      myConnRef.current = JSON.parse(e.data).connId;
      if (localStreamRef.current) sendSignal('*', { type: 'hello', from: myConnRef.current });
    });
    es.addEventListener('presence', (e) => {
      const data = JSON.parse(e.data);
      setRoom((r) => (r ? { ...r, members: data.members, live: data.live } : r));
    });
    es.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      setMessages((m) => (m.some((x) => x.id === msg.id) ? m : [...m, msg]));
    });
    es.addEventListener('room-ended', () => {
      toast('انتهت الغرفة');
      onLeave();
    });
    es.addEventListener('signal', async (e) => {
      const { from, payload } = JSON.parse(e.data);
      if (!from || !payload) return;
      if (payload.type === 'hello') {
        // existing member initiates offer to newcomer
        const pc = createPeer(from, true);
        void pc;
      } else if (payload.type === 'offer') {
        const pc = createPeer(from, false);
        try {
          await pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal(from, { type: 'answer', sdp: pc.localDescription.sdp });
        } catch {
          cleanupPeer(from);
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

    return () => {
      cancelled = true;
      es.close();
      api(`/rooms/${roomId}/leave`, { method: 'POST' }).catch(() => {});
      for (const connId of [...peersRef.current.keys()]) cleanupPeer(connId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const toggleMic = async () => {
    if (micOn) {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      for (const connId of [...peersRef.current.keys()]) cleanupPeer(connId);
      setSpeakingPeers(0);
      setMicOn(false);
      toast('تم إيقاف الميكروفون');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('المتصفح لا يدعم الميكروفون');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      setMicOn(true);
      toast('أنت تتحدث الآن 🎙️');
      // announce presence to existing peers so they connect to us
      sendSignal('*', { type: 'hello', from: myConnRef.current });
    } catch {
      toast('لم يتم السماح باستخدام الميكروفون');
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      await api(`/rooms/${roomId}/messages`, { method: 'POST', body: { text } });
      setText('');
    } catch (err) {
      toast(err.message);
    }
  };

  const leave = async () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    onLeave();
  };

  return (
    <div className="card room-stage">
      <div className="row between wrap" style={{ marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0 }}>{room?.title || '...'}</h3>
          <div className="muted">{room?.topic}</div>
        </div>
        <div className="row">
          <span className="tag ok">🟢 {room?.live || 0} متصل الآن</span>
          {room?.owner?.id === user?.id && <span className="tag">المضيف</span>}
          <button className="btn small" onClick={leave}>خروج</button>
        </div>
      </div>

      <div className="room-members">
        {(room?.members || []).map((m) => (
          <div key={m.id} className="member-chip">
            <div className="avatar sm" style={{ background: m.color }}>{m.name?.[0] || '؟'}</div>
            {m.name}
          </div>
        ))}
      </div>

      <div className="row between" style={{ margin: '12px 0' }}>
        <button className={`btn ${micOn ? 'danger' : 'primary'}`} onClick={toggleMic}>
          {micOn ? '🎙️ إيقاف الميكروفون' : '🎤 تحدث في الغرفة'}
        </button>
        {micOn && <span className="muted">الصوت يبث مباشرة عبر WebRTC إلى الموجودين (الذين فعّلوا الميكروفون أيضًا)</span>}
        {!micOn && speakingPeers > 0 && <span className="tag ok">🔊 تسمع {speakingPeers} متحدث</span>}
      </div>

      <div className="chat-box">
        {messages.length === 0 && <div className="muted" style={{ textAlign: 'center', padding: 12 }}>لا توجد رسائل بعد — ابدأ الحديث!</div>}
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.user?.id === user?.id ? 'mine' : ''}`}>
            <div className="avatar sm" style={{ background: m.user?.color || '#94a3b8' }}>{m.user?.name?.[0] || '؟'}</div>
            <div>
              <b>{m.user?.name}</b> <span className="muted">{formatTime(m.at)}</span>
              <p>{m.text}</p>
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>
      <form className="row" onSubmit={sendMessage} style={{ marginTop: 10 }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالة للغرفة..." />
        <button className="btn primary" disabled={!text.trim()}>إرسال</button>
      </form>
    </div>
  );
}

export default function Rooms({ ctx }) {
  const { user, requireLogin, toast } = ctx;
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(null);
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const { rooms: list } = await api('/rooms');
      setRooms(list);
    } catch (err) {
      toast(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const createRoom = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    if (title.trim().length < 2) return;
    try {
      const { room } = await api('/rooms', { method: 'POST', body: { title, topic } });
      setRooms((p) => [room, ...p]);
      setTitle('');
      setTopic('');
      setCreating(false);
      setActive(room.id);
      toast('تم إنشاء الغرفة الصوتية 🎙️');
    } catch (err) {
      toast(err.message);
    }
  };

  const removeRoom = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('حذف هذه الغرفة؟')) return;
    try {
      await api(`/rooms/${id}`, { method: 'DELETE' });
      setRooms((p) => p.filter((r) => r.id !== id));
      toast('تم حذف الغرفة');
    } catch (err) {
      toast(err.message);
    }
  };

  if (active) {
    return (
      <div>
        <div className="page-head"><button className="btn small" onClick={() => { setActive(null); load(); }}>← كل الغرف</button></div>
        <RoomStage roomId={active} ctx={ctx} onLeave={() => { setActive(null); load(); }} />
      </div>
    );
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>غرف صوتية</h2>
          <p>ادخل غرفة، تحدث بصوتك الحقيقي مع الموجودين، ودردش في الوقت نفسه</p>
        </div>
        <button className="btn primary" onClick={() => (requireLogin() ? setCreating(!creating) : null)}>＋ غرفة جديدة</button>
      </div>

      {creating && (
        <form className="card" style={{ marginBottom: 16 }} onSubmit={createRoom}>
          <div className="row wrap">
            <input className="input" style={{ flex: 1, minWidth: 200 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الغرفة" maxLength={80} />
            <input className="input" style={{ flex: 1, minWidth: 200 }} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="موضوع الغرفة (اختياري)" maxLength={160} />
            <button className="btn primary" disabled={title.trim().length < 2}>إنشاء</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="empty">⏳ جارٍ التحميل...</div>
      ) : rooms.length === 0 ? (
        <div className="empty"><div className="big">🎙️</div>لا توجد غرف بعد — أنشئ أول غرفة صوتية!</div>
      ) : (
        <div className="grid cols-2">
          {rooms.map((r) => (
            <div key={r.id} className="card room-card" onClick={() => (requireLogin() ? setActive(r.id) : null)} role="button">
              <div className="row between" style={{ marginBottom: 8 }}>
                <div className="row">
                  <div className="avatar lg" style={{ background: `linear-gradient(135deg, ${r.owner?.color || '#7c3aed'}, #06b6d4)` }}>🎙️</div>
                  <div>
                    <b>{r.title}</b>
                    <div className="muted">بإدارة {r.owner?.name}</div>
                  </div>
                </div>
                <div className="row">
                  <span className="tag ok">🟢 {r.live || 0}</span>
                  {(r.owner?.id === user?.id || ctx.adminAuthed) && (
                    <button className="btn ghost small" onClick={(e) => removeRoom(r.id, e)}>🗑️</button>
                  )}
                </div>
              </div>
              {r.topic && <p className="muted" style={{ margin: 0 }}>{r.topic}</p>}
              <div className="row" style={{ marginTop: 10 }}>
                <div className="stack-avatars">
                  {(r.members || []).slice(0, 5).map((m) => (
                    <div key={m.id} className="avatar sm" style={{ background: m.color }} title={m.name}>{m.name?.[0] || '؟'}</div>
                  ))}
                </div>
                <span className="muted">{r.memberCount} عضو</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
