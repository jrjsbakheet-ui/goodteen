import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, uploadFile, formatTime } from '../api.js';

function PostCard({ post, ctx, onChanged }) {
  const { user, requireLogin, toast } = ctx;
  const [openComments, setOpenComments] = useState(false);
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.text);
  const [busy, setBusy] = useState(false);

  const like = async () => {
    if (!requireLogin()) return;
    try {
      const { post: updated } = await api(`/feed/${post.id}/like`, { method: 'POST' });
      onChanged(updated);
    } catch (err) {
      toast(err.message);
    }
  };
  const submitComment = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    try {
      const { post: updated } = await api(`/feed/${post.id}/comments`, { method: 'POST', body: { text: comment } });
      setComment('');
      onChanged(updated);
    } catch (err) {
      toast(err.message);
    }
  };
  const remove = async () => {
    if (!window.confirm('حذف هذا المنشور؟')) return;
    try {
      await api(`/feed/${post.id}`, { method: 'DELETE' });
      onChanged(null, post.id);
      toast('تم حذف المنشور');
    } catch (err) {
      toast(err.message);
    }
  };
  const saveEdit = async () => {
    setBusy(true);
    try {
      const { post: updated } = await api(`/feed/${post.id}`, { method: 'PATCH', body: { text: draft } });
      onChanged(updated);
      setEditing(false);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  };

  const isOwner = user && post.author.id === user.id;
  const isVideo = post.mediaUrl && /\.(mp4|webm|mov)$/i.test(post.mediaUrl);

  return (
    <article className="card">
      <div className="post-head">
        <div className="avatar" style={{ background: post.author.color }}>{post.author.name?.[0] || '؟'}</div>
        <div style={{ flex: 1 }}>
          <b>{post.author.name}</b>
          <div className="muted" dir="ltr">@{post.author.username} · {formatTime(post.createdAt)}</div>
        </div>
        {isOwner && (
          <div className="row">
            <button className="btn ghost small" onClick={() => { setEditing(!editing); setDraft(post.text); }}>✏️</button>
            <button className="btn ghost small" onClick={remove}>🗑️</button>
          </div>
        )}
      </div>

      {editing ? (
        <div style={{ marginBottom: 10 }}>
          <textarea className="input" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary small" onClick={saveEdit} disabled={busy}>حفظ</button>
            <button className="btn small" onClick={() => setEditing(false)}>إلغاء</button>
          </div>
        </div>
      ) : (
        post.text && <p className="post-text">{post.text}</p>
      )}

      {post.mediaUrl && (
        <div className="post-media">
          {isVideo ? (
            <video src={post.mediaUrl} controls preload="metadata" />
          ) : (
            <img src={post.mediaUrl} alt="" loading="lazy" />
          )}
        </div>
      )}
      {!post.mediaUrl && post.text && (
        <div className="post-gradient" style={{ background: post.gradient }}>{post.text}</div>
      )}

      <div className="post-actions">
        <button className={post.liked ? 'liked' : ''} onClick={like}>❤️ {post.likeCount || 0} إعجاب</button>
        <button onClick={() => setOpenComments(!openComments)}>💬 {post.comments.length} تعليق</button>
      </div>

      {openComments && (
        <div className="comments">
          {post.comments.map((c) => (
            <div className="comment" key={c.id}>
              <div className="avatar sm" style={{ background: c.author.color }}>{c.author.name?.[0] || '؟'}</div>
              <div className="comment-body">
                <b>{c.author.name}</b> <span className="muted">· {formatTime(c.createdAt)}</span>
                <p>{c.text}</p>
              </div>
            </div>
          ))}
          <form className="row" onSubmit={submitComment}>
            <input className="input" placeholder="اكتب تعليقًا..." value={comment} onChange={(e) => setComment(e.target.value)} />
            <button className="btn primary small" disabled={!comment.trim()}>إرسال</button>
          </form>
        </div>
      )}
    </article>
  );
}

export default function Feed({ ctx }) {
  const { user, requireLogin, toast } = ctx;
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [media, setMedia] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const { posts: list } = await api('/feed');
      setPosts(list);
    } catch (err) {
      toast(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!requireLogin()) return;
    if (!/^(image|video)\//.test(file.type)) {
      toast('اختر صورة أو فيديو فقط');
      return;
    }
    setUploading(true);
    try {
      const mediaRes = await uploadFile(file);
      setMedia(mediaRes);
    } catch (err) {
      toast(err.message);
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!requireLogin()) return;
    if (!text.trim() && !media) return;
    setPosting(true);
    try {
      const { post } = await api('/feed', { method: 'POST', body: { text, mediaUrl: media?.url || null } });
      setPosts((p) => [post, ...p]);
      setText('');
      setMedia(null);
      toast('تم نشر المنشور ✨');
    } catch (err) {
      toast(err.message);
    } finally {
      setPosting(false);
    }
  };

  const onChanged = (updated, removedId) => {
    if (removedId) setPosts((p) => p.filter((x) => x.id !== removedId));
    else if (updated) setPosts((p) => p.map((x) => (x.id === updated.id ? updated : x)));
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>الرئيسية</h2>
          <p>شارك لحظاتك وأفكارك مع أصدقائك</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <form className="composer" onSubmit={submit}>
          <div className="composer-top">
            <div className="avatar" style={{ background: user?.color || '#94a3b8' }}>{user?.name?.[0] || '؟'}</div>
            <textarea
              placeholder={user ? `بم تفكر يا ${user.name.split(' ')[0]}؟` : 'سجّل الدخول لتشارك منشورًا...'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={() => !user && requireLogin()}
              maxLength={2000}
            />
          </div>
          {media && (
            <div className="media-preview">
              {media.mime.startsWith('video') ? <video src={media.url} controls /> : <img src={media.url} alt="" />}
              <button type="button" className="btn small primary remove" onClick={() => setMedia(null)}>✕ إزالة</button>
            </div>
          )}
          <div className="composer-actions">
            <button type="button" className="btn small" onClick={() => (requireLogin() ? fileRef.current?.click() : null)} disabled={uploading}>
              {uploading ? '⏳ جارٍ الرفع...' : '🖼️ صورة / فيديو'}
            </button>
            <input ref={fileRef} type="file" accept="image/*,video/*" hidden onChange={pickFile} />
            <div className="spacer" />
            <button className="btn primary" disabled={posting || uploading || (!text.trim() && !media)}>
              {posting ? 'جارٍ النشر...' : 'نشر'}
            </button>
          </div>
        </form>
      </div>

      {loading ? (
        <div className="empty">⏳ جارٍ التحميل...</div>
      ) : posts.length === 0 ? (
        <div className="empty"><div className="big">📝</div>لا توجد منشورات بعد — كن أول من ينشر!</div>
      ) : (
        <div className="grid" style={{ gap: 14 }}>
          {posts.map((post) => (
            <PostCard key={post.id} post={post} ctx={ctx} onChanged={onChanged} />
          ))}
        </div>
      )}
    </div>
  );
}
