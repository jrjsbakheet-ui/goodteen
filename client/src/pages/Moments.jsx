import React, { useCallback, useEffect, useState } from 'react';
import { api, formatTime } from '../api.js';

const BGS = [
  'linear-gradient(135deg,#7c3aed,#06b6d4)',
  'linear-gradient(135deg,#f472b6,#8b5cf6)',
  'linear-gradient(135deg,#06b6d4,#22c55e)',
  'linear-gradient(135deg,#f59e0b,#ef4444)',
  'linear-gradient(135deg,#3b82f6,#8b5cf6)',
];

export default function Moments({ ctx }) {
  const { user, requireLogin, toast } = ctx;
  const [moments, setMoments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [bg, setBg] = useState(BGS[0]);
  const [viewer, setViewer] = useState(-1);

  const load = useCallback(async () => {
    try {
      const { moments: list } = await api('/moments');
      setMoments(list);
    } catch (err) {
      toast(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (viewer < 0) return undefined;
    const t = setTimeout(() => {
      setViewer((v) => (v >= 0 && v < moments.length - 1 ? v + 1 : -1));
    }, 5000);
    return () => clearTimeout(t);
  }, [viewer, moments.length]);

  const submit = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    if (!text.trim()) return;
    try {
      const { moment } = await api('/moments', { method: 'POST', body: { text, bg } });
      setMoments((p) => [moment, ...p]);
      setText('');
      toast('لحظتك ظاهرة الآن لمدة 24 ساعة ⚡');
    } catch (err) {
      toast(err.message);
    }
  };

  const remove = async (id, e) => {
    e?.stopPropagation();
    if (!window.confirm('حذف هذه اللحظة؟')) return;
    try {
      await api(`/moments/${id}`, { method: 'DELETE' });
      setMoments((p) => p.filter((m) => m.id !== id));
      toast('تم الحذف');
    } catch (err) {
      toast(err.message);
    }
  };

  const current = viewer >= 0 ? moments[viewer] : null;

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>لحظات</h2>
          <p>قصص قصيرة تختفي تلقائيًا بعد 24 ساعة</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <form onSubmit={submit}>
          <div className="row wrap" style={{ marginBottom: 12 }}>
            <input className="input" style={{ flex: 1, minWidth: 220 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب لحظة جميلة..." maxLength={200} />
            <button className="btn primary" disabled={!text.trim()}>⚡ نشر اللحظة</button>
          </div>
          <div className="row wrap">
            <span className="muted">الخلفية:</span>
            {BGS.map((g) => (
              <button type="button" key={g} onClick={() => setBg(g)} className="bg-chip" style={{ background: g, outline: bg === g ? '3px solid var(--brand)' : 'none' }} aria-label="خلفية" />
            ))}
          </div>
        </form>
      </div>

      {loading ? (
        <div className="empty">⏳ جارٍ التحميل...</div>
      ) : moments.length === 0 ? (
        <div className="empty"><div className="big">⚡</div>لا توجد لحظات بعد — شارك أول لحظة!</div>
      ) : (
        <div className="moments-row">
          {moments.map((m, i) => (
            <button key={m.id} className="moment-card" style={{ background: m.bg }} onClick={() => setViewer(i)}>
              <span className="moment-text">{m.text}</span>
              <span className="moment-foot">
                <span>{m.author?.name}</span>
                <span>{formatTime(m.createdAt)}</span>
              </span>
              {m.mine && (
                <span className="moment-del" onClick={(e) => remove(m.id, e)} role="button" aria-label="حذف">✕</span>
              )}
            </button>
          ))}
        </div>
      )}

      {current && (
        <div className="story-backdrop" onClick={() => setViewer(-1)}>
          <div className="story" style={{ background: current.bg }} onClick={(e) => e.stopPropagation()}>
            <div className="story-top">
              <div className="story-progress"><span style={{ width: `${((viewer + 1) / moments.length) * 100}%` }} /></div>
              <div className="row between">
                <div className="row">
                  <div className="avatar sm" style={{ background: current.author?.color || '#fff' }}>{current.author?.name?.[0] || '؟'}</div>
                  <b>{current.author?.name}</b>
                  <span style={{ opacity: 0.8 }}>· {formatTime(current.createdAt)}</span>
                </div>
                <div className="row">
                  <button className="btn ghost small" onClick={() => setViewer(viewer > 0 ? viewer - 1 : viewer)}>›</button>
                  <button className="btn ghost small" onClick={() => setViewer(viewer < moments.length - 1 ? viewer + 1 : -1)}>‹</button>
                  <button className="btn ghost small" onClick={() => setViewer(-1)}>✕</button>
                </div>
              </div>
            </div>
            <div className="story-text">{current.text}</div>
          </div>
        </div>
      )}
    </div>
  );
}
