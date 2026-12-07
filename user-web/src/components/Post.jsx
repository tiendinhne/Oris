import { useState } from 'react'
import { Link } from 'react-router-dom'
import { postApi } from '../api'
import { useAuth } from '../auth'
import { timeAgo } from '../time'
import Avatar from './Avatar'
import { Heart, Icon } from './Icons'
import ReportDialog from './ReportDialog'

// post: PostOut từ Post Service; repostedBy: tên người đăng lại (nếu có)
export default function Post({ post: initial, repostedBy, linkReplies = true }) {
  const [p, setP] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [menu, setMenu] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [removed, setRemoved] = useState(false)
  const myId = useAuth()?.me?.id // không bọc AuthProvider (test) thì không có menu
  const name = p.author.display_name || 'Người dùng'
  const profilePath = p.author.username ? `/u/${p.author.username}` : null

  // Gọi API rồi lấy lại số đếm thật từ server (tránh lệch khi bấm nhanh)
  async function toggle(fn, on) {
    if (busy) return
    setBusy(true)
    try { setP(await fn(p.id, on)) } catch { /* giữ nguyên trạng thái cũ */ } finally { setBusy(false) }
  }

  async function remove() {
    setMenu(false)
    if (!window.confirm('Xóa bài viết này? Hành động không thể hoàn tác.')) return
    try { await postApi.remove(p.id); setRemoved(true) } catch { /* giữ nguyên bài */ }
  }
  if (removed) return null

  const images = p.media.filter((m) => m.type === 'IMAGE')
  const video = p.media.find((m) => m.type === 'VIDEO')

  return (
    <article className="card post">
      {repostedBy && <div className="post-repost"><Icon name="repost" size={15} />{repostedBy} đã đăng lại</div>}
      <div className="post-row">
        {profilePath
          ? <Link to={profilePath} aria-label={`Hồ sơ của ${name}`} style={{ textDecoration: 'none' }}><Avatar name={name} /></Link>
          : <Avatar name={name} />}
        <div className="post-body">
          <div className="post-head">
            {profilePath ? <Link to={profilePath} className="post-name">{name}</Link> : <span className="post-name">{name}</span>}
            {p.author.username && <span className="muted small">@{p.author.username}</span>}
            <span className="post-time muted small">{timeAgo(p.created_at)}{p.edited_at && ' (đã chỉnh sửa)'}</span>
            {myId && (
              <div className="post-menu">
                <button type="button" className="icon-btn" aria-label="Thêm tùy chọn" aria-expanded={menu}
                  onClick={() => setMenu((v) => !v)} onBlur={() => setTimeout(() => setMenu(false), 150)}>
                  <Icon name="more" size={20} />
                </button>
                {menu && (
                  <div className="menu" role="menu">
                    {p.author.id === myId
                      ? <button type="button" role="menuitem" className="danger" onClick={remove}>Xóa bài viết</button>
                      : <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(false); setReporting(true) }}>Báo cáo bài viết</button>}
                  </div>
                )}
              </div>
            )}
          </div>
          {p.content && <p className="post-text">{p.content}</p>}
          {images.length > 0 && (
            <div className="media-grid" style={{ gridTemplateColumns: images.length > 1 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', maxWidth: images.length > 1 ? '100%' : 280 }}>
              {images.map((m) => <img key={m.url} src={m.url} alt="Ảnh đính kèm" style={{ aspectRatio: '3 / 4', objectFit: 'cover', width: '100%', borderRadius: 12 }} />)}
            </div>
          )}
          {video && <video src={video.url} controls style={{ width: 240, maxWidth: '100%', aspectRatio: '3 / 4', borderRadius: 12, background: '#15171b' }} />}
          <div className="post-actions">
            <button type="button" className={p.liked_by_me ? 'liked' : ''} aria-pressed={p.liked_by_me}
              aria-label={`Thích, ${p.like_count} lượt`} onClick={() => toggle(postApi.like, !p.liked_by_me)}>
              <Heart filled={p.liked_by_me} />{p.like_count}
            </button>
            {p.reply_permission === 'OFF' ? (
              <span className="muted"><Icon name="commentOff" />Đã tắt trả lời</span>
            ) : linkReplies ? (
              <Link to={`/post/${p.id}`} aria-label={`Trả lời, ${p.reply_count} trả lời`}><Icon name="comment" />{p.reply_count}</Link>
            ) : (
              <span><Icon name="comment" />{p.reply_count}</span>
            )}
            <button type="button" className={p.reposted_by_me ? 'liked' : ''} aria-pressed={p.reposted_by_me}
              aria-label={`Đăng lại, ${p.repost_count} lượt`} onClick={() => toggle(postApi.repost, !p.reposted_by_me)}>
              <Icon name="repost" />{p.repost_count}
            </button>
          </div>
        </div>
      </div>
      {reporting && <ReportDialog postId={p.id} onClose={() => setReporting(false)} />}
    </article>
  )
}
