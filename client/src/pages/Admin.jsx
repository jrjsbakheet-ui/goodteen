import React, { useCallback, useEffect, useState } from 'react';
import { api, formatTime } from '../api.js';

const TABS = [
  { id: 'overview', label: '📊 نظرة عامة' },
  { id: 'users', label: '👥 المستخدمون' },
  { id: 'content', label: '📝 المحتوى' },
  { id: 'resources', label: '✨ المصادر' },
  { id: 'sites', label: '🌍 المواقع' },
  { id: 'media', label: '🗂️ الوسائط والتخزين' },
  { id: 'settings', label: '⚙️ الإعدادات' },
];

function PasswordGate({ ctx, onSuccess }) {
  const { toast } = ctx;
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!password) return;
    setBusy(true);
    try {
      await api('/admin/login', { method: 'POST', body: { password } });
      toast('تم الدخول إلى لوحة الإدارة ✓');
      onSuccess();
    } catch (err) {
      toast(err.message || 'كلمة المرور غير صحيحة');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gate">
      <form className="card gate-card" onSubmit={submit}>
        <div className="big" style={{ fontSize: 44 }}>🔐</div>
        <h2 style={{ margin: '6px 0' }}>لوحة الإدارة</h2>
        <p className="muted">هذه الصفحة محمية. اكتب كلمة مرور الإدارة للمتابعة.</p>
        <input
          className="input"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="كلمة مرور الإدارة"
          autoFocus
          autoComplete="current-password"
        />
        <button className="btn primary" style={{ marginTop: 12, width: '100%' }} disabled={busy || !password}>
          {busy ? '⏳ جارٍ التحقق...' : 'دخول'}
        </button>
        <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
          كلمة المرور الافتراضية: <code dir="ltr">goodteen-admin</code> — يُنصح بتغييرها فورًا من الإعدادات
        </p>
      </form>
    </div>
  );
}

export default function Admin({ ctx }) {
  const { toast, refreshStatus } = ctx;
  const [authed, setAuthed] = useState(null); // null=checking
  const [tab, setTab] = useState('overview');

  const check = useCallback(async () => {
    try {
      const s = await api('/admin/session');
      setAuthed(Boolean(s.authed));
    } catch {
      setAuthed(false);
    }
  }, []);
  useEffect(() => { check(); }, [check]);

  if (authed === null) return <div className="empty">⏳ جارٍ التحقق...</div>;
  if (!authed) return <PasswordGate ctx={ctx} onSuccess={() => { setAuthed(true); refreshStatus?.(); }} />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>لوحة الإدارة</h2>
          <p>التحكم الكامل في البرنامج والحسابات والمحتوى والمصادر</p>
        </div>
        <button className="btn small danger" onClick={async () => { await api('/admin/logout', { method: 'POST' }); setAuthed(false); refreshStatus?.(); toast('تم تسجيل الخروج من الإدارة'); }}>خروج من الإدارة</button>
      </div>
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'overview' && <Overview ctx={ctx} authed={authed} />}
      {tab === 'users' && <Users ctx={ctx} />}
      {tab === 'content' && <Content ctx={ctx} />}
      {tab === 'resources' && <Resources ctx={ctx} />}
      {tab === 'sites' && <Sites ctx={ctx} />}
      {tab === 'media' && <Media ctx={ctx} />}
      {tab === 'settings' && <Settings ctx={ctx} refreshStatus={refreshStatus} />}
    </div>
  );
}

