import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import Feed from './pages/Feed.jsx';
import Reels from './pages/Reels.jsx';
import Moments from './pages/Moments.jsx';
import Rooms from './pages/Rooms.jsx';
import Live from './pages/Live.jsx';
import Chat from './pages/Chat.jsx';
import Explore from './pages/Explore.jsx';
import Assistant from './pages/Assistant.jsx';
import Admin from './pages/Admin.jsx';

const TABS = [
  { id: 'home', label: 'الرئيسية', icon: '🏠' },
  { id: 'reels', label: 'ريلز', icon: '🎬' },
  { id: 'moments', label: 'لحظات', icon: '⚡' },
  { id: 'rooms', label: 'غرف صوتية', icon: '🎙️' },
  { id: 'live', label: 'بث مباشر', icon: '🔴' },
  { id: 'chat', label: 'الرسائل', icon: '💬' },
  { id: 'explore', label: 'استكشف', icon: '🧭' },
  { id: 'ai', label: 'المساعد الذكي', icon: '🤖' },
];

function readTab() {
  const h = window.location.hash.replace('#', '');
  if (h === 'admin' || TABS.some((t) => t.id === h)) return h;
  return 'home';
}

function AuthModal({ open, onClose, onDone }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) return null;
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api(mode === 'login' ? '/auth/login' : '/auth/register', {
        method: 'POST',
        body: mode === 'login'
          ? { username: form.username, password: form.password }
          : { name: form.name, username: form.username, password: form.password },
      });
      onDone(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit}>
        <div className="row between" style={{ marginBottom: 8 }}>
          <h3>{mode === 'login' ? 'تسجيل الدخول' : 'حساب جديد'}</h3>
          <button type="button" className="btn ghost small" onClick={onClose}>✕</button>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          {mode === 'login' ? 'أهلًا بعودتك! سجّل الدخول لتشارك وتتواصل.' : 'انضم إلى GoodTeen في خطوة واحدة.'}
        </p>
        {error && <div className="error-box">{error}</div>}
        {mode === 'register' && (
          <div className="field-wrap">
            <label className="field">الاسم الظاهر</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: أحمد محمد" />
          </div>
        )}
        <div className="field-wrap">
          <label className="field">اسم المستخدم</label>
          <input className="input" dir="ltr" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} placeholder="username" autoComplete="username" />
        </div>
        <div className="field-wrap">
          <label className="field">كلمة المرور</label>
          <input className="input" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </div>
        <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
          {busy ? 'جارٍ...' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}
        </button>
        <button
          type="button"
          className="btn ghost"
          style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
          onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}
        >
          {mode === 'login' ? 'ليس لديك حساب؟ أنشئ حسابًا' : 'لديك حساب بالفعل؟ سجل الدخول'}
        </button>
      </form>
    </div>
  );
}

