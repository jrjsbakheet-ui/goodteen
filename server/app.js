import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Store, id, publicUser, DEFAULT_PROVIDERS } from './store.js';
import {
  hashPassword,
  verifyPassword,
  createTokens,
  parseCookies,
  cookieOptions,
  SESSION_COOKIE,
  ADMIN_COOKIE,
} from './auth.js';

export const DEFAULT_ADMIN_PASSWORD = 'goodteen-admin';
const BAD_LOGIN_LIMIT = 12;
const BAD_LOGIN_WINDOW = 10 * 60 * 1000;

const MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
  'audio/webm': '.weba',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
};

const GRADIENTS = [
  'linear-gradient(135deg,#7c3aed,#06b6d4)',
  'linear-gradient(135deg,#f472b6,#8b5cf6)',
  'linear-gradient(135deg,#06b6d4,#22c55e)',
  'linear-gradient(135deg,#f59e0b,#ef4444)',
  'linear-gradient(135deg,#3b82f6,#8b5cf6)',
];

function fetchWithTimeout(url, options = {}, ms = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function safeUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch {
    return null;
  }
}

function cleanText(value, max = 2000) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
}

function seedDemo(db) {
  if (db.users.length > 0) return;
  const now = Date.now();
  const demo = [
    { id: 'u_demo1', name: 'مريم أحمد', username: 'maryam', color: '#7c3aed', bio: 'أحب الرسم والقراءة 📚' },
    { id: 'u_demo2', name: 'يوسف حسن', username: 'youssef', color: '#06b6d4', bio: 'مبرمج صغير 🚀' },
    { id: 'u_demo3', name: 'سلمى خالد', username: 'salma', color: '#f472b6', bio: 'موسيقى ورياضة 🎧' },
  ].map((u, i) => ({
    ...u,
    passHash: hashPassword(crypto.randomBytes(18).toString('hex')),
    role: 'user',
    banned: false,
    createdAt: new Date(now - (i + 1) * 864e5).toISOString(),
  }));
  db.users.push(...demo);

  db.posts.push(
    {
      id: 'post_demo1',
      authorId: 'u_demo1',
      text: 'أول منشور على GoodTeen ✨ شاركونا أجمل لحظة عندكم اليوم!',
      mediaUrl: null,
      gradient: GRADIENTS[0],
      createdAt: new Date(now - 36e5).toISOString(),
      likes: ['u_demo2', 'u_demo3'],
      comments: [
        { id: 'c_demo1', userId: 'u_demo2', text: 'أهلًا بالجميع 👋', createdAt: new Date(now - 30 * 6e4).toISOString() },
      ],
    },
    {
      id: 'post_demo2',
      authorId: 'u_demo2',
      text: 'أنهيت أول مشروع برمجي لي اليوم، فرحان جدًا! 💻 من يريد أن يتعلم معي؟',
      mediaUrl: null,
      gradient: GRADIENTS[1],
      createdAt: new Date(now - 5 * 36e5).toISOString(),
      likes: ['u_demo1'],
      comments: [],
    },
    {
      id: 'post_demo3',
      authorId: 'u_demo3',
      text: 'مصادر مجانية رائعة للمراهقين في صفحة «استكشف» 🎨📚 جربوا خان أكاديمي ودولينجو.',
      mediaUrl: null,
      gradient: GRADIENTS[2],
      createdAt: new Date(now - 9 * 36e5).toISOString(),
      likes: [],
      comments: [],
    },
  );

  db.reels.push(
    {
      id: 'reel_demo1',
      authorId: 'u_demo3',
      caption: 'لحظات حلوة من يومنا ☀️ #GoodTeen',
      videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
      source: 'upload',
      gradient: GRADIENTS[1],
      views: 128,
      likes: ['u_demo1'],
      createdAt: new Date(now - 3 * 36e5).toISOString(),
    },
    {
      id: 'reel_demo2',
      authorId: 'u_demo2',
      caption: 'معلومة سريعة عن الفضاء 🚀',
      videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      source: 'upload',
      gradient: GRADIENTS[0],
      views: 76,
      likes: [],
      createdAt: new Date(now - 6 * 36e5).toISOString(),
    },
  );

  db.moments.push({
    id: 'moment_demo1',
    authorId: 'u_demo1',
    text: 'يوم جميل للدراسة 📖',
    bg: GRADIENTS[3],
    createdAt: new Date(now - 2 * 36e5).toISOString(),
    expiresAt: new Date(now + 22 * 36e5).toISOString(),
  });

  db.rooms.push({
    id: 'room_demo1',
    ownerId: 'u_demo2',
    title: 'غرفة الحوار الهادئ',
    topic: 'نتكلم عن التعلّم والبرمجة',
    createdAt: new Date(now - 2 * 36e5).toISOString(),
    active: true,
    members: ['u_demo2'],
    messages: [],
  });

  db.lives.push({
    id: 'live_demo1',
    hostId: 'u_demo3',
    title: 'بث تجريبي — اسألوني عن أي شيء',
    createdAt: new Date(now - 1 * 36e5).toISOString(),
    active: false,
    messages: [],
  });

  db.conversations.push({
    id: 'conv_demo1',
    participants: ['u_demo1', 'u_demo2'],
    messages: [
      { id: 'msg_demo1', userId: 'u_demo2', text: 'مرحبًا! كيف حالك؟', at: new Date(now - 1e5).toISOString() },
    ],
    updatedAt: new Date().toISOString(),
  });
}

