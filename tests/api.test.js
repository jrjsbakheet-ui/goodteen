import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goodteen-test-'));
delete process.env.OPENAI_API_KEY;
delete process.env.ADMIN_PASSWORD;
const { app } = createApp({ dataDir, distDir: null });

const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => {
  server.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

function makeClient() {
  const jar = new Map();
  async function req(method, p, body, headers = {}) {
    const h = { ...headers };
    if (jar.size) h.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let payload;
    if (body !== undefined && !(body instanceof Buffer)) {
      h['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    } else if (body instanceof Buffer) {
      payload = body;
    }
    const res = await fetch(`${base}${p}`, { method, headers: h, body: payload });
    const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const c of cookies) {
      const [pair] = c.split(';');
      const idx = pair.indexOf('=');
      const name = pair.slice(0, idx);
      const val = pair.slice(idx + 1);
      if (!val) jar.delete(name);
      else jar.set(name, val);
    }
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  }
  return { req, jar };
}

// Reads SSE events from a stream opened with fetch. Returns {events, waitFor, close}.
async function openSSE(pathname, cookie) {
  const controller = new AbortController();
  const res = await fetch(`${base}${pathname}`, { headers: { Cookie: cookie, Accept: 'text/event-stream' }, signal: controller.signal });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const events = [];
  const waiters = [];
  let buf = '';
  (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          const raw = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          let event = 'message';
          let data = '';
          for (const line of raw.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
          }
          if (!data) continue;
          let parsed;
          try { parsed = JSON.parse(data); } catch { parsed = data; }
          const ev = { event, data: parsed };
          events.push(ev);
          for (const w of [...waiters]) if (w.pred(ev)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(ev); }
        }
      }
    } catch { /* aborted */ }
  })();
  function waitFor(pred, timeout = 4000) {
    const existing = events.find(pred);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`SSE timeout waiting on ${pathname}; got: ${JSON.stringify(events)}`)), timeout);
      waiters.push({ pred, resolve: (ev) => { clearTimeout(t); resolve(ev); } });
    });
  }
  return { events, waitFor, close: () => controller.abort() };
}

const alice = makeClient();
const bob = makeClient();
let aliceId, bobId;
let postId;

test('status exposes honest integration, AI and storage states', async () => {
  const { status, data } = await alice.req('GET', '/api/status');
  assert.equal(status, 200);
  assert.equal(data.storage.providers.find((p) => p.id === 'local').connected, true);
  assert.ok(data.storage.providers.length >= 4, 'expected local + cloud providers');
  assert.equal(data.ai.configured, false);
  assert.deepEqual(data.ai.requiredEnv, ['OPENAI_API_KEY']);
  assert.ok(data.integrations.google, 'google integration status present');
  assert.equal(data.integrations.google.status, 'needs_setup');
  const res = await alice.req('GET', '/api/explorer/resources');
  assert.equal(res.status, 200);
  assert.ok(res.data.resources.length >= 10, 'seed must include 10 teen resources');
});

test('registration, login, session and validation', async () => {
  let r = await alice.req('POST', '/api/auth/register', { name: 'أليس', username: 'alice', password: 'secret1' });
  assert.equal(r.status, 201);
  aliceId = r.data.user.id;
  r = await bob.req('POST', '/api/auth/register', { name: 'بوب', username: 'bob', password: 'secret2' });
  assert.equal(r.status, 201);
  bobId = r.data.user.id;

  let dup = await makeClient().req('POST', '/api/auth/register', { name: 'متنكر', username: 'alice', password: 'secret1' });
  assert.equal(dup.status, 409);
  let weak = await makeClient().req('POST', '/api/auth/register', { name: 'متنكر', username: 'weak1', password: '123' });
  assert.equal(weak.status, 400);

  r = await alice.req('GET', '/api/auth/me');
  assert.equal(r.data.user.username, 'alice');

  const bad = await makeClient().req('POST', '/api/auth/login', { username: 'alice', password: 'wrongpass' });
  assert.equal(bad.status, 401);
  const good = await makeClient().req('POST', '/api/auth/login', { username: 'alice', password: 'secret1' });
  assert.equal(good.status, 200);
});