function ProfileModal({ ctx, onClose }) {
  const { user, refresh, toast } = ctx;
  const [name, setName] = useState(user?.name || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [channel, setChannel] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (!user) return null;
  const ai = ctx.status.integrations;

  const saveProfile = async () => {
    setBusy(true);
    try {
      await api('/users/me', { method: 'PATCH', body: { name, bio } });
      await refresh();
      toast('تم حفظ الملف الشخصي ✅');
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };
  const connectGoogle = async (mode) => {
    setMsg('');
    try {
      const res = await api(`/integrations/google/start?mode=${mode}`);
      window.location.href = res.url;
    } catch (err) {
      setMsg(err.data?.requiredEnv ? `${err.message} — تحتاج المتغيرات: ${err.data.requiredEnv.join(', ')}` : err.message);
    }
  };
  const linkManualYoutube = async () => {
    if (!channel.trim()) return;
    try {
      await api('/integrations/youtube/manual', { method: 'POST', body: { channel } });
      setChannel('');
      await refresh();
      toast('تم ربط قناتك على يوتيوب 🎬');
    } catch (err) {
      setMsg(err.message);
    }
  };
  const unlink = async (what) => {
    try {
      await api('/integrations/google/unlink', { method: 'POST', body: { what } });
      await refresh();
      toast('تم فك الربط');
    } catch (err) {
      setMsg(err.message);
    }
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' });
    await refresh();
    onClose();
    toast('تم تسجيل الخروج');
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide">
        <div className="row between" style={{ marginBottom: 12 }}>
          <div className="row">
            <div className="avatar lg" style={{ background: user.color }}>{user.name?.[0] || '؟'}</div>
            <div>
              <h3 style={{ margin: 0 }}>{user.name}</h3>
              <div className="muted" dir="ltr">@{user.username}</div>
            </div>
          </div>
          <button className="btn ghost small" onClick={onClose}>✕</button>
        </div>
        {msg && <div className="error-box">{msg}</div>}

        <div className="grid cols-2">
          <div>
            <h4 style={{ margin: '0 0 10px' }}>الملف الشخصي</h4>
            <div className="field-wrap">
              <label className="field">الاسم</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field-wrap">
              <label className="field">نبذة</label>
              <textarea className="input" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="عرف بنفسك بسطرين لطيفين" />
            </div>
            <button className="btn primary small" onClick={saveProfile} disabled={busy}>حفظ التعديلات</button>
          </div>

          <div>
            <h4 style={{ margin: '0 0 10px' }}>ربط الحسابات</h4>
            <div className="card" style={{ padding: 14, marginBottom: 10 }}>
              <div className="row between">
                <div className="row">
                  <span style={{ fontSize: 20 }}>🔵</span>
                  <div>
                    <b>جوجل</b>
                    <div className="muted">{user.linked?.google ? user.linked.google.email : ai.google.configured ? 'غير مرتبط' : 'يحتاج إعداد OAuth'}</div>
                  </div>
                </div>
                {user.linked?.google ? (
                  <button className="btn small danger" onClick={() => unlink('google')}>فك الربط</button>
                ) : (
                  <button className="btn small primary" onClick={() => connectGoogle('google')}>ربط</button>
                )}
              </div>
              {!ai.google.configured && !user.linked?.google && (
                <div className="muted" style={{ marginTop: 8, fontSize: 12 }}>
                  لتفعيل الربط الحقيقي بجوجل أضف <code dir="ltr">GOOGLE_CLIENT_ID</code> و <code dir="ltr">GOOGLE_CLIENT_SECRET</code> في إعدادات البيئة.
                </div>
              )}
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div className="row between">
                <div className="row">
                  <span style={{ fontSize: 20 }}>▶️</span>
                  <div>
                    <b>يوتيوب</b>
                    <div className="muted">{user.linked?.youtube ? user.linked.youtube.channel : 'غير مرتبط'}</div>
                  </div>
                </div>
                <div className="row">
                  {!user.linked?.youtube && (
                    <button className="btn small primary" onClick={() => connectGoogle('youtube')}>ربط OAuth</button>
                  )}
                  {user.linked?.youtube && (
                    <button className="btn small danger" onClick={() => unlink('youtube')}>فك الربط</button>
                  )}
                </div>
              </div>
              {!user.linked?.youtube && (
                <div className="row" style={{ marginTop: 10 }}>
                  <input className="input" placeholder="أو اكتب اسم/رابط قناتك" value={channel} onChange={(e) => setChannel(e.target.value)} />
                  <button className="btn small" onClick={linkManualYoutube} disabled={!channel.trim()}>حفظ</button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="row between" style={{ marginTop: 16, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <span className="muted" dir="ltr">@{user.username}</span>
          <button className="btn danger small" onClick={logout}>تسجيل الخروج</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [status, setStatus] = useState(null);
  const [tab, setTab] = useState(readTab());
  const [authOpen, setAuthOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef(null);
  const [adminAuthed, setAdminAuthed] = useState(false);

  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await api('/status');
      setStatus(s);
      setAdminAuthed(Boolean(s.adminSession));
      return s;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
    const onHash = () => setTab(readTab());
    window.addEventListener('hashchange', onHash);
    const params = new URLSearchParams(window.location.search);
    const linked = params.get('linked');
    if (linked) {
      toast(linked === 'error' ? 'فشل الربط بحساب جوجل' : linked === 'youtube' ? 'تم ربط يوتيوب بنجاح 🎬' : 'تم ربط حساب جوجل بنجاح ✅');
      window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    }
    return () => {
      window.removeEventListener('hashchange', onHash);
      clearTimeout(toastTimer.current);
    };
  }, [refresh, toast]);

  const go = (id) => {
    window.location.hash = id;
    setTab(id);
  };
  const requireLogin = useCallback(() => {
    if (status?.user) return true;
    setAuthOpen(true);
    return false;
  }, [status]);

  const ctx = {
    status: status || { appName: 'GoodTeen', tagline: '', integrations: {}, maintenance: false },
    user: status?.user || null,
    refresh,
    requireLogin,
    toast,
    go,
    adminAuthed,
    setAdminAuthed,
  };

  const renderPage = () => {
    if (!status) {
      return <div className="empty"><div className="big">⏳</div>جارٍ تحميل GoodTeen...</div>;
    }
    switch (tab) {
      case 'reels': return <Reels ctx={ctx} />;
      case 'moments': return <Moments ctx={ctx} />;
      case 'rooms': return <Rooms ctx={ctx} />;
      case 'live': return <Live ctx={ctx} />;
      case 'chat': return <Chat ctx={ctx} />;
      case 'explore': return <Explore ctx={ctx} />;
      case 'ai': return <Assistant ctx={ctx} />;
      case 'admin': return <Admin ctx={ctx} />;
      default: return <Feed ctx={ctx} />;
    }
  };

  const appName = ctx.status.appName || 'GoodTeen';

  return (
    <div className="app">
      {ctx.status.maintenance && (
        <div className="maintenance-bar">🛠️ التطبيق في وضع الصيانة — التصفح متاح والنشر متوقف مؤقتًا</div>
      )}
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand" onClick={() => go('home')}>
            <div className="brand-mark">{appName[0] || 'G'}</div>
            <div>
              {appName}
              <small>{ctx.status.tagline || 'عالمك الاجتماعي'}</small>
            </div>
          </div>
          <nav className="nav">
            {TABS.map((t) => (
              <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => go(t.id)}>
                <span>{t.icon}</span>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="topbar-actions">
            <button className={`btn small ${tab === 'admin' ? 'active' : ''}`} onClick={() => go('admin')} title="لوحة الإدارة">
              🛠️ الإدارة
            </button>
            {ctx.user ? (
              <button className="btn ghost small" onClick={() => setProfileOpen(true)} style={{ padding: 3 }}>
                <div className="avatar" style={{ background: ctx.user.color }}>{ctx.user.name?.[0] || '؟'}</div>
              </button>
            ) : (
              <button className="btn primary small" onClick={() => setAuthOpen(true)}>دخول</button>
            )}
          </div>
        </div>
      </header>

      <main className="main">{renderPage()}</main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onDone={async (user) => {
          setAuthOpen(false);
          await refresh();
          toast(`أهلًا ${user.name} 👋`);
        }}
      />
      {profileOpen && ctx.user && <ProfileModal ctx={ctx} onClose={() => setProfileOpen(false)} />}
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}