function Overview({ ctx }) {
  const { toast } = ctx;
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    try { setData(await api('/admin/overview')); } catch (err) { toast(err.message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  if (!data) return <div className="empty">⏳ جارٍ التحميل...</div>;
  const stats = data.stats || data.counts || data;
  const entries = Object.entries(stats).filter(([, v]) => typeof v === 'number' || typeof v === 'string');
  return (
    <div>
      <div className="grid cols-4">
        {entries.map(([k, v]) => (
          <div key={k} className="card stat-card"><div className="muted">{STAT_LABELS[k] || k}</div><div className="stat-num">{v}</div></div>
        ))}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <b>مصدر كلمة مرور الإدارة الحالي:</b> <span dir="ltr">{data.adminPasswordSource || 'env'}</span>
      </div>
    </div>
  );
}

const STAT_LABELS = {
  users: 'المستخدمون', posts: 'المنشورات', reels: 'الريلز', moments: 'اللحظات', rooms: 'غرف الصوت',
  lives: 'البثوث', activeLives: 'بثوث نشطة', resources: 'المصادر', sites: 'المواقع', media: 'ملفات الوسائط',
  mediaBytes: 'حجم الوسائط (بايت)', storageBytes: 'مساحة التخزين (بايت)', chats: 'المحادثات',
  countUsers: 'المستخدمون', countPosts: 'المنشورات', countReels: 'الريلز', countMoments: 'اللحظات',
  countRooms: 'غرف الصوت', countLives: 'البثوث', countResources: 'المصادر', countSites: 'المواقع',
  countMedia: 'ملفات الوسائط', countConversations: 'المحادثات',
};

function Users({ ctx }) {
  const { toast, refreshStatus } = ctx;
  const [users, setUsers] = useState(null);
  const [form, setForm] = useState({ name: '', username: '', password: '', role: 'user' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const d = await api('/admin/users'); setUsers(d.users || []); } catch (err) { toast(err.message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/admin/users', { method: 'POST', body: form });
      toast('تم إنشاء المستخدم ✓');
      setForm({ name: '', username: '', password: '', role: 'user' });
      load();
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  };

  const patch = async (u, body) => {
    try { await api(`/admin/users/${u.id}`, { method: 'PATCH', body }); load(); refreshStatus?.(); toast('تم التحديث'); } catch (err) { toast(err.message); }
  };
  const del = async (u) => {
    if (!window.confirm(`حذف المستخدم ${u.name} وكل محتواه نهائيًا؟`)) return;
    try { await api(`/admin/users/${u.id}`, { method: 'DELETE' }); load(); toast('تم الحذف'); } catch (err) { toast(err.message); }
  };

  return (
    <div>
      <form className="card row wrap" onSubmit={create} style={{ marginBottom: 14 }}>
        <input className="input" style={{ flex: 1, minWidth: 130 }} placeholder="الاسم" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="input" style={{ flex: 1, minWidth: 130 }} placeholder="اسم المستخدم" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} dir="ltr" />
        <input className="input" style={{ flex: 1, minWidth: 130 }} type="password" placeholder="كلمة المرور" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="user">مستخدم</option>
          <option value="moderator">مشرف</option>
          <option value="admin">إداري</option>
        </select>
        <button className="btn primary" disabled={busy || !form.name || !form.username || form.password.length < 6}>＋ إنشاء مستخدم</button>
      </form>
      {!users ? <div className="empty">⏳</div> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>الاسم</th><th>المستخدم</th><th>الدور</th><th>الحالة</th><th>منشورات</th><th>إجراءات</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td dir="ltr">@{u.username}</td>
                  <td>
                    <select className="input small" value={u.role || 'user'} onChange={(e) => patch(u, { role: e.target.value })}>
                      <option value="user">مستخدم</option><option value="moderator">مشرف</option><option value="admin">إداري</option>
                    </select>
                  </td>
                  <td>{u.banned ? <span className="tag danger">محظور</span> : <span className="tag ok">نشط</span>}</td>
                  <td>{u.posts ?? u.postCount ?? '—'}</td>
                  <td className="row wrap">
                    <button className="btn small" onClick={() => patch(u, { banned: !u.banned })}>{u.banned ? 'فك الحظر' : 'حظر'}</button>
                    <button className="btn small ghost danger" onClick={() => del(u)}>🗑️ حذف</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Content({ ctx }) {
  const { toast } = ctx;
  const [data, setData] = useState(null);
  const [kind, setKind] = useState('posts');
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');

  const load = useCallback(async () => {
    try { setData(await api('/admin/content')); } catch (err) { toast(err.message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const del = async (item) => {
    if (!window.confirm('حذف هذا العنصر نهائيًا؟')) return;
    const map = { posts: 'posts', reels: 'reels', moments: 'moments', rooms: 'rooms', lives: 'lives' };
    try { await api(`/admin/${map[kind]}/${item.id}`, { method: 'DELETE' }); toast('تم الحذف ✓'); load(); } catch (err) { toast(err.message); }
  };

  const saveEdit = async () => {
    const map = { posts: 'posts', reels: 'reels', rooms: 'rooms', lives: 'lives' };
    const field = { posts: 'text', reels: 'caption', rooms: 'title', lives: 'title' }[kind];
    try { await api(`/admin/${map[kind]}/${editing.id}`, { method: 'PATCH', body: { [field]: draft } }); toast('تم التعديل ✓'); setEditing(null); load(); } catch (err) { toast(err.message); }
  };

  if (!data) return <div className="empty">⏳</div>;
  const lists = { posts: data.posts, reels: data.reels, moments: data.moments, rooms: data.rooms, lives: data.lives };
  const list = lists[kind] || [];
  return (
    <div>
      <div className="tabs small">
        {[['posts', 'منشورات'], ['reels', 'ريلز'], ['moments', 'لحظات'], ['rooms', 'غرف صوت'], ['lives', 'بثوث']].map(([k, l]) => (
          <button key={k} className={`tab ${kind === k ? 'active' : ''}`} onClick={() => { setKind(k); setEditing(null); }}>{l} ({lists[k]?.length || 0})</button>
        ))}
      </div>
      {list.length === 0 ? <div className="empty">لا يوجد محتوى في هذا القسم</div> : (
        <div className="grid cols-2">
          {list.map((item) => (
            <div key={item.id} className="card">
              {editing?.id === item.id ? (
                <>
                  <textarea className="input" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} style={{ width: '100%', marginBottom: 8 }} />
                  <div className="row">
                    <button className="btn small primary" onClick={saveEdit}>حفظ</button>
                    <button className="btn small" onClick={() => setEditing(null)}>إلغاء</button>
                  </div>
                </>
              ) : (
                <>
                  <div className="row between">
                    <div style={{ minWidth: 0 }}>
                      <b>{item.author?.name || item.host?.name || item.owner?.name || '—'}</b>
                      <div className="muted">{item.createdAt ? formatTime(item.createdAt) : ''}</div>
                      <p style={{ margin: '6px 0' }}>{item.text || item.caption || item.title || '—'}</p>
                      {item.mediaUrl && <div className="muted small" dir="ltr">{item.mediaUrl}</div>}
                      {item.videoUrl && <div className="muted small" dir="ltr">{item.videoUrl}</div>}
                    </div>
                    <div className="row">
                      {kind !== 'moments' && (
                        <button className="btn small" onClick={() => { setEditing(item); setDraft(item.text || item.caption || item.title || ''); }}>✏️ تعديل</button>
                      )}
                      <button className="btn small ghost danger" onClick={() => del(item)}>🗑️</button>
                    </div>
                  </div>
                  {kind === 'posts' && <span className="tag">👍 {item.likeCount} · 💬 {item.commentCount}</span>}
                  {kind === 'reels' && <span className="tag">👁️ {item.views} · 👍 {item.likeCount}</span>}
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EditableList({ ctx, endpoint, fields, title, render }) {
  const { toast } = ctx;
  const [items, setItems] = useState(null);
  const [form, setForm] = useState(() => Object.fromEntries(fields.map((f) => [f.key, ''])));
  const [editingId, setEditingId] = useState(null);

  const load = useCallback(async () => {
    try {
      const d = await api(endpoint);
      setItems(d.resources || d.sites || []);
    } catch (err) { toast(err.message); }
  }, [endpoint, toast]);
  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    if (fields.some((f) => f.required && !String(form[f.key] || '').trim())) return toast('أكمل الحقول المطلوبة');
    try {
      if (editingId) await api(`${endpoint}/${editingId}`, { method: 'PATCH', body: form });
      else await api(endpoint, { method: 'POST', body: form });
      toast(editingId ? 'تم التعديل ✓' : 'تمت الإضافة ✓');
      setForm(Object.fromEntries(fields.map((f) => [f.key, ''])));
      setEditingId(null);
      load();
    } catch (err) { toast(err.message); }
  };
  const del = async (item) => {
    if (!window.confirm('حذف هذا العنصر؟')) return;
    try { await api(`${endpoint}/${item.id}`, { method: 'DELETE' }); toast('تم الحذف ✓'); load(); } catch (err) { toast(err.message); }
  };
  const edit = (item) => {
    setEditingId(item.id);
    setForm(Object.fromEntries(fields.map((f) => [f.key, item[f.key] || (f.key === 'frame' ? 'allowed' : '')])));
  };

  return (
    <div>
      <form className="card row wrap" onSubmit={save} style={{ marginBottom: 14 }}>
        {fields.map((f) => (
          f.type === 'select' ? (
            <select key={f.key} className="input" value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : (
            <input key={f.key} className="input" style={{ flex: f.wide ? 2 : 1, minWidth: f.wide ? 200 : 120 }} placeholder={f.placeholder} value={form[f.key] || ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} dir={f.ltr ? 'ltr' : undefined} />
          )
        ))}
        <button className="btn primary">{editingId ? '💾 حفظ التعديل' : '＋ إضافة'}</button>
        {editingId && <button type="button" className="btn" onClick={() => { setEditingId(null); setForm(Object.fromEntries(fields.map((f) => [f.key, '']))); }}>إلغاء</button>}
      </form>
      {!items ? <div className="empty">⏳</div> : items.length === 0 ? <div className="empty">لا توجد عناصر — أضف أول عنصر من الأعلى</div> : (
        <div className="grid cols-2">
          {items.map((item) => (
            <div key={item.id} className="card row between">
              <div style={{ minWidth: 0 }}>
                <b>{render.title(item)}</b>
                <div className="muted small" dir="ltr">{item.url}</div>
                {item.description && <p className="muted small" style={{ margin: '4px 0' }}>{item.description}</p>}
                {item.category && <span className="tag">{item.category}</span>}
                {item.frame && <span className={`tag ${item.frame === 'allowed' ? 'ok' : 'warn'}`}>{item.frame === 'allowed' ? 'يسمح بالعرض' : 'يمنع العرض الداخلي'}</span>}
              </div>
              <div className="row">
                <button className="btn small" onClick={() => edit(item)}>✏️</button>
                <button className="btn small ghost danger" onClick={() => del(item)}>🗑️</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Resources({ ctx }) {
  return <EditableList ctx={ctx} endpoint="/admin/resources" title="المصادر المفيدة" render={{ title: (i) => `${i.icon || '✨'} ${i.title}` }} fields={[
    { key: 'title', placeholder: 'اسم المصدر', required: true },
    { key: 'url', placeholder: 'https://...', ltr: true, required: true, wide: true },
    { key: 'description', placeholder: 'وصف قصير', wide: true },
    { key: 'category', placeholder: 'التصنيف (تعليم، برمجة...)' },
    { key: 'icon', placeholder: 'أيقونة (emoji)' },
  ]} />;
}

function Sites({ ctx }) {
  return <EditableList ctx={ctx} endpoint="/admin/sites" title="المواقع" render={{ title: (i) => `🌐 ${i.title}` }} fields={[
    { key: 'title', placeholder: 'اسم الموقع', required: true },
    { key: 'url', placeholder: 'https://...', ltr: true, required: true, wide: true },
    { key: 'category', placeholder: 'التصنيف' },
    { key: 'frame', placeholder: 'العرض', type: 'select', options: [{ value: 'allowed', label: 'يسمح بالعرض الداخلي' }, { value: 'blocked', label: 'يمنع العرض الداخلي' }] },
  ]} />;
}

function Media({ ctx }) {
  const { toast } = ctx;
  const [media, setMedia] = useState(null);
  const load = useCallback(async () => {
    try { const d = await api('/admin/media'); setMedia(d.media || []); } catch (err) { toast(err.message); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const del = async (m) => {
    if (!window.confirm(`حذف الملف ${m.name}؟`)) return;
    try { await api(`/admin/media/${m.id}`, { method: 'DELETE' }); toast('تم الحذف ✓'); load(); } catch (err) { toast(err.message); }
  };
  const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil((b || 0) / 1024)} KB`);

  return (
    <div>
      <div className="card" style={{ marginBottom: 14 }}>
        <b>☁️ التخزين السحابي التلقائي:</b> <span className="muted">ارفع ملفاتك مرة واحدة وسيتولى الخادم نسخها تلقائيًا إلى كل مزودي التخزين المجاني المربوطين (Google Drive / Dropbox / OneDrive) — بدون أي خطوة إضافية منك.</span>
      </div>
      {!media ? <div className="empty">⏳</div> : media.length === 0 ? <div className="empty">لا توجد ملفات مرفوعة بعد</div> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>الملف</th><th>الحجم</th><th>النسخ السحابية</th><th>التاريخ</th><th></th></tr></thead>
            <tbody>
              {media.map((m) => (
                <tr key={m.id}>
                  <td><a href={m.url} target="_blank" rel="noopener noreferrer" dir="ltr">{m.name}</a></td>
                  <td>{size(m.size)}</td>
                  <td>{m.mirrors?.length ? m.mirrors.map((x) => <span key={x.provider} className={`tag ${x.ok ? 'ok' : 'warn'}`}>{x.provider}</span>) : <span className="muted">محلي</span>}</td>
                  <td className="muted">{formatTime(m.createdAt)}</td>
                  <td><button className="btn small ghost danger" onClick={() => del(m)}>🗑️</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Settings({ ctx, refreshStatus }) {
  const { toast, status } = ctx;
  const [s, setS] = useState(null);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });

  useEffect(() => {
    (async () => {
      try {
        const d = await api('/admin/overview');
        const st = d.settings || {};
        const storage = d.storage || {};
        setS({
          appName: st.appName || '',
          tagline: st.tagline || '',
          allowRegistration: st.allowRegistration !== false,
          maintenance: Boolean(st.maintenance),
          storageProvider: st.storageProvider || 'local',
          providers: storage.providers || status?.storage?.providers || [],
        });
      } catch (err) { toast(err.message); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!s) return <div className="empty">⏳</div>;

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      const { providers, ...body } = s;
      await api('/admin/settings', { method: 'PATCH', body });
      toast('تم حفظ الإعدادات ✓');
      refreshStatus?.();
    } catch (err) { toast(err.message); }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api('/admin/password', { method: 'POST', body: pw });
      toast('تم تغيير كلمة المرور ✓');
      setPw({ currentPassword: '', newPassword: '' });
    } catch (err) { toast(err.message); }
  };

  return (
    <div className="grid cols-2">
      <form className="card" onSubmit={saveSettings}>
        <h3>إعدادات التطبيق</h3>
        <label className="field">اسم التطبيق
          <input className="input" value={s.appName} onChange={(e) => setS({ ...s, appName: e.target.value })} />
        </label>
        <label className="field">الوصف المختصر
          <input className="input" value={s.tagline} onChange={(e) => setS({ ...s, tagline: e.target.value })} />
        </label>
        <label className="row" style={{ margin: '10px 0' }}>
          <input type="checkbox" checked={s.allowRegistration} onChange={(e) => setS({ ...s, allowRegistration: e.target.checked })} />
          السماح بتسجيل حسابات جديدة
        </label>
        <label className="row" style={{ margin: '10px 0' }}>
          <input type="checkbox" checked={s.maintenance} onChange={(e) => setS({ ...s, maintenance: e.target.checked })} />
          وضع الصيانة (إيقاف النشر مؤقتًا للمستخدمين)
        </label>
        <h4>☁️ مزودو التخزين المجاني</h4>
        <div className="providers">
          {s.providers.map((p) => (
            <label key={p.id} className="row between provider-row">
              <span>
                <input type="radio" name="storageProvider" checked={s.storageProvider === p.id} onChange={() => setS({ ...s, storageProvider: p.id })} /> <b>{p.name}</b>
                <span className="muted small"> — {p.description}</span>
              </span>
              <span className={`tag ${p.connected ? 'ok' : 'warn'}`}>{p.connected ? '● متصل' : 'يحتاج إعداد'}</span>
            </label>
          ))}
        </div>
        <p className="muted small" style={{ marginTop: 8 }}>
          لتفعيل النسخ الاحتياطي السحابي المجاني أضف مفاتيح المزود في Settings → Environment variables (مثل <code dir="ltr">GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / DROPBOX_APP_KEY / DROPBOX_APP_SECRET / MS_CLIENT_ID / MS_CLIENT_SECRET</code>)
        </p>
        <button className="btn primary" style={{ marginTop: 12 }}>💾 حفظ الإعدادات</button>
      </form>

      <form className="card" onSubmit={changePassword}>
        <h3>تغيير كلمة مرور الإدارة</h3>
        <label className="field">كلمة المرور الحالية
          <input className="input" type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} autoComplete="current-password" />
        </label>
        <label className="field">كلمة المرور الجديدة (6 أحرف فأكثر)
          <input className="input" type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} autoComplete="new-password" />
        </label>
        <button className="btn primary" disabled={pw.newPassword.length < 6 || !pw.currentPassword}>🔑 تغيير كلمة المرور</button>
        <p className="muted small" style={{ marginTop: 10 }}>
          يتم تخزين كلمة المرور مشفّرة (scrypt) في ملفات الخادم وتُطبَّق فورًا على كل من يحاول الدخول للوحة الإدارة.
        </p>
      </form>
    </div>
  );
}