test('posts: create, feed, edit, like, comment and ownership checks', async () => {
  const anon = makeClient();
  assert.equal((await anon.req('POST', '/api/feed', { text: 'hi' })).status, 401);

  let r = await alice.req('POST', '/api/feed', { text: 'أول منشور من أليس' });
  assert.equal(r.status, 201);
  postId = r.data.post.id;

  r = await bob.req('GET', '/api/feed');
  assert.ok(r.data.posts.some((p) => p.id === postId));

  r = await bob.req('PATCH', `/api/feed/${postId}`, { text: 'hacked' });
  assert.equal(r.status, 403);
  r = await bob.req('DELETE', `/api/feed/${postId}`);
  assert.equal(r.status, 403);

  r = await alice.req('PATCH', `/api/feed/${postId}`, { text: 'منشور معدّل' });
  assert.equal(r.status, 200);
  assert.equal(r.data.post.text, 'منشور معدّل');

  r = await bob.req('POST', `/api/feed/${postId}/like`);
  assert.equal(r.status, 200);
  r = await bob.req('POST', `/api/feed/${postId}/comments`, { text: 'جميل جدًا' });
  assert.equal(r.status, 201);
  r = await alice.req('GET', '/api/feed');
  const post = r.data.posts.find((p) => p.id === postId);
  assert.equal(post.likeCount, 1);
  assert.ok(post.comments.some((c) => c.text === 'جميل جدًا'));
});