export function createApp({ dataDir = path.resolve('data'), distDir = path.resolve('dist') } = {}) {
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const store = new Store(path.join(dataDir, 'db.json'));
  seedDemo(store.data);
  store.save();
  const tokens = createTokens({ dataDir });
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // ---------- realtime (SSE) bus ----------
  const channels = new Map();
  function subscribe(channel, req, res, meta = {}) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    if (!channels.has(channel)) channels.set(channel, new Set());
    const client = { res, ...meta };
    channels.get(channel).add(client);
    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        /* ignore */
      }
    }, 25000);
    if (typeof heartbeat.unref === 'function') heartbeat.unref();
    req.on('close', () => {
      clearInterval(heartbeat);
      channels.get(channel)?.delete(client);
      if (channels.get(channel)?.size === 0) channels.delete(channel);
    });
    return client;
  }
  function publish(channel, event, data) {
    const set = channels.get(channel);
    if (!set) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of set) {
      try {
        client.res.write(payload);
      } catch {
        /* ignore broken pipe */
      }
    }
  }
  function channelSize(channel) {
    return channels.get(channel)?.size || 0;
  }

  // ---------- auth middleware ----------
  const loginAttempts = new Map();
  function tooManyAttempts(key) {
    const entry = loginAttempts.get(key);
    if (!entry) return false;
    if (Date.now() - entry.first > BAD_LOGIN_WINDOW) {
      loginAttempts.delete(key);
      return false;
    }
    return entry.count >= BAD_LOGIN_LIMIT;
  }
  function recordFailure(key) {
    const entry = loginAttempts.get(key);
    if (!entry || Date.now() - entry.first > BAD_LOGIN_WINDOW) {
      loginAttempts.set(key, { first: Date.now(), count: 1 });
    } else {
      entry.count += 1;
    }
  }

  app.use((req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const session = tokens.verify(cookies[SESSION_COOKIE]);
    if (session?.uid) {
      const user = store.data.users.find((u) => u.id === session.uid);
      if (user && !user.banned) req.user = user;
      if (user && user.banned) req.bannedUser = user;
    }
    const adminSession = tokens.verify(cookies[ADMIN_COOKIE]);
    req.isAdmin = Boolean(adminSession?.admin);
    next();
  });

  const requireUser = (req, res, next) => {
    if (req.bannedUser) return res.status(403).json({ error: 'banned', message: 'حسابك محظور حاليًا' });
    if (!req.user) return res.status(401).json({ error: 'unauthorized', message: 'يجب تسجيل الدخول أولًا' });
    next();
  };
  const requireAdmin = (req, res, next) => {
    if (!req.isAdmin) return res.status(401).json({ error: 'admin_password_required', message: 'كلمة مرور الإدارة مطلوبة' });
    next();
  };

  function adminPasswordMatches(password) {
    const stored = store.data.settings.adminPasswordHash;
    if (stored) return verifyPassword(password, stored);
    const expected = process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD;
    const a = Buffer.from(String(password ?? ''));
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  function adminPasswordSource() {
    if (store.data.settings.adminPasswordHash) return 'custom';
    if (process.env.ADMIN_PASSWORD) return 'env';
    return 'default';
  }
  function maintenanceBlock(req, res, next) {
    if (store.data.settings.maintenance && !req.isAdmin) {
      return res.status(503).json({ error: 'maintenance', message: 'التطبيق في وضع الصيانة حاليًا' });
    }
    next();
  }

  // ---------- helpers for serialization ----------
  function userRef(userId) {
    const u = store.data.users.find((x) => x.id === userId);
    return u ? { id: u.id, name: u.name, username: u.username, color: u.color } : { id: userId, name: 'مستخدم', username: 'user', color: '#94a3b8' };
  }
  const expireMoments = () => {
    const now = Date.now();
    const before = store.data.moments.length;
    store.data.moments = store.data.moments.filter((m) => new Date(m.expiresAt).getTime() > now);
    if (store.data.moments.length !== before) store.save();
  };
  function serializePost(p) {
    return {
      id: p.id,
      author: userRef(p.authorId),
      text: p.text,
      mediaUrl: p.mediaUrl || null,
      gradient: p.gradient || GRADIENTS[0],
      createdAt: p.createdAt,
      likeCount: (p.likes || []).length,
      liked: Boolean(reqUserIdHolder.value && (p.likes || []).includes(reqUserIdHolder.value)),
      comments: (p.comments || []).map((c) => ({ id: c.id, author: userRef(c.userId), text: c.text, createdAt: c.createdAt })),
    };
  }
  // small holder used by serializer (set per-request via middleware below)
  const reqUserIdHolder = { value: null };
  app.use((req, res, next) => {
    reqUserIdHolder.value = req.user?.id || null;
    next();
  });
  function serializeReel(r) {
    return {
      id: r.id,
      author: userRef(r.authorId),
      caption: r.caption,
      videoUrl: r.videoUrl || null,
      embedUrl: r.embedUrl || null,
      source: r.source || 'upload',
      gradient: r.gradient || GRADIENTS[0],
      views: r.views || 0,
      likeCount: (r.likes || []).length,
      liked: Boolean(reqUserIdHolder.value && (r.likes || []).includes(reqUserIdHolder.value)),
      createdAt: r.createdAt,
    };
  }
  function serializeRoom(r) {
    return {
      id: r.id,
      title: r.title,
      topic: r.topic,
      owner: userRef(r.ownerId),
      ownerId: r.ownerId,
      active: r.active !== false,
      memberCount: (r.members || []).length,
      members: (r.members || []).map(userRef),
      live: channelSize(`room:${r.id}`),
      createdAt: r.createdAt,
    };
  }
  function serializeLive(l) {
    return {
      id: l.id,
      title: l.title,
      host: userRef(l.hostId),
      hostId: l.hostId,
      active: Boolean(l.active),
      viewers: l.active ? Math.max(channelSize(`live:${l.id}`) - 1, 0) : 0,
      createdAt: l.createdAt,
    };
  }

  // ---------- app settings / status (public) ----------
  app.get('/api/status', (req, res) => {
    const s = store.data.settings;
    res.json({
      appName: s.appName,
      tagline: s.tagline,
      maintenance: Boolean(s.maintenance),
      allowRegistration: s.allowRegistration !== false,
      user: req.user ? publicUser(req.user) : null,
      adminSession: req.isAdmin,
      integrations: integrationStatus(),
      storage: integrationStatus().storage,
      ai: integrationStatus().ai,
    });
  });

  function integrationStatus() {
    const googleConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    const providers = DEFAULT_PROVIDERS.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      freeQuota: p.freeQuota,
      envKeys: p.envKeys,
      connected: p.id === 'local' ? true : p.envKeys.every((k) => Boolean(process.env[k])),
      active: store.data.settings.storageProvider === p.id,
    }));
    return {
      google: {
        configured: googleConfigured,
        status: googleConfigured ? 'connected' : 'needs_setup',
        requiredEnv: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        redirectPath: '/api/integrations/google/callback',
      },
      youtube: {
        configured: googleConfigured,
        status: googleConfigured ? 'connected' : 'needs_setup',
        requiredEnv: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        manualChannelLink: true,
      },
      storage: { activeProvider: store.data.settings.storageProvider, providers },
      ai: {
        configured: Boolean(process.env.OPENAI_API_KEY),
        requiredEnv: ['OPENAI_API_KEY'],
        model: process.env.AI_MODEL || 'gpt-4o-mini',
      },
    };
  }

  // ---------- auth ----------
  app.post('/api/auth/register', (req, res) => {
    if (store.data.settings.allowRegistration === false) {
      return res.status(403).json({ error: 'registration_closed', message: 'التسجيل مغلق حاليًا' });
    }
    const name = cleanText(req.body?.name, 40);
    const username = cleanText(req.body?.username, 20).toLowerCase();
    const password = String(req.body?.password ?? '');
    if (name.length < 2) return res.status(400).json({ error: 'invalid_name', message: 'الاسم قصير جدًا' });
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) {
      return res.status(400).json({ error: 'invalid_username', message: 'اسم المستخدم يجب أن يكون 3-20 حرفًا لاتينيًا أو أرقامًا' });
    }
    if (password.length < 6) return res.status(400).json({ error: 'weak_password', message: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
    if (store.data.users.some((u) => u.username === username)) {
      return res.status(409).json({ error: 'username_taken', message: 'اسم المستخدم مستخدم بالفعل' });
    }
    const user = {
      id: id('u'),
      name,
      username,
      passHash: hashPassword(password),
      color: GRADIENTS[store.data.users.length % GRADIENTS.length].match(/#[0-9a-f]{6}/i)?.[0] || '#7c3aed',
      bio: '',
      role: 'user',
      banned: false,
      createdAt: new Date().toISOString(),
    };
    store.data.users.push(user);
    store.save();
    res.cookie(SESSION_COOKIE, tokens.createSession(user.id), cookieOptions(req, 30 * 86400));
    res.status(201).json({ user: publicUser(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const key = `login:${req.ip}`;
    if (tooManyAttempts(key)) return res.status(429).json({ error: 'too_many_attempts', message: 'محاولات كثيرة، حاول بعد قليل' });
    const username = cleanText(req.body?.username, 40).toLowerCase();
    const password = String(req.body?.password ?? '');
    const user = store.data.users.find((u) => u.username === username);
    if (!user || !verifyPassword(password, user.passHash)) {
      recordFailure(key);
      return res.status(401).json({ error: 'invalid_credentials', message: 'بيانات الدخول غير صحيحة' });
    }
    if (user.banned) return res.status(403).json({ error: 'banned', message: 'هذا الحساب موقوف' });
    res.cookie(SESSION_COOKIE, tokens.createSession(user.id), cookieOptions(req, 30 * 86400));
    res.json({ user: publicUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: req.user ? publicUser(req.user) : null, adminSession: req.isAdmin });
  });

  app.patch('/api/users/me', requireUser, maintenanceBlock, (req, res) => {
    const name = cleanText(req.body?.name, 40);
    if (name && name.length >= 2) req.user.name = name;
    if (typeof req.body?.bio === 'string') req.user.bio = cleanText(req.body.bio, 160);
    store.save();
    res.json({ user: publicUser(req.user) });
  });

  app.get('/api/users', (req, res) => {
    res.json({ users: store.data.users.filter((u) => !u.banned).map(publicUser) });
  });

  // ---------- Google / YouTube integrations ----------
  app.get('/api/integrations/google/start', (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'unauthorized', message: 'سجّل الدخول أولًا' });
    const status = integrationStatus();
    if (!status.google.configured) {
      return res.status(503).json({
        error: 'needs_setup',
        message: 'ربط جوجل يحتاج إعداد بيانات OAuth',
        requiredEnv: status.google.requiredEnv,
      });
    }
    const mode = req.query.mode === 'youtube' ? 'youtube' : 'google';
    const scopes = mode === 'youtube'
      ? 'openid email profile https://www.googleapis.com/auth/youtube.readonly'
      : 'openid email profile';
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get('host')}/api/integrations/google/callback`;
    const state = tokens.createSession(`oauth:${req.user.id}:${mode}`, 1 / 24);
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes,
      access_type: 'offline',
      include_granted_scopes: 'true',
      prompt: 'consent',
      state,
    });
    res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
  });

  app.get('/api/integrations/google/callback', async (req, res) => {
    const redirect = (status) => res.redirect(`/?linked=${status}`);
    try {
      const state = tokens.verify(String(req.query.state || ''));
      const rawUid = state?.uid;
      if (!rawUid || !String(rawUid).startsWith('oauth:')) return redirect('error');
      const [, userId, mode] = String(rawUid).split(':');
      const user = store.data.users.find((u) => u.id === userId);
      if (!user || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) return redirect('error');
      const redirectUri = process.env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get('host')}/api/integrations/google/callback`;
      const tokenRes = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: String(req.query.code || ''),
          client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      if (!tokenRes.ok) return redirect('error');
      const token = await tokenRes.json();
      const infoRes = await fetchWithTimeout('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${token.access_token}` },
      });
      if (!infoRes.ok) return redirect('error');
      const info = await infoRes.json();
      user.google = { email: info.email, name: info.name, sub: info.sub, linkedAt: new Date().toISOString() };
      if (mode === 'youtube') {
        let channel = null;
        try {
          const ytRes = await fetchWithTimeout(
            'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
            { headers: { Authorization: `Bearer ${token.access_token}` } },
          );
          if (ytRes.ok) {
            const yt = await ytRes.json();
            channel = yt.items?.[0]?.snippet?.title || null;
          }
        } catch {
          /* channel lookup optional */
        }
        user.youtube = { channel: channel || info.name || 'YouTube', linkedAt: new Date().toISOString() };
      }
      store.save();
      return redirect(mode === 'youtube' ? 'youtube' : 'google');
    } catch {
      return redirect('error');
    }
  });

  app.post('/api/integrations/youtube/manual', requireUser, (req, res) => {
    const channel = cleanText(req.body?.channelUrl || req.body?.channel, 300);
    if (channel.length < 2) return res.status(400).json({ error: 'invalid_channel', message: 'اكتب اسم القناة أو رابطها' });
    const url = channel.startsWith('/') ? channel : safeUrl(channel)?.toString() || channel;
    req.user.youtube = { channel, url, linkedAt: new Date().toISOString(), method: 'manual' };
    store.save();
    res.json({ user: publicUser(req.user) });
  });

  app.post('/api/integrations/google/unlink', requireUser, (req, res) => {
    const what = cleanText(req.body?.what, 20);
    if (what === 'youtube' || what === 'all') delete req.user.youtube;
    if (what === 'google' || what === 'all') delete req.user.google;
    store.save();
    res.json({ user: publicUser(req.user) });
  });

  // ---------- feed ----------
  app.get('/api/feed', (req, res) => {
    const posts = [...store.data.posts].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(serializePost);
    res.json({ posts });
  });

  app.post('/api/feed', requireUser, maintenanceBlock, (req, res) => {
    const text = cleanText(req.body?.text, 2000);
    const mediaUrl = req.body?.mediaUrl ? cleanText(req.body.mediaUrl, 500) : null;
    if (!text && !mediaUrl) return res.status(400).json({ error: 'empty_post', message: 'اكتب شيئًا أو أرفق وسيطًا' });
    if (mediaUrl && !mediaUrl.startsWith('/api/uploads/') && !safeUrl(mediaUrl)) {
      return res.status(400).json({ error: 'invalid_media', message: 'رابط الوسيط غير صالح' });
    }
    const post = {
      id: id('post'),
      authorId: req.user.id,
      text,
      mediaUrl,
      gradient: GRADIENTS[store.data.posts.length % GRADIENTS.length],
      createdAt: new Date().toISOString(),
      likes: [],
      comments: [],
    };
    store.data.posts.push(post);
    store.save();
    res.status(201).json({ post: serializePost(post) });
  });

  app.patch('/api/feed/:postId', requireUser, maintenanceBlock, (req, res) => {
    const post = store.data.posts.find((p) => p.id === req.params.postId);
    if (!post) return res.status(404).json({ error: 'not_found', message: 'المنشور غير موجود' });
    if (post.authorId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    const text = cleanText(req.body?.text, 2000);
    post.text = text;
    store.save();
    res.json({ post: serializePost(post) });
  });

  app.delete('/api/feed/:postId', requireUser, maintenanceBlock, (req, res) => {
    const post = store.data.posts.find((p) => p.id === req.params.postId);
    if (!post) return res.status(404).json({ error: 'not_found', message: 'المنشور غير موجود' });
    if (post.authorId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    store.data.posts = store.data.posts.filter((p) => p.id !== post.id);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/feed/:postId/like', requireUser, maintenanceBlock, (req, res) => {
    const post = store.data.posts.find((p) => p.id === req.params.postId);
    if (!post) return res.status(404).json({ error: 'not_found' });
    post.likes = post.likes || [];
    const idx = post.likes.indexOf(req.user.id);
    if (idx === -1) post.likes.push(req.user.id);
    else post.likes.splice(idx, 1);
    store.save();
    res.json({ post: serializePost(post) });
  });

  app.post('/api/feed/:postId/comments', requireUser, maintenanceBlock, (req, res) => {
    const post = store.data.posts.find((p) => p.id === req.params.postId);
    if (!post) return res.status(404).json({ error: 'not_found' });
    const text = cleanText(req.body?.text, 600);
    if (!text) return res.status(400).json({ error: 'empty_comment', message: 'اكتب تعليقًا' });
    post.comments = post.comments || [];
    post.comments.push({ id: id('c'), userId: req.user.id, text, createdAt: new Date().toISOString() });
    store.save();
    res.status(201).json({ post: serializePost(post) });
  });

  // ---------- reels ----------
  app.get('/api/reels', (req, res) => {
    const reels = [...store.data.reels].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(serializeReel);
    res.json({ reels });
  });

  function youtubeToEmbed(rawUrl) {
    if (!rawUrl) return null;
    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      return null;
    }
    const host = u.hostname.replace(/^www\.|^m\./, '');
    let vid = null;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') vid = u.searchParams.get('v');
      else if (u.pathname.startsWith('/shorts/')) vid = u.pathname.split('/')[2];
      else if (u.pathname.startsWith('/embed/') || u.pathname.startsWith('/live/')) vid = u.pathname.split('/')[2];
    } else if (host === 'youtu.be') {
      vid = u.pathname.split('/')[1];
    }
    if (!vid || !/^[A-Za-z0-9_-]{6,20}$/.test(vid)) return null;
    return `https://www.youtube.com/embed/${vid}`;
  }

  app.post('/api/reels', requireUser, maintenanceBlock, (req, res) => {
    const caption = cleanText(req.body?.caption, 400);
    const videoUrl = req.body?.videoUrl ? cleanText(req.body.videoUrl, 500) : null;
    const embedUrl = (req.body?.embedUrl ? cleanText(req.body.embedUrl, 500) : null) || youtubeToEmbed(videoUrl);
    if (!caption && !videoUrl && !embedUrl) return res.status(400).json({ error: 'empty_reel', message: 'أضف وصفًا أو فيديو' });
    if (videoUrl && !videoUrl.startsWith('/api/uploads/') && !safeUrl(videoUrl)) {
      return res.status(400).json({ error: 'invalid_video', message: 'رابط الفيديو غير صالح' });
    }
    const reel = {
      id: id('reel'),
      authorId: req.user.id,
      caption,
      videoUrl,
      embedUrl,
      source: embedUrl ? 'embed' : 'upload',
      gradient: GRADIENTS[store.data.reels.length % GRADIENTS.length],
      views: 0,
      likes: [],
      createdAt: new Date().toISOString(),
    };
    store.data.reels.push(reel);
    store.save();
    res.status(201).json({ reel: serializeReel(reel) });
  });

  app.post('/api/reels/:reelId/view', (req, res) => {
    const reel = store.data.reels.find((r) => r.id === req.params.reelId);
    if (!reel) return res.status(404).json({ error: 'not_found' });
    reel.views = (reel.views || 0) + 1;
    store.save();
    res.json({ views: reel.views });
  });

  app.post('/api/reels/:reelId/like', requireUser, maintenanceBlock, (req, res) => {
    const reel = store.data.reels.find((r) => r.id === req.params.reelId);
    if (!reel) return res.status(404).json({ error: 'not_found' });
    reel.likes = reel.likes || [];
    const idx = reel.likes.indexOf(req.user.id);
    if (idx === -1) reel.likes.push(req.user.id);
    else reel.likes.splice(idx, 1);
    store.save();
    res.json({ reel: serializeReel(reel) });
  });

  app.delete('/api/reels/:reelId', requireUser, maintenanceBlock, (req, res) => {
    const reel = store.data.reels.find((r) => r.id === req.params.reelId);
    if (!reel) return res.status(404).json({ error: 'not_found' });
    if (reel.authorId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    store.data.reels = store.data.reels.filter((r) => r.id !== reel.id);
    store.save();
    res.json({ ok: true });
  });

  // ---------- moments (stories, 24h) ----------
  app.get('/api/moments', (req, res) => {
    expireMoments();
    const moments = [...store.data.moments]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((m) => ({ id: m.id, author: userRef(m.authorId), text: m.text, bg: m.bg, createdAt: m.createdAt, expiresAt: m.expiresAt, mine: m.authorId === req.user?.id }));
    res.json({ moments });
  });

  app.post('/api/moments', requireUser, maintenanceBlock, (req, res) => {
    const text = cleanText(req.body?.text, 200);
    if (!text) return res.status(400).json({ error: 'empty_moment', message: 'اكتب نص اللحظة' });
    const bg = cleanText(req.body?.bg, 120) || GRADIENTS[Math.floor(Math.random() * GRADIENTS.length)];
    const now = Date.now();
    const moment = {
      id: id('moment'),
      authorId: req.user.id,
      text,
      bg: bg.startsWith('linear-gradient') ? bg : GRADIENTS[0],
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 24 * 36e5).toISOString(),
    };
    store.data.moments.push(moment);
    store.save();
    res.status(201).json({ moment: { id: moment.id, author: userRef(moment.authorId), text: moment.text, bg: moment.bg, createdAt: moment.createdAt, expiresAt: moment.expiresAt, mine: true } });
  });

  app.delete('/api/moments/:momentId', requireUser, maintenanceBlock, (req, res) => {
    const moment = store.data.moments.find((m) => m.id === req.params.momentId);
    if (!moment) return res.status(404).json({ error: 'not_found' });
    if (moment.authorId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    store.data.moments = store.data.moments.filter((m) => m.id !== moment.id);
    store.save();
    res.json({ ok: true });
  });

  // ---------- voice rooms (with live text/presence) ----------
  app.get('/api/rooms', (req, res) => {
    res.json({ rooms: [...store.data.rooms].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(serializeRoom) });
  });

  app.post('/api/rooms', requireUser, maintenanceBlock, (req, res) => {
    const title = cleanText(req.body?.title, 80);
    const topic = cleanText(req.body?.topic, 160);
    if (title.length < 2) return res.status(400).json({ error: 'invalid_title', message: 'اكتب عنوانًا للغرفة' });
    const room = {
      id: id('room'),
      ownerId: req.user.id,
      title,
      topic,
      createdAt: new Date().toISOString(),
      active: true,
      members: [req.user.id],
      messages: [],
    };
    store.data.rooms.push(room);
    store.save();
    res.status(201).json({ room: serializeRoom(room) });
  });

  app.get('/api/rooms/:roomId', requireUser, (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found', message: 'الغرفة غير موجودة' });
    res.json({
      room: serializeRoom(room),
      messages: (room.messages || []).slice(-100).map((m) => ({ id: m.id, user: userRef(m.userId), text: m.text, at: m.at })),
    });
  });

  app.post('/api/rooms/:roomId/join', requireUser, maintenanceBlock, (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    room.members = room.members || [];
    if (!room.members.includes(req.user.id)) {
      room.members.push(req.user.id);
      store.save();
      publish(`room:${room.id}`, 'presence', { members: room.members.map(userRef), live: channelSize(`room:${room.id}`) });
    }
    res.json({ room: serializeRoom(room) });
  });

  app.post('/api/rooms/:roomId/leave', requireUser, (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    room.members = (room.members || []).filter((m) => m !== req.user.id);
    store.save();
    publish(`room:${room.id}`, 'presence', { members: room.members.map(userRef), live: channelSize(`room:${room.id}`) });
    res.json({ ok: true });
  });

  app.get('/api/rooms/:roomId/stream', requireUser, (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    const connId = id('rconn');
    const client = subscribe(`room:${room.id}`, req, res, { userId: req.user.id, connId });
    res.write(`event: ready\ndata: ${JSON.stringify({ connId, userId: req.user.id })}\n\n`);
    res.write(`event: presence\ndata: ${JSON.stringify({ members: (room.members || []).map(userRef), live: channelSize(`room:${room.id}`) })}\n\n`);
    req.on('close', () => {
      publish(`room:${room.id}`, 'presence', { members: (room.members || []).map(userRef), live: channelSize(`room:${room.id}`) });
    });
    void client;
  });

  app.post('/api/rooms/:roomId/messages', requireUser, maintenanceBlock, (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    const text = cleanText(req.body?.text, 600);
    if (!text) return res.status(400).json({ error: 'empty_message', message: 'اكتب رسالة' });
    const msg = { id: id('rm'), userId: req.user.id, text, at: new Date().toISOString() };
    room.messages = room.messages || [];
    room.messages.push(msg);
    if (room.messages.length > 300) room.messages = room.messages.slice(-300);
    store.save();
    const payload = { id: msg.id, user: userRef(msg.userId), text: msg.text, at: msg.at };
    publish(`room:${room.id}`, 'message', payload);
    res.status(201).json({ message: payload });
  });

  // WebRTC voice signaling relay for rooms (mesh: target '*' broadcasts to everyone else)
  app.post('/api/rooms/:roomId/signal', requireUser, (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    const target = cleanText(req.body?.target, 80);
    const payload = req.body?.payload;
    const from = cleanText(req.body?.from, 80);
    if (!target || !payload || !from) return res.status(400).json({ error: 'invalid_signal' });
    const set = channels.get(`room:${room.id}`);
    if (!set) return res.json({ ok: true, delivered: 0 });
    let delivered = 0;
    for (const client of set) {
      if (client.connId === from) continue;
      if (target !== '*' && client.connId !== target) continue;
      try {
        client.res.write(`event: signal\ndata: ${JSON.stringify({ from, to: client.connId, payload })}\n\n`);
        delivered += 1;
      } catch {
        /* ignore */
      }
    }
    res.json({ ok: true, delivered });
  });

  app.delete('/api/rooms/:roomId', requireUser, maintenanceBlock, (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    if (room.ownerId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    store.data.rooms = store.data.rooms.filter((r) => r.id !== room.id);
    store.save();
    publish(`room:${room.id}`, 'room-ended', { id: room.id });
    res.json({ ok: true });
  });

  // ---------- live streaming ----------
  app.get('/api/lives', (req, res) => {
    res.json({ lives: [...store.data.lives].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map(serializeLive) });
  });

  app.post('/api/lives', requireUser, maintenanceBlock, (req, res) => {
    const title = cleanText(req.body?.title, 100);
    if (title.length < 2) return res.status(400).json({ error: 'invalid_title', message: 'اكتب عنوانًا للبث' });
    const live = {
      id: id('live'),
      hostId: req.user.id,
      title,
      createdAt: new Date().toISOString(),
      active: false,
      messages: [],
    };
    store.data.lives.push(live);
    store.save();
    res.status(201).json({ live: serializeLive(live) });
  });

  app.post('/api/lives/:liveId/start', requireUser, maintenanceBlock, (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    if (live.hostId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    live.active = true;
    store.save();
    publish(`live:${live.id}`, 'live-started', serializeLive(live));
    res.json({ live: serializeLive(live) });
  });

  app.post('/api/lives/:liveId/end', requireUser, maintenanceBlock, (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    if (live.hostId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    live.active = false;
    store.save();
    publish(`live:${live.id}`, 'live-ended', { id: live.id });
    res.json({ live: serializeLive(live) });
  });

  app.delete('/api/lives/:liveId', requireUser, maintenanceBlock, (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    if (live.hostId !== req.user.id && !req.isAdmin) return res.status(403).json({ error: 'forbidden' });
    store.data.lives = store.data.lives.filter((l) => l.id !== live.id);
    store.save();
    publish(`live:${live.id}`, 'live-ended', { id: live.id });
    res.json({ ok: true });
  });

  app.get('/api/lives/:liveId', (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    res.json({
      live: serializeLive(live),
      messages: (live.messages || []).slice(-100).map((m) => ({ id: m.id, user: userRef(m.userId), text: m.text, at: m.at })),
    });
  });

  app.get('/api/lives/:liveId/stream', requireUser, (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    const channel = `live:${live.id}`;
    const connId = id('conn');
    const wantsHost = req.query.role === 'host' && (live.hostId === req.user.id || req.isAdmin);
    subscribe(channel, req, res, { userId: req.user.id, connId, host: wantsHost });
    const size = channelSize(channel);
    const viewers = Math.max(size - (live.active ? 1 : 0), 0);
    res.write(`event: ready\ndata: ${JSON.stringify({ connId, host: wantsHost, live: serializeLive(live), viewers })}\n\n`);
    if (live.active) {
      publish(channel, 'viewers', { viewers: Math.max(channelSize(channel) - 1, 0) });
      if (!wantsHost) publish(channel, 'viewer-joined', { connId, name: req.user.name });
    }
    req.on('close', () => {
      if (live.active) publish(channel, 'viewers', { viewers: Math.max(channelSize(channel) - 1, 0) });
    });
  });

  app.post('/api/lives/:liveId/chat', requireUser, maintenanceBlock, (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    const text = cleanText(req.body?.text, 600);
    if (!text) return res.status(400).json({ error: 'empty_message', message: 'اكتب رسالة' });
    const msg = { id: id('lc'), userId: req.user.id, text, at: new Date().toISOString() };
    live.messages = live.messages || [];
    live.messages.push(msg);
    if (live.messages.length > 300) live.messages = live.messages.slice(-300);
    store.save();
    const payload = { id: msg.id, user: userRef(msg.userId), text: msg.text, at: msg.at };
    publish(`live:${live.id}`, 'chat', payload);
    res.status(201).json({ message: payload });
  });

  // WebRTC signaling relay through SSE (host <-> viewer)
  app.post('/api/lives/:liveId/signal', requireUser, (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    const target = cleanText(req.body?.target, 80);
    const payload = req.body?.payload;
    if (!target || !payload) return res.status(400).json({ error: 'invalid_signal' });
    const set = channels.get(`live:${live.id}`);
    if (!set) return res.json({ ok: true, delivered: 0 });
    let delivered = 0;
    for (const client of set) {
      if (client.connId === target) {
        try {
          client.res.write(`event: signal\ndata: ${JSON.stringify({ from: req.body?.from || null, payload })}\n\n`);
          delivered += 1;
        } catch {
          /* ignore */
        }
      }
    }
    res.json({ ok: true, delivered });
  });

  // ---------- chat (1-1) ----------
  function serializeConversation(c, viewerId) {
    const peerId = (c.participants || []).find((p) => p !== viewerId);
    const peerUser = store.data.users.find((u) => u.id === peerId);
    const last = c.messages?.[c.messages.length - 1];
    return {
      id: c.id,
      peer: peerUser ? publicUser(peerUser) : null,
      lastMessage: last ? { text: last.text, at: last.at, mine: last.userId === viewerId } : null,
      updatedAt: c.updatedAt,
    };
  }

  app.get('/api/chat/users', requireUser, (req, res) => {
    const q = cleanText(req.query.q, 40).toLowerCase();
    const users = store.data.users
      .filter((u) => u.id !== req.user.id && !u.banned)
      .filter((u) => !q || u.name.toLowerCase().includes(q) || u.username.includes(q))
      .slice(0, 30)
      .map(publicUser);
    res.json({ users });
  });

  app.get('/api/chat/conversations', requireUser, (req, res) => {
    const convs = store.data.conversations
      .filter((c) => (c.participants || []).includes(req.user.id))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      .map((c) => serializeConversation(c, req.user.id));
    res.json({ conversations: convs });
  });

  app.post('/api/chat/conversations', requireUser, maintenanceBlock, (req, res) => {
    const peerId = cleanText(req.body?.userId, 60);
    if (!peerId || peerId === req.user.id) return res.status(400).json({ error: 'invalid_peer' });
    const peer = store.data.users.find((u) => u.id === peerId && !u.banned);
    if (!peer) return res.status(404).json({ error: 'not_found', message: 'المستخدم غير موجود' });
    let conv = store.data.conversations.find(
      (c) => c.participants?.length === 2 && c.participants.includes(req.user.id) && c.participants.includes(peerId),
    );
    if (!conv) {
      conv = { id: id('conv'), participants: [req.user.id, peerId], messages: [], updatedAt: new Date().toISOString() };
      store.data.conversations.push(conv);
      store.save();
    }
    res.json({ conversation: serializeConversation(conv, req.user.id) });
  });

  app.get('/api/chat/conversations/:convId', requireUser, (req, res) => {
    const conv = store.data.conversations.find((c) => c.id === req.params.convId);
    if (!conv) return res.status(404).json({ error: 'not_found' });
    if (!conv.participants.includes(req.user.id)) return res.status(403).json({ error: 'forbidden' });
    res.json({
      conversation: serializeConversation(conv, req.user.id),
      messages: (conv.messages || []).map((m) => ({ id: m.id, userId: m.userId, text: m.text, at: m.at, mine: m.userId === req.user.id })).slice(-200),
    });
  });

  app.post('/api/chat/conversations/:convId/messages', requireUser, maintenanceBlock, (req, res) => {
    const conv = store.data.conversations.find((c) => c.id === req.params.convId);
    if (!conv) return res.status(404).json({ error: 'not_found' });
    if (!conv.participants.includes(req.user.id)) return res.status(403).json({ error: 'forbidden' });
    const text = cleanText(req.body?.text, 1000);
    if (!text) return res.status(400).json({ error: 'empty_message', message: 'اكتب رسالة' });
    const msg = { id: id('msg'), userId: req.user.id, text, at: new Date().toISOString() };
    conv.messages = conv.messages || [];
    conv.messages.push(msg);
    conv.updatedAt = new Date().toISOString();
    store.save();
    const payload = { conversationId: conv.id, id: msg.id, userId: msg.userId, text: msg.text, at: msg.at, user: userRef(msg.userId) };
    publish(`conv:${conv.id}`, 'message', payload);
    for (const p of conv.participants) publish(`user:${p}`, 'message', payload);
    res.status(201).json({ message: { ...payload, mine: true } });
  });

  app.get('/api/chat/stream', requireUser, (req, res) => {
    subscribe(`user:${req.user.id}`, req, res);
  });

  // ---------- explorer: embeddable sites + resources ----------
  app.get('/api/explorer/sites', (req, res) => {
    res.json({ sites: store.data.sites });
  });

  app.get('/api/resources', (req, res) => {
    res.json({ resources: store.data.resources });
  });

  app.get('/api/explorer/resources', (req, res) => {
    res.json({ resources: store.data.resources });
  });

  app.post('/api/explorer/probe', async (req, res) => {
    const url = safeUrl(req.body?.url);
    if (!url) return res.status(400).json({ error: 'invalid_url', message: 'أدخل رابطًا صحيحًا يبدأ بـ http أو https' });
    try {
      const upstream = await fetchWithTimeout(url.toString(), {
        method: 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': 'GoodTeenEmbedProbe/1.0' },
      }, 6000);
      try {
        await upstream.body?.cancel();
      } catch {
        /* ignore */
      }
      const xfo = (upstream.headers.get('x-frame-options') || '').toLowerCase();
      const csp = (upstream.headers.get('content-security-policy') || '').toLowerCase();
      let embeddable = true;
      let reason = 'site_allows_embedding';
      if (xfo.includes('deny') || xfo.includes('sameorigin')) {
        embeddable = false;
        reason = 'x_frame_options';
      }
      if (csp.includes('frame-ancestors')) {
        const directive = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('frame-ancestors')) || '';
        if (!directive.includes('*') && !directive.includes('http')) {
          embeddable = false;
          reason = 'csp_frame_ancestors';
        }
      }
      res.json({
        url: url.toString(),
        embeddable,
        reason,
        status: upstream.status,
        headers: { xFrameOptions: xfo || null, cspFrameAncestors: csp.includes('frame-ancestors') ? true : false },
      });
    } catch (err) {
      res.json({
        url: url.toString(),
        embeddable: false,
        reason: 'network_unreachable',
        message: 'تعذّر فحص الموقع من الخادم',
        error: err.name === 'AbortError' ? 'timeout' : 'fetch_failed',
      });
    }
  });

  // ---------- AI assistant (real provider call; honest needs_setup when no key) ----------
  app.post('/api/ai/chat', requireUser, maintenanceBlock, async (req, res) => {
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({
        error: 'not_configured',
        message: 'المساعد الذكي يحتاج مفتاح OPENAI_API_KEY في إعدادات البيئة',
        requiredEnv: ['OPENAI_API_KEY'],
      });
    }
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const history = rawMessages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-12)
      .map((m) => ({ role: m.role, content: cleanText(m.content, 2000) }));
    const prompt = cleanText(req.body?.prompt, 2000);
    if (prompt) history.push({ role: 'user', content: prompt });
    if (!history.length || history[history.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'empty_prompt', message: 'اكتب سؤالك أولًا' });
    }
    const model = process.env.AI_MODEL || 'gpt-4o-mini';
    const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    try {
      const upstream = await fetchWithTimeout(
        `${base}/chat/completions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            temperature: 0.6,
            max_tokens: 700,
            messages: [
              {
                role: 'system',
                content:
                  'أنت «مساعد GoodTeen»، مساعد ذكي ودود للمراهقين. أجب بالعربية (أو بلغة المستخدم) بإجابات مفيدة ومختصرة ومحفّزة، وساعد في الدراسة والبرمجة والمشاريع والأسئلة العامة. ارفض بأدب أي طلب مؤذٍ أو غير آمن أو مخالف للقانون، ولا تطلب معلومات شخصية حساسة.',
              },
              ...history,
            ],
          }),
        },
        25000,
      );
      if (!upstream.ok) {
        const detail = await upstream.text().catch(() => '');
        console.error('[ai] upstream error', upstream.status, detail.slice(0, 200));
        return res.status(502).json({ error: 'ai_upstream_error', message: 'تعذّر الحصول على رد من مزود الذكاء الاصطناعي', status: upstream.status });
      }
      const data = await upstream.json();
      const reply = data?.choices?.[0]?.message?.content?.trim();
      if (!reply) return res.status(502).json({ error: 'ai_empty_reply', message: 'لم يصل رد من المزود' });
      res.json({ reply, model: data.model || model, provider: 'openai-compatible' });
    } catch (err) {
      console.error('[ai] request failed', err.message);
      res.status(504).json({ error: 'ai_timeout', message: 'انتهت مهلة الاتصال بمزود الذكاء الاصطناعي' });
    }
  });

  // ---------- storage / uploads with seamless cloud mirroring ----------
  function providerEnvSatisfied(p) {
    return p.id === 'local' || p.envKeys.every((k) => Boolean(process.env[k]));
  }

  async function mirrorToGoogleDrive(buffer, name, mime) {
    const tokenRes = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
        grant_type: 'refresh_token',
      }),
    }, 10000);
    if (!tokenRes.ok) throw new Error(`google token ${tokenRes.status}`);
    const { access_token: accessToken } = await tokenRes.json();
    const boundary = `gt${crypto.randomBytes(8).toString('hex')}`;
    const metadata = JSON.stringify({ name: `GoodTeen-${name}` });
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
      buffer,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const uploadRes = await fetchWithTimeout(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      },
      20000,
    );
    if (!uploadRes.ok) throw new Error(`google upload ${uploadRes.status}`);
    const data = await uploadRes.json();
    return { providerId: data.id };
  }

  async function mirrorToDropbox(buffer, name) {
    const res = await fetchWithTimeout('https://content.dropboxapi.com/2/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.DROPBOX_ACCESS_TOKEN}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({ path: `/GoodTeen/${name}`, mode: 'add', autorename: true, mute: true }),
      },
      body: buffer,
    }, 20000);
    if (!res.ok) throw new Error(`dropbox upload ${res.status}`);
    const data = await res.json();
    return { providerId: data.id };
  }

  async function mirrorToOneDrive(buffer, name) {
    const res = await fetchWithTimeout(
      `https://graph.microsoft.com/v1.0/me/drive/root:/GoodTeen/${encodeURIComponent(name)}:/content`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${process.env.ONEDRIVE_ACCESS_TOKEN}`, 'Content-Type': 'application/octet-stream' },
        body: buffer,
      },
      20000,
    );
    if (!res.ok) throw new Error(`onedrive upload ${res.status}`);
    const data = await res.json();
    return { providerId: data.id };
  }

  async function mirrorToSupabase(buffer, name, mime) {
    const base = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const bucket = process.env.SUPABASE_BUCKET || 'goodteen';
    if (!base || !key) throw new Error('supabase not configured');
    const safeName = name.replace(/[^\w.\-\u0600-\u06FF]+/g, '_').slice(0, 80);
    const objectPath = `${bucket}/GoodTeen-${Date.now()}-${safeName}`;
    const res = await fetchWithTimeout(`${base}/storage/v1/object/${objectPath.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': mime || 'application/octet-stream',
        'x-upsert': 'true',
      },
      body: buffer,
    }, 20000);
    if (!res.ok) throw new Error(`supabase upload ${res.status}`);
    return { providerId: objectPath };
  }

  async function mirrorToCloudflareR2(buffer, name, mime) {
    const endpoint = String(process.env.CLOUDFLARE_R2_ENDPOINT || '').replace(/\/+$/, '');
    const bucket = process.env.CLOUDFLARE_R2_BUCKET;
    const accessKey = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID;
    const secretKey = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
    if (!endpoint || !bucket || !accessKey || !secretKey) throw new Error('r2 not configured');
    const safeName = name.replace(/[^\w.\-]+/g, '_').slice(0, 80);
    const keyName = `GoodTeen-${Date.now()}-${safeName}`;
    const url = new URL(`${endpoint}/${bucket}/${keyName}`);
    const region = 'auto';
    const service = 's3';
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const canonicalHeaders = `host:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = `PUT\n${url.pathname}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
    const scope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${crypto.createHash('sha256').update(canonicalRequest).digest('hex')}`;
    const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
    const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), region), service), 'aws4_request');
    const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');
    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    const res = await fetchWithTimeout(url.toString(), {
      method: 'PUT',
      headers: {
        Authorization: authorization,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        'Content-Type': mime || 'application/octet-stream',
      },
      body: buffer,
    }, 20000);
    if (!res.ok) throw new Error(`r2 upload ${res.status}`);
    return { providerId: `${bucket}/${keyName}` };
  }

  async function mirrorToGitHub(buffer, name) {
    const token = process.env.GITHUB_STORAGE_TOKEN;
    const repo = process.env.GITHUB_STORAGE_REPO;
    const dir = String(process.env.GITHUB_STORAGE_PATH || 'media').replace(/^\/+|\/+$/g, '');
    if (!token || !repo) throw new Error('github storage not configured');
    const safeName = name.replace(/[^\w.\-]+/g, '_').slice(0, 80) || 'file';
    const filePath = `${dir}/GoodTeen-${Date.now()}-${safeName}`;
    const res = await fetchWithTimeout(`https://api.github.com/repos/${repo}/contents/${filePath}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message: `GoodTeen upload ${safeName}`, content: buffer.toString('base64') }),
    }, 25000);
    if (!res.ok) throw new Error(`github upload ${res.status}`);
    const data = await res.json().catch(() => ({}));
    return { providerId: data?.content?.path || filePath };
  }

  async function mirrorToTelegram(buffer, name, mime) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) throw new Error('telegram not configured');
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', `GoodTeen: ${name}`.slice(0, 900));
    form.append('document', new Blob([buffer], { type: mime || 'application/octet-stream' }), name || 'file');
    const res = await fetchWithTimeout(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form }, 25000);
    if (!res.ok) throw new Error(`telegram upload ${res.status}`);
    const data = await res.json().catch(() => ({}));
    const fileId = data?.result?.document?.file_id || data?.result?.document?.file_unique_id;
    if (!fileId) throw new Error('telegram upload rejected');
    return { providerId: fileId };
  }

  const mirrorHandlers = {
    google_drive: mirrorToGoogleDrive,
    dropbox: mirrorToDropbox,
    onedrive: mirrorToOneDrive,
    supabase: mirrorToSupabase,
    cloudflare_r2: mirrorToCloudflareR2,
    github: mirrorToGitHub,
    telegram: mirrorToTelegram,
  };

  app.get('/api/storage/providers', (req, res) => {
    res.json(integrationStatus().storage);
  });

  app.post(
    '/api/uploads',
    requireUser,
    maintenanceBlock,
    express.raw({ type: '*/*', limit: '25mb' }),
    async (req, res) => {
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!buffer.length) return res.status(400).json({ error: 'empty_file', message: 'الملف فارغ' });
      let mime = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim();
      if (mime === 'application/octet-stream') {
        try {
          const rawName = decodeURIComponent(String(req.headers['x-file-name'] || 'file'));
          if (rawName.endsWith('.mp4')) mime = 'video/mp4';
          else if (rawName.endsWith('.webm')) mime = 'video/webm';
          else if (rawName.endsWith('.png')) mime = 'image/png';
          else if (rawName.endsWith('.jpg') || rawName.endsWith('.jpeg')) mime = 'image/jpeg';
          else if (rawName.endsWith('.mp3')) mime = 'audio/mpeg';
        } catch {
          /* ignore */
        }
      }
      const ext = MIME_EXT[mime];
      if (!ext) return res.status(415).json({ error: 'unsupported_type', message: 'نوع الملف غير مدعوم' });
      let originalName = 'file';
      try {
        originalName = cleanText(decodeURIComponent(String(req.headers['x-file-name'] || 'file')), 120) || 'file';
      } catch {
        originalName = 'file';
      }
      const mediaId = id('media');
      const storedName = `${mediaId}${ext}`;
      fs.writeFileSync(path.join(uploadsDir, storedName), buffer);

      const configuredMirrors = DEFAULT_PROVIDERS.filter((p) => p.id !== 'local' && mirrorHandlers[p.id] && providerEnvSatisfied(p));
      const mirrors = [];
      for (const p of configuredMirrors) {
        try {
          const result = await mirrorHandlers[p.id](buffer, originalName, mime);
          mirrors.push({ provider: p.id, ok: true, providerId: result?.providerId || null });
        } catch (err) {
          mirrors.push({ provider: p.id, ok: false, error: err.message });
        }
      }
      const record = {
        id: mediaId,
        name: originalName,
        mime,
        size: buffer.length,
        storedName,
        ownerId: req.user.id,
        provider: 'local',
        mirrors,
        createdAt: new Date().toISOString(),
      };
      store.data.media.push(record);
      store.save();
      res.status(201).json({
        media: {
          id: record.id,
          url: `/api/uploads/${record.id}`,
          name: record.name,
          mime: record.mime,
          size: record.size,
          mirrors: mirrors.map((m) => ({ provider: m.provider, ok: m.ok })),
        },
      });
    },
  );

  app.get('/api/uploads/:mediaId', (req, res) => {
    const record = store.data.media.find((m) => m.id === req.params.mediaId);
    if (!record) return res.status(404).json({ error: 'not_found' });
    const filePath = path.join(uploadsDir, record.storedName);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'not_found' });
    res.setHeader('Content-Type', record.mime);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(record.name)}"`);
    res.sendFile(filePath);
  });

  // ---------- admin (password-gated) ----------
  app.post('/api/admin/login', (req, res) => {
    const key = `admin:${req.ip}`;
    if (tooManyAttempts(key)) return res.status(429).json({ error: 'too_many_attempts', message: 'محاولات كثيرة، انتظر قليلًا' });
    const password = String(req.body?.password ?? '');
    if (!adminPasswordMatches(password)) {
      recordFailure(key);
      return res.status(403).json({ error: 'invalid_password', message: 'كلمة مرور الإدارة غير صحيحة' });
    }
    res.cookie(ADMIN_COOKIE, tokens.createAdminSession(12), cookieOptions(req, 12 * 3600));
    res.json({ ok: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    res.clearCookie(ADMIN_COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/admin/session', (req, res) => {
    res.json({ authenticated: req.isAdmin });
  });

  app.use('/api/admin', requireAdmin);

  app.get('/api/admin/overview', (req, res) => {
    const storageBytes = store.data.media.reduce((sum, m) => sum + (m.size || 0), 0);
    res.json({
      stats: {
        users: store.data.users.length,
        posts: store.data.posts.length,
        reels: store.data.reels.length,
        moments: store.data.moments.length,
        rooms: store.data.rooms.length,
        lives: store.data.lives.length,
        resources: store.data.resources.length,
        sites: store.data.sites.length,
        media: store.data.media.length,
        storageBytes,
      },
      settings: {
        appName: store.data.settings.appName,
        tagline: store.data.settings.tagline,
        allowRegistration: store.data.settings.allowRegistration !== false,
        maintenance: Boolean(store.data.settings.maintenance),
        storageProvider: store.data.settings.storageProvider,
      },
      adminPasswordSource: adminPasswordSource(),
      integrations: integrationStatus(),
      recentUsers: store.data.users.slice(-8).reverse().map(publicUser),
    });
  });

  // admin users
  app.get('/api/admin/users', (req, res) => {
    res.json({
      users: store.data.users.map((u) => ({
        ...publicUser(u),
        banned: Boolean(u.banned),
        hasPassword: Boolean(u.passHash),
      })),
    });
  });

  app.post('/api/admin/users', (req, res) => {
    const name = cleanText(req.body?.name, 40);
    const username = cleanText(req.body?.username, 20).toLowerCase();
    const password = String(req.body?.password ?? '');
    if (name.length < 2) return res.status(400).json({ error: 'invalid_name' });
    if (!/^[a-z0-9_.]{3,20}$/.test(username)) return res.status(400).json({ error: 'invalid_username', message: 'اسم مستخدم غير صالح' });
    if (password.length < 6) return res.status(400).json({ error: 'weak_password', message: 'كلمة المرور 6 أحرف على الأقل' });
    if (store.data.users.some((u) => u.username === username)) return res.status(409).json({ error: 'username_taken' });
    const user = {
      id: id('u'),
      name,
      username,
      passHash: hashPassword(password),
      color: '#7c3aed',
      bio: '',
      role: cleanText(req.body?.role, 10) === 'admin' ? 'admin' : 'user',
      banned: false,
      createdAt: new Date().toISOString(),
    };
    store.data.users.push(user);
    store.save();
    res.status(201).json({ user: publicUser(user) });
  });

  app.patch('/api/admin/users/:userId', (req, res) => {
    const user = store.data.users.find((u) => u.id === req.params.userId);
    if (!user) return res.status(404).json({ error: 'not_found' });
    if (typeof req.body?.name === 'string' && cleanText(req.body.name, 40).length >= 2) user.name = cleanText(req.body.name, 40);
    if (typeof req.body?.bio === 'string') user.bio = cleanText(req.body.bio, 160);
    if (req.body?.role === 'admin' || req.body?.role === 'user') user.role = req.body.role;
    if (typeof req.body?.banned === 'boolean') user.banned = req.body.banned;
    if (typeof req.body?.password === 'string' && req.body.password.length >= 6) user.passHash = hashPassword(req.body.password);
    store.save();
    res.json({ user: { ...publicUser(user), banned: Boolean(user.banned) } });
  });

  app.delete('/api/admin/users/:userId', (req, res) => {
    const user = store.data.users.find((u) => u.id === req.params.userId);
    if (!user) return res.status(404).json({ error: 'not_found' });
    if (req.user?.id === user.id) return res.status(400).json({ error: 'cannot_delete_self', message: 'لا يمكنك حذف حسابك الحالي' });
    store.data.users = store.data.users.filter((u) => u.id !== user.id);
    store.data.posts = store.data.posts.filter((p) => p.authorId !== user.id);
    store.data.reels = store.data.reels.filter((r) => r.authorId !== user.id);
    store.data.moments = store.data.moments.filter((m) => m.authorId !== user.id);
    store.data.rooms = store.data.rooms.filter((r) => r.ownerId !== user.id);
    store.data.lives = store.data.lives.filter((l) => l.hostId !== user.id);
    store.data.conversations = store.data.conversations.filter((c) => !c.participants.includes(user.id));
    store.save();
    res.json({ ok: true });
  });

  // admin content moderation (full control: delete / edit anything)
  app.get('/api/admin/content', (req, res) => {
    const byNew = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
    res.json({
      posts: [...store.data.posts].sort(byNew).map((p) => ({ id: p.id, text: p.text, mediaUrl: p.mediaUrl || null, author: userRef(p.authorId), createdAt: p.createdAt, likeCount: (p.likes || []).length, commentCount: (p.comments || []).length })),
      reels: [...store.data.reels].sort(byNew).map((r) => ({ id: r.id, caption: r.caption, videoUrl: r.videoUrl || null, embedUrl: r.embedUrl || null, author: userRef(r.authorId), createdAt: r.createdAt, views: r.views || 0, likeCount: (r.likes || []).length })),
      moments: [...store.data.moments].sort(byNew).map((m) => ({ id: m.id, text: m.text, author: userRef(m.authorId), createdAt: m.createdAt, expiresAt: m.expiresAt })),
      rooms: store.data.rooms.map(serializeRoom),
      lives: store.data.lives.map(serializeLive),
    });
  });

  app.delete('/api/admin/posts/:postId', (req, res) => {
    const before = store.data.posts.length;
    store.data.posts = store.data.posts.filter((p) => p.id !== req.params.postId);
    if (store.data.posts.length === before) return res.status(404).json({ error: 'not_found' });
    store.save();
    res.json({ ok: true });
  });
  app.patch('/api/admin/posts/:postId', (req, res) => {
    const post = store.data.posts.find((p) => p.id === req.params.postId);
    if (!post) return res.status(404).json({ error: 'not_found' });
    if (typeof req.body?.text === 'string') post.text = cleanText(req.body.text, 2000);
    store.save();
    res.json({ ok: true, post: serializePost(post) });
  });

  app.delete('/api/admin/reels/:reelId', (req, res) => {
    const before = store.data.reels.length;
    store.data.reels = store.data.reels.filter((r) => r.id !== req.params.reelId);
    if (store.data.reels.length === before) return res.status(404).json({ error: 'not_found' });
    store.save();
    res.json({ ok: true });
  });
  app.patch('/api/admin/reels/:reelId', (req, res) => {
    const reel = store.data.reels.find((r) => r.id === req.params.reelId);
    if (!reel) return res.status(404).json({ error: 'not_found' });
    if (typeof req.body?.caption === 'string') reel.caption = cleanText(req.body.caption, 400);
    store.save();
    res.json({ ok: true, reel: serializeReel(reel) });
  });

  app.delete('/api/admin/moments/:momentId', (req, res) => {
    const before = store.data.moments.length;
    store.data.moments = store.data.moments.filter((m) => m.id !== req.params.momentId);
    if (store.data.moments.length === before) return res.status(404).json({ error: 'not_found' });
    store.save();
    res.json({ ok: true });
  });

  app.delete('/api/admin/rooms/:roomId', (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    store.data.rooms = store.data.rooms.filter((r) => r.id !== room.id);
    store.save();
    publish(`room:${room.id}`, 'room-ended', { id: room.id });
    res.json({ ok: true });
  });
  app.patch('/api/admin/rooms/:roomId', (req, res) => {
    const room = store.data.rooms.find((r) => r.id === req.params.roomId);
    if (!room) return res.status(404).json({ error: 'not_found' });
    if (typeof req.body?.title === 'string') room.title = cleanText(req.body.title, 80);
    if (typeof req.body?.topic === 'string') room.topic = cleanText(req.body.topic, 160);
    store.save();
    res.json({ ok: true, room: serializeRoom(room) });
  });

  app.delete('/api/admin/lives/:liveId', (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    store.data.lives = store.data.lives.filter((l) => l.id !== live.id);
    store.save();
    publish(`live:${live.id}`, 'live-ended', { id: live.id });
    res.json({ ok: true });
  });
  app.patch('/api/admin/lives/:liveId', (req, res) => {
    const live = store.data.lives.find((l) => l.id === req.params.liveId);
    if (!live) return res.status(404).json({ error: 'not_found' });
    if (typeof req.body?.title === 'string') live.title = cleanText(req.body.title, 100);
    if (typeof req.body?.active === 'boolean') live.active = req.body.active;
    store.save();
    res.json({ ok: true, live: serializeLive(live) });
  });

  // admin resources (10 curated teen sites)
  app.post('/api/admin/resources', (req, res) => {
    const title = cleanText(req.body?.title, 80);
    const url = safeUrl(req.body?.url);
    if (!title || !url) return res.status(400).json({ error: 'invalid_resource', message: 'العنوان والرابط مطلوبان' });
    const resource = {
      id: id('res'),
      title,
      url: url.toString(),
      description: cleanText(req.body?.description, 200),
      category: cleanText(req.body?.category, 40) || 'عام',
      icon: cleanText(req.body?.icon, 8) || '🔗',
    };
    store.data.resources.push(resource);
    store.save();
    res.status(201).json({ resource });
  });
  app.patch('/api/admin/resources/:resourceId', (req, res) => {
    const r = store.data.resources.find((x) => x.id === req.params.resourceId);
    if (!r) return res.status(404).json({ error: 'not_found' });
    if (typeof req.body?.title === 'string' && cleanText(req.body.title, 80)) r.title = cleanText(req.body.title, 80);
    if (req.body?.url) {
      const u = safeUrl(req.body.url);
      if (!u) return res.status(400).json({ error: 'invalid_url' });
      r.url = u.toString();
    }
    if (typeof req.body?.description === 'string') r.description = cleanText(req.body.description, 200);
    if (typeof req.body?.category === 'string') r.category = cleanText(req.body.category, 40);
    if (typeof req.body?.icon === 'string') r.icon = cleanText(req.body.icon, 8);
    store.save();
    res.json({ resource: r });
  });
  app.delete('/api/admin/resources/:resourceId', (req, res) => {
    const before = store.data.resources.length;
    store.data.resources = store.data.resources.filter((x) => x.id !== req.params.resourceId);
    if (store.data.resources.length === before) return res.status(404).json({ error: 'not_found' });
    store.save();
    res.json({ ok: true });
  });

  // admin embedded-sites registry
  app.post('/api/admin/sites', (req, res) => {
    const title = cleanText(req.body?.title, 60);
    const url = safeUrl(req.body?.url);
    if (!title || !url) return res.status(400).json({ error: 'invalid_site', message: 'العنوان والرابط مطلوبان' });
    const site = {
      id: id('site'),
      title,
      url: url.toString(),
      category: cleanText(req.body?.category, 40) || 'عام',
      frame: ['allowed', 'blocked', 'unknown'].includes(req.body?.frame) ? req.body.frame : 'unknown',
    };
    store.data.sites.push(site);
    store.save();
    res.status(201).json({ site });
  });
  app.patch('/api/admin/sites/:siteId', (req, res) => {
    const s = store.data.sites.find((x) => x.id === req.params.siteId);
    if (!s) return res.status(404).json({ error: 'not_found' });
    if (typeof req.body?.title === 'string' && cleanText(req.body.title, 60)) s.title = cleanText(req.body.title, 60);
    if (req.body?.url) {
      const u = safeUrl(req.body.url);
      if (!u) return res.status(400).json({ error: 'invalid_url' });
      s.url = u.toString();
    }
    if (typeof req.body?.category === 'string') s.category = cleanText(req.body.category, 40);
    if (['allowed', 'blocked', 'unknown'].includes(req.body?.frame)) s.frame = req.body.frame;
    store.save();
    res.json({ site: s });
  });
  app.delete('/api/admin/sites/:siteId', (req, res) => {
    const before = store.data.sites.length;
    store.data.sites = store.data.sites.filter((x) => x.id !== req.params.siteId);
    if (store.data.sites.length === before) return res.status(404).json({ error: 'not_found' });
    store.save();
    res.json({ ok: true });
  });

  // admin settings & password
  app.patch('/api/admin/settings', (req, res) => {
    const s = store.data.settings;
    if (typeof req.body?.appName === 'string' && cleanText(req.body.appName, 40)) s.appName = cleanText(req.body.appName, 40);
    if (typeof req.body?.tagline === 'string') s.tagline = cleanText(req.body.tagline, 120);
    if (typeof req.body?.allowRegistration === 'boolean') s.allowRegistration = req.body.allowRegistration;
    if (typeof req.body?.maintenance === 'boolean') s.maintenance = req.body.maintenance;
    if (typeof req.body?.storageProvider === 'string' && DEFAULT_PROVIDERS.some((p) => p.id === req.body.storageProvider)) {
      s.storageProvider = req.body.storageProvider;
    }
    store.save();
    res.json({ settings: { appName: s.appName, tagline: s.tagline, allowRegistration: s.allowRegistration !== false, maintenance: Boolean(s.maintenance), storageProvider: s.storageProvider } });
  });

  app.post('/api/admin/password', (req, res) => {
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    if (!adminPasswordMatches(currentPassword)) {
      return res.status(403).json({ error: 'invalid_current_password', message: 'كلمة المرور الحالية غير صحيحة' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'weak_password', message: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' });
    }
    store.data.settings.adminPasswordHash = hashPassword(newPassword);
    store.save();
    res.json({ ok: true, adminPasswordSource: 'custom' });
  });

  app.delete('/api/admin/media/:mediaId', (req, res) => {
    const idx = store.data.media.findIndex((m) => m.id === req.params.mediaId);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    const [record] = store.data.media.splice(idx, 1);
    try {
      fs.unlinkSync(path.join(uploadsDir, record.storedName));
    } catch {
      /* ignore */
    }
    store.save();
    res.json({ ok: true });
  });

  app.get('/api/admin/media', (req, res) => {
    res.json({
      media: store.data.media.map((m) => ({ id: m.id, name: m.name, mime: m.mime, size: m.size, provider: m.provider, mirrors: m.mirrors || [], createdAt: m.createdAt, url: `/api/uploads/${m.id}` })),
    });
  });

  // ---------- static client ----------
  if (distDir && fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api\/).*/, (req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res.status(200).send('<h1>GoodTeen API</h1><p>الواجهة غير مبنية بعد. شغّل npm run build.</p>');
    });
  }

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'not_found', message: 'المسار غير موجود' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[api error]', err.message);
    const status = err.type === 'entity.too.large' ? 413 : 500;
    res.status(status).json({ error: status === 413 ? 'too_large' : 'server_error', message: status === 413 ? 'حجم البيانات كبير جدًا' : 'حدث خطأ في الخادم' });
  });

  return { app, store };
}
