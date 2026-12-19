import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, uploadFile, formatTime, youtubeEmbed } from '../api.js';

function ReelCard({ reel, ctx, onChanged }) {
  const { user, requireLogin, toast } = ctx;
  const viewed = useRef(false);
  const videoRef = useRef(null);

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    api(`/reels/${reel.id}/view`, { method: 'POST' }).then(({ views }) => onChanged({ ...reel, views })).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.play().catch(() => {});
          } else {
            el.pause();
          }
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reel.videoUrl]);

  const like = async () => {
    if (!requireLogin()) return;
    try {
      const { reel: updated } = await api(`/reels/${reel.id}/like`, { method: 'POST' });
      onChanged(updated);
    } catch (err) {
      toast(err.message);
    }
  };
  const remove = async () => {
    if (!window.confirm('حذف هذا الريل؟')) return;
    try {
      await api(`/reels/${reel.id}`, { method: 'DELETE' });
      onChanged(null, reel.id);
      toast('تم الحذف');
    } catch (err) {
      toast(err.message);
    }
  };
  const embed = reel.embedUrl || youtubeEmbed(reel.videoUrl);
  const isOwner = user && reel.author.id === user.id;

  return (
    <div className="reel" style={{ background: reel.gradient }}>
      {reel.videoUrl && !embed && (
        <video ref={videoRef} src={reel.videoUrl} muted loop playsInline controls={false} preload="metadata" onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play() : e.currentTarget.pause())} />
      )}
      {embed && <iframe src={embed} title={reel.caption} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />}
      <div className="reel-actions">
        <div>
          <button className={reel.liked ? 'liked' : ''} onClick={like} title="إعجاب">❤️</button>
          <small>{reel.likeCount || 0}</small>
        </div>
        <div>
          <button onClick={() => toast('👁️ ' + reel.views + ' مشاهدة')} title="مشاهدات">👁️</button>
          <small>{reel.views || 0}</small>
        </div>
        {isOwner && (
          <div>
            <button onClick={remove} title="حذف">🗑️</button>
          </div>
        )}
      </div>
      <div className="reel-overlay">
        <div className="reel-meta">
          <div className="avatar sm" style={{ background: reel.author.color }}>{reel.author.name?.[0] || '؟'}</div>
          <b>{reel.author.name}</b>
          <span>· {formatTime(reel.createdAt)}</span>
        </div>
        {reel.caption && <div className="reel-caption">{reel.caption}</div>}
      </div>
    </div>
  );
}

export default function Reels({ ctx }) {
  const { user, requireLogin, toast } = ctx;
  const [reels, setReels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [caption, setCaption] = useState('');
  const [mode, setMode] = useState('upload');
  const [link, setLink] = useState('');
  const [video, setVideo] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { reels: list } = await api('/reels');
      setReels(list);
    } catch (err) {
      toast(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const onChanged = (updated, removedId) => {
    if (removedId) setReels((p) => p.filter((x) => x.id !== removedId));
    else if (updated) setReels((p) => p.map((x) => (x.id === updated.id ? updated : x)));
  };

  const pickVideo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      toast('اختر ملف فيديو');
      return;
    }
    setBusy(true);
    try {
      const m = await uploadFile(file);
      setVideo(m);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!requireLogin()) return;
    if (!caption.trim() && !video && !link.trim()) {
      toast('أضف وصفًا أو فيديو');
      return;
    }
    let videoUrl = video?.url || null;
    let embedUrl = null;
    if (mode === 'youtube' && link.trim()) {
      embedUrl = youtubeEmbed(link.trim());
      if (!embedUrl) {
        toast('رابط يوتيوب غير صالح — استخدم رابط youtube.com أو youtu.be');
        return;
      }
    }
    setBusy(true);
    try {
      const { reel } = await api('/reels', { method: 'POST', body: { caption, videoUrl, embedUrl } });
      setReels((p) => [reel, ...p]);
      setCaption('');
      setLink('');
      setVideo(null);
      setCreating(false);
      toast('تم نشر الريل 🎬');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>ريلز</h2>
          <p>فيديوهات قصيرة ممتعة — ارفع من جهازك أو أضف من يوتيوب</p>
        </div>
        <button className="btn primary" onClick={() => (requireLogin() ? setCreating(!creating) : null)}>＋ ريل جديد</button>
      </div>

      {creating && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="field-wrap">
            <label className="field">الوصف</label>
            <input className="input" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="اكتب وصفًا قصيرًا للريل..." maxLength={400} />
          </div>
          <div className="row" style={{ marginBottom: 10 }}>
            <button className={`btn small ${mode === 'upload' ? 'active' : ''}`} onClick={() => setMode('upload')}>📤 رفع فيديو</button>
            <button className={`btn small ${mode === 'youtube' ? 'active' : ''}`} onClick={() => setMode('youtube')}>▶️ رابط يوتيوب</button>
          </div>
          {mode === 'upload' ? (
            <div className="row wrap">
              <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? '⏳ جارٍ الرفع...' : '🎥 اختر فيديو'}</button>
              <input ref={fileRef} type="file" accept="video/*" hidden onChange={pickVideo} />
              {video && <span className="tag ok">جاهز: {video.name}</span>}
            </div>
          ) : (
            <input className="input" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" onClick={submit} disabled={busy}>{busy ? 'جارٍ...' : 'نشر الريل'}</button>
            <button className="btn ghost" onClick={() => setCreating(false)}>إلغاء</button>
          </div>
          {user && <span className="muted">سيظهر باسم {user.name}</span>}
        </div>
      )}

      {loading ? (
        <div className="empty">⏳ جارٍ التحميل...</div>
      ) : reels.length === 0 ? (
        <div className="empty"><div className="big">🎬</div>لا توجد ريلز بعد — انشر أول ريل!</div>
      ) : (
        <div className="reels-wrap">
          {reels.map((r) => (
            <ReelCard key={r.id} reel={r} ctx={ctx} onChanged={onChanged} />
          ))}
        </div>
      )}
    </div>
  );
}