test('moments and reels: create, view, like, delete', async () => {
  let r = await alice.req('POST', '/api/moments', { text: 'لحظة سعيدة', bg: 'linear-gradient(135deg,#7c3aed,#06b6d4)' });
  assert.equal(r.status, 201);
  const momentId = r.data.moment.id;
  r = await bob.req('GET', '/api/moments');
  assert.ok(r.data.moments.some((m) => m.id === momentId));
  r = await bob.req('DELETE', `/api/moments/${momentId}`);
  assert.equal(r.status, 403);
  r = await alice.req('DELETE', `/api/moments/${momentId}`);
  assert.equal(r.status, 200);

  r = await alice.req('POST', '/api/reels', { caption: 'ريل يوتيوب', videoUrl: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' });
  assert.equal(r.status, 201);
  const reelId = r.data.reel.id;
  assert.ok(r.data.reel.embedUrl.includes('youtube.com/embed/dQw4w9WgXcQ'), 'youtube url converted to embed');
  r = await bob.req('POST', `/api/reels/${reelId}/view`);
  assert.equal(r.data.views, 1);
  r = await bob.req('POST', `/api/reels/${reelId}/like`);
  assert.equal(r.status, 200);
  r = await bob.req('GET', '/api/reels');
  const reel = r.data.reels.find((x) => x.id === reelId);
  assert.equal(reel.likeCount, 1);
  assert.equal(reel.views, 1);
});

test('realtime chat: message sent by alice arrives to bob over SSE and persists', async () => {
  const bobCookie = [...bob.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const sse = await openSSE('/api/chat/stream', bobCookie);
  try {
    await sse.waitFor((e) => e.event === 'ready' || e.event === 'connected' || e.event === 'open' || true, 1500).catch(() => {});

    let r = await alice.req('POST', '/api/chat/conversations', { userId: bobId });
    assert.equal(r.status, 200);
    const convId = r.data.conversation.id;

    r = await alice.req('POST', `/api/chat/conversations/${convId}/messages`, { text: 'مرحبًا بوب، هل تسمعني؟' });
    assert.equal(r.status, 201);

    const ev = await sse.waitFor((e) => e.event === 'message' && e.data.text === 'مرحبًا بوب، هل تسمعني؟');
    assert.equal(ev.data.conversationId, convId);
    assert.equal(ev.data.userId, aliceId);

    // outsider cannot read the conversation
    const eve = makeClient();
    await eve.req('POST', '/api/auth/register', { name: 'إيف', username: 'eve', password: 'secret3' });
    assert.equal((await eve.req('GET', `/api/chat/conversations/${convId}`)).status, 403);

    // persisted history for bob includes the message
    r = await bob.req('GET', `/api/chat/conversations/${convId}`);
    assert.equal(r.status, 200);
    assert.ok(r.data.messages.some((m) => m.text === 'مرحبًا بوب، هل تسمعني؟' && m.mine === false));

    r = await bob.req('GET', '/api/chat/conversations');
    assert.ok(r.data.conversations.some((c) => c.id === convId));
  } finally {
    sse.close();
  }
});

test('voice rooms: realtime chat, presence and WebRTC signal relay work between two users', async () => {
  let r = await alice.req('POST', '/api/rooms', { title: 'غرفة المذاكرة', topic: 'رياضيات' });
  assert.equal(r.status, 201);
  const roomId = r.data.room.id;

  const aliceCookie = [...alice.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const bobCookie = [...bob.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  await alice.req('POST', `/api/rooms/${roomId}/join`);
  const sseA = await openSSE(`/api/rooms/${roomId}/stream`, aliceCookie);
  const sseB = await openSSE(`/api/rooms/${roomId}/stream`, bobCookie);
  try {
    const readyA = await sseA.waitFor((e) => e.event === 'ready');
    const readyB = await sseB.waitFor((e) => e.event === 'ready');
    assert.ok(readyA.data.connId && readyB.data.connId);
    assert.notEqual(readyA.data.connId, readyB.data.connId);

    await bob.req('POST', `/api/rooms/${roomId}/join`);
    const presence = await sseA.waitFor((e) => e.event === 'presence' && e.data.members.some((m) => m.id === bobId));
    assert.ok(presence.data.live >= 2);

    r = await bob.req('POST', `/api/rooms/${roomId}/messages`, { text: 'أهلًا جميعًا' });
    assert.equal(r.status, 201);
    const msgEv = await sseA.waitFor((e) => e.event === 'message' && e.data.text === 'أهلًا جميعًا');
    assert.equal(msgEv.data.user.id, bobId);

    // voice signaling: bob broadcasts an offer, alice receives it tagged with bob's connId
    const sig = await bob.req('POST', `/api/rooms/${roomId}/signal`, { target: '*', from: readyB.data.connId, payload: { type: 'offer', sdp: 'fake-sdp' } });
    assert.equal(sig.status, 200);
    assert.equal(sig.data.delivered, 1);
    const sigEv = await sseA.waitFor((e) => e.event === 'signal' && e.data.payload?.type === 'offer');
    assert.equal(sigEv.data.from, readyB.data.connId);
    assert.equal(sigEv.data.to, readyA.data.connId);

    r = await alice.req('GET', `/api/rooms/${roomId}`);
    assert.ok(r.data.messages.some((m) => m.text === 'أهلًا جميعًا'));
  } finally {
    sseA.close();
    sseB.close();
  }
});

test('live streaming: start, viewer join, chat and host-viewer signaling relay', async () => {
  let r = await alice.req('POST', '/api/lives', { title: 'بث مباشر تجريبي' });
  assert.equal(r.status, 201);
  const liveId = r.data.live.id;

  const aliceCookie = [...alice.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const bobCookie = [...bob.jar].map(([k, v]) => `${k}=${v}`).join('; ');
  const hostSse = await openSSE(`/api/lives/${liveId}/stream?role=host`, aliceCookie);
  try {
    const hostReady = await hostSse.waitFor((e) => e.event === 'ready');
    assert.equal(hostReady.data.host, true);

    r = await alice.req('POST', `/api/lives/${liveId}/start`);
    assert.equal(r.status, 200);
    assert.equal(r.data.live.active, true);

    const viewerSse = await openSSE(`/api/lives/${liveId}/stream`, bobCookie);
    try {
      const viewerReady = await viewerSse.waitFor((e) => e.event === 'ready');
      assert.equal(viewerReady.data.host, false);
      await hostSse.waitFor((e) => e.event === 'viewer-joined');

      r = await bob.req('POST', `/api/lives/${liveId}/chat`, { text: 'بث رائع!' });
      assert.equal(r.status, 201);
      await hostSse.waitFor((e) => e.event === 'chat' && e.data.text === 'بث رائع!');
      await viewerSse.waitFor((e) => e.event === 'chat' && e.data.text === 'بث رائع!');

      // viewer sends answer to host connId
      r = await bob.req('POST', `/api/lives/${liveId}/signal`, { target: hostReady.data.connId, from: viewerReady.data.connId, payload: { type: 'answer', sdp: 'answer-sdp' } });
      assert.equal(r.status, 200);
      assert.equal(r.data.delivered, 1);
      const sigEv = await hostSse.waitFor((e) => e.event === 'signal' && e.data.payload?.type === 'answer');
      assert.equal(sigEv.data.from, viewerReady.data.connId);

      r = await alice.req('POST', `/api/lives/${liveId}/end`);
      assert.equal(r.data.live.active, false);
      await viewerSse.waitFor((e) => e.event === 'live-ended');
    } finally {
      viewerSse.close();
    }
  } finally {
    hostSse.close();
  }
});

test('uploads store media and serve it back', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
  const r = await alice.req('POST', '/api/uploads', png, { 'Content-Type': 'image/png', 'x-file-name': encodeURIComponent('صورة.png') });
  assert.equal(r.status, 201);
  assert.ok(r.data.media.url.startsWith('/api/uploads/'));
  const res = await fetch(`${base}${r.data.media.url}`);
  assert.equal(res.status, 200);
  const back = Buffer.from(await res.arrayBuffer());
  assert.equal(back.length, png.length);
  // unsupported type rejected
  const bad = await alice.req('POST', '/api/uploads', Buffer.from('abc'), { 'Content-Type': 'application/x-msdownload' });
  assert.equal(bad.status, 415);
});

test('AI assistant endpoint reports honest needs-setup without a key', async () => {
  const r = await alice.req('POST', '/api/ai/chat', { prompt: 'ما هي عاصمة مصر؟' });
  assert.equal(r.status, 503);
  assert.equal(r.data.error, 'not_configured');
  assert.deepEqual(r.data.requiredEnv, ['OPENAI_API_KEY']);
});

test('explorer probe rejects invalid URLs and integration endpoints behave honestly', async () => {
  let r = await alice.req('POST', '/api/explorer/probe', { url: 'not a url' });
  assert.equal(r.status, 400);

  r = await alice.req('GET', '/api/integrations/google/start');
  assert.equal(r.status, 503);
  assert.equal(r.data.error, 'needs_setup');
  assert.deepEqual(r.data.requiredEnv, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']);

  r = await alice.req('POST', '/api/integrations/youtube/manual', { channelUrl: 'https://www.youtube.com/@goodteen' });
  assert.equal(r.status, 200);
  r = await alice.req('GET', '/api/auth/me');
  assert.equal(r.data.user.youtube.url, 'https://www.youtube.com/@goodteen');
  r = await alice.req('POST', '/api/integrations/google/unlink');
  assert.equal(r.status, 200);
});

test('admin gate: password required, wrong password rejected, full control works', async () => {
  const anon = makeClient();
  // regular user without admin cookie cannot access any admin API
  let r = await alice.req('GET', '/api/admin/overview');
  assert.equal(r.status, 401);
  assert.equal(r.data.error, 'admin_password_required');
  r = await alice.req('GET', '/api/admin/users');
  assert.equal(r.status, 401);
  r = await anon.req('GET', '/api/admin/session');
  assert.equal(r.status, 200);
  assert.equal(r.data.authenticated, false);

  r = await anon.req('POST', '/api/admin/login', { password: 'wrong-password' });
  assert.equal(r.status, 403);

  r = await anon.req('POST', '/api/admin/login', { password: 'goodteen-admin' });
  assert.equal(r.status, 200);
  r = await anon.req('GET', '/api/admin/session');
  assert.equal(r.data.authenticated, true);

  // overview + stats
  r = await anon.req('GET', '/api/admin/overview');
  assert.equal(r.status, 200);
  assert.ok(r.data.stats.users >= 2);
  assert.equal(r.data.settings.appName.length > 0, true);
  assert.equal(r.data.integrations.google.status, 'needs_setup');

  // users: list, ban bob -> bob blocked from posting & login, unban
  r = await anon.req('GET', '/api/admin/users');
  assert.ok(r.data.users.some((u) => u.id === bobId));
  r = await anon.req('PATCH', `/api/admin/users/${bobId}`, { banned: true });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.banned, true);
  const blocked = await bob.req('POST', '/api/feed', { text: 'بعد الحظر' });
  assert.equal(blocked.status, 403);
  r = await anon.req('PATCH', `/api/admin/users/${bobId}`, { banned: false });
  assert.equal(r.data.user.banned, false);

  // content: list all content and delete a post as admin (control over other users' content)
  r = await anon.req('GET', '/api/admin/content');
  assert.equal(r.status, 200);
  assert.ok(r.data.posts.some((p) => p.id === postId));
  r = await anon.req('DELETE', `/api/admin/posts/${postId}`);
  assert.equal(r.status, 200);
  r = await alice.req('GET', '/api/feed');
  assert.ok(!r.data.posts.some((p) => p.id === postId));

  // resources CRUD
  r = await anon.req('POST', '/api/admin/resources', { title: 'موقع اختبار', url: 'https://example.com', description: 'وصف', category: 'تعليم', icon: '🧪' });
  assert.equal(r.status, 201);
  const resId = r.data.resource.id;
  r = await anon.req('GET', '/api/explorer/resources');
  assert.ok(r.data.resources.some((x) => x.id === resId));
  r = await anon.req('PATCH', `/api/admin/resources/${resId}`, { title: 'موقع معدّل' });
  assert.equal(r.status, 200);
  r = await anon.req('DELETE', `/api/admin/resources/${resId}`);
  assert.equal(r.status, 200);
  r = await anon.req('GET', '/api/explorer/resources');
  assert.ok(!r.data.resources.some((x) => x.id === resId));

  // sites CRUD
  r = await anon.req('POST', '/api/admin/sites', { title: 'موقع', url: 'https://example.org', description: 'وصف' });
  assert.equal(r.status, 201);
  const siteId = r.data.site.id;
  r = await anon.req('PATCH', `/api/admin/sites/${siteId}`, { title: 'موقع معدّل' });
  assert.equal(r.status, 200);
  r = await anon.req('DELETE', `/api/admin/sites/${siteId}`);
  assert.equal(r.status, 200);

  // settings: change app name -> reflected in /api/status
  r = await anon.req('PATCH', '/api/admin/settings', { appName: 'GoodTeen تجريبي', tagline: 'شعار' });
  assert.equal(r.status, 200);
  r = await anon.req('GET', '/api/status');
  assert.equal(r.data.appName, 'GoodTeen تجريبي');

  // maintenance mode blocks non-admin writes but admin can still write
  r = await anon.req('PATCH', '/api/admin/settings', { maintenance: true });
  assert.equal(r.status, 200);
  r = await alice.req('POST', '/api/feed', { text: 'أثناء الصيانة' });
  assert.equal(r.status, 503);
  // the admin can still post while maintenance is on (admin cookie + logged-in user)
  const prevAdmin = alice.jar.get('gt_admin');
  alice.jar.set('gt_admin', anon.jar.get('gt_admin'));
  r = await alice.req('POST', '/api/feed', { text: 'من الإدارة أثناء الصيانة' });
  assert.equal(r.status, 201);
  if (prevAdmin) alice.jar.set('gt_admin', prevAdmin);
  else alice.jar.delete('gt_admin');
  r = await anon.req('PATCH', '/api/admin/settings', { maintenance: false });
  assert.equal(r.status, 200);

  // media listing + delete
  r = await anon.req('GET', '/api/admin/media');
  assert.ok(r.data.media.length >= 1);
  const mediaId = r.data.media[0].id;
  r = await anon.req('DELETE', `/api/admin/media/${mediaId}`);
  assert.equal(r.status, 200);

  // password change: old password no longer works, new password does
  r = await anon.req('POST', '/api/admin/password', { currentPassword: 'goodteen-admin', newPassword: 'new-admin-pass-1' });
  assert.equal(r.status, 200);
  const anon2 = makeClient();
  r = await anon2.req('POST', '/api/admin/login', { password: 'goodteen-admin' });
  assert.equal(r.status, 403);
  r = await anon2.req('POST', '/api/admin/login', { password: 'new-admin-pass-1' });
  assert.equal(r.status, 200);
  r = await anon2.req('POST', '/api/admin/logout');
  assert.equal(r.status, 200);
  r = await anon2.req('GET', '/api/admin/overview');
  assert.equal(r.status, 401);
});
