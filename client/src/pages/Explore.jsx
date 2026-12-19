import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

export default function Explore({ ctx }) {
  const { toast } = ctx;
  const [resources, setResources] = useState([]);
  const [sites, setSites] = useState([]);
  const [query, setQuery] = useState('');
  const [embed, setEmbed] = useState(null); // {url, title, embeddable, reason, status}
  const [checking, setChecking] = useState(false);
  const [loading, setLoading] = useState(true);
  const frameRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const [r, s] = await Promise.all([api('/explorer/resources'), api('/explorer/sites')]);
        setResources(r.resources || []);
        setSites(s.sites || []);
      } catch (err) {
        toast(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [toast]);

  const openInside = useCallback(async (url, title) => {
    setChecking(true);
    try {
      const probe = await api('/explorer/probe', { method: 'POST', body: { url } });
      setEmbed({ ...probe, title: title || url });
    } catch (err) {
      toast(err.message);
    } finally {
      setChecking(false);
    }
  }, [toast]);

  const openAny = (e) => {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;
    let url = raw;
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
      openInside(parsed.toString(), parsed.hostname);
    } catch {
      toast('اكتب رابطًا صحيحًا يبدأ بـ https://');
    }
  };

  if (loading) return <div className="empty">⏳ جارٍ التحميل...</div>;

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>المستكشف ومصادر مفيدة</h2>
          <p>افتح المواقع والتطبيقات التي تسمح بالعرض داخل التطبيق، وشاهدها هنا مباشرة. وإذا كان الموقع يمنع العرض فسنفتحه في تبويب جديد بشكل واضح</p>
        </div>
      </div>

      <form className="card row wrap" onSubmit={openAny} style={{ marginBottom: 16 }}>
        <input className="input" style={{ flex: 1, minWidth: 240 }} placeholder="اكتب أي رابط أو موقع لفتحه داخل التطبيق..." value={query} onChange={(e) => setQuery(e.target.value)} dir="ltr" />
        <button className="btn primary" disabled={checking}>{checking ? '⏳ جارٍ الفحص...' : '🚀 فتح داخل التطبيق'}</button>
      </form>

      {embed && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="row between wrap" style={{ marginBottom: 10 }}>
            <div>
              <b>{embed.title}</b>
              <div className="muted" dir="ltr" style={{ fontSize: 12 }}>{embed.url}</div>
            </div>
            <div className="row">
              {embed.embeddable ? <span className="tag ok">✓ يُعرض داخل التطبيق</span> : <span className="tag warn">🚫 الموقع يمنع العرض داخل الصفحات</span>}
              <a className="btn small" href={embed.url} target="_blank" rel="noopener noreferrer">فتح في تبويب جديد ↗</a>
              <button className="btn small ghost" onClick={() => setEmbed(null)}>إغلاق</button>
            </div>
          </div>
          {embed.embeddable ? (
            <div className="embed-shell">
              <iframe
                ref={frameRef}
                title="مستكشف"
                src={embed.url}
                className="embed-frame"
                referrerPolicy="no-referrer"
                allow="fullscreen; accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              />
            </div>
          ) : (
            <div className="notice warn">
              <p>هذا الموقع ({new URL(embed.url).hostname}) يمنع عرض صفحاته داخل التطبيقات حسب سياساته (X-Frame-Options / CSP){embed.reason === 'network_unreachable' ? '، أو تعذّر الوصول إليه من الخادم' : ''}.</p>
              <p>يمكنك فتحه الآن في تبويب جديد — ولن يكون ممكّنًا مشاهدته داخل الصفحة كي لا يظهر مظهرًا فارغًا.</p>
            </div>
          )}
        </div>
      )}

      <div className="section-title">✨ مصادر مفيدة للمراهقين</div>
      <div className="grid cols-3">
        {resources.map((r) => (
          <div key={r.id} className="card resource-card">
            <div className="row">
              <div className="avatar" style={{ background: 'var(--grad-soft)', color: 'var(--brand)' }}>{r.icon || '🌟'}</div>
              <div>
                <b>{r.title}</b>
                <div className="muted small">{r.category}</div>
              </div>
            </div>
            <p className="muted">{r.description}</p>
            <div className="row">
              <button className="btn small primary" onClick={() => openInside(r.url, r.title)} disabled={checking}>فتح داخل التطبيق</button>
              <a className="btn small" href={r.url} target="_blank" rel="noopener noreferrer">تبويب جديد ↗</a>
            </div>
          </div>
        ))}
      </div>

      <div className="section-title">🌍 مواقع ومنصات أكثر</div>
      <div className="grid cols-4">
        {sites.map((s) => (
          <div key={s.id} className="card site-card">
            <div className="row">
              <div className="avatar small" style={{ background: 'var(--grad-soft)', color: 'var(--brand)' }}>{s.title?.[0] || '🌐'}</div>
              <div>
                <b>{s.title}</b>
                <div className="muted small">{s.category}</div>
              </div>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn small primary" onClick={() => openInside(s.url, s.title)} disabled={checking}>فتح هنا</button>
              <a className="btn small" href={s.url} target="_blank" rel="noopener noreferrer">↗</a>
            </div>
            {s.frame === 'blocked' && <span className="muted" style={{ fontSize: 11 }}>قد يمنع العرض الداخلي</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
