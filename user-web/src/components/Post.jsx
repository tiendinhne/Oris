import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { feedApi, postApi } from '../api'
import { useAuth } from '../auth'
import { timeAgo } from '../time'
import Avatar from './Avatar'
import { Heart, Icon } from './Icons'
import BlockDialog from './BlockDialog'
import EditPostDialog from './EditPostDialog'
import ImageViewer from './ImageViewer'
import LikesDialog from './LikesDialog'
import PollView from './PollView'
import QuoteCard from './QuoteCard'
import QuoteDialog from './QuoteDialog'
import ReportDialog from './ReportDialog'

// Cùng quy tắc với HASHTAG_RE của post-service (#\w{1,50}); chỉ link những tag server đã ghi nhận
const TAG = /(#[\p{L}\p{M}\p{N}_]{1,50})/u

function Content({ text, hashtags }) {
  const known = new Set(hashtags)
  return text.split(TAG).map((part, i) => {
    const name = part.slice(1).toLowerCase()
    return i % 2 === 1 && known.has(name)
      ? <Link key={i} to={`/hashtag/${encodeURIComponent(name)}`} className="post-tag">{part}</Link>
      : part
  })
}

// post: PostOut từ Post Service; repostedBy: tên người đăng lại (nếu có)
// feedActions: chỉ bảng tin mới có "Ẩn bài" / "Ẩn mọi bài của người này"
export default function Post({ post: initial, repostedBy, linkReplies = true, feedActions = false, showPinned = false }) {
  const [p, setP] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [menu, setMenu] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [removed, setRemoved] = useState(false)
  const [editing, setEditing] = useState(false)
  const [blocking, setBlocking] = useState(false)
  const [showLikes, setShowLikes] = useState(false)
  const [copied, setCopied] = useState(false)
  const [quoting, setQuoting] = useState(false)
  const navigate = useNavigate()
  const [viewing, setViewing] = useState(null) // chỉ số ảnh đang phóng to
  const [hidden, setHidden] = useState(null) // 'post' | 'author': đã ẩn khỏi bảng tin, còn cho hoàn tác
  const [feedError, setFeedError] = useState('')
  const menuRef = useRef(null)
  const myId = useAuth()?.me?.id // không bọc AuthProvider (test) thì không có menu
  const name = p.author.display_name || 'Người dùng'
  const profilePath = p.author.username ? `/u/${p.author.username}` : null

  // Đóng menu khi bấm ra ngoài hoặc nhấn Esc (không dựa vào blur: nút trên Safari không nhận focus khi bấm)
  useEffect(() => {
    if (!menu) return undefined
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false) }
    const onKey = (e) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menu])

  // Gọi API rồi lấy lại số đếm thật từ server (tránh lệch khi bấm nhanh)
  async function toggle(fn, on) {
    if (busy) return
    setBusy(true)
    try { setP(await fn(p.id, on)) } catch { /* giữ nguyên trạng thái cũ */ } finally { setBusy(false) }
  }

  // Sao chép liên kết bài viết; trang http không phải localhost không có clipboard API thì hiện hộp thoại để tự chép
  async function copyLink() {
    const link = `${window.location.origin}/post/${p.id}`
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => { setCopied(false); setMenu(false) }, 1200)
    } catch {
      setMenu(false)
      window.prompt('Sao chép liên kết bài viết:', link)
    }
  }

  async function remove() {
    setMenu(false)
    if (!window.confirm('Xóa bài viết này? Hành động không thể hoàn tác.')) return
    try { await postApi.remove(p.id); setRemoved(true) } catch { /* giữ nguyên bài */ }
  }
  // Ẩn bài / ẩn mọi bài của tác giả khỏi bảng tin; thay bài bằng một dòng có nút Hoàn tác
  async function hide(kind, on) {
    setMenu(false)
    setFeedError('')
    try {
      await (kind === 'post' ? feedApi.hide(p.id, on) : feedApi.mute(p.author.id, on))
      setHidden(on ? kind : null)
    } catch (err) {
      setFeedError(err.message)
    }
  }
  if (removed) return null
  if (hidden) {
    return (
      <div className="card post-hidden muted small">
        <span className="grow">{hidden === 'post' ? 'Đã ẩn bài viết này khỏi bảng tin.' : `Đã ẩn mọi bài của @${p.author.username} khỏi bảng tin.`}</span>
        <button type="button" className="linklike" onClick={() => hide(hidden, false)}>Hoàn tác</button>
        {feedError && <span role="alert" className="bad">{feedError}</span>}
      </div>
    )
  }

  const images = p.media.filter((m) => m.type === 'IMAGE')
  const video = p.media.find((m) => m.type === 'VIDEO')

  return (
    <article className="card post">
      {showPinned && p.pinned && <div className="post-repost"><Icon name="pin" size={15} />Bài ghim</div>}
      {repostedBy && <div className="post-repost"><Icon name="repost" size={15} />{repostedBy} đã đăng lại</div>}
      <div className="post-row">
        {profilePath
          ? <Link to={profilePath} aria-label={`Hồ sơ của ${name}`} style={{ textDecoration: 'none' }}><Avatar name={name} url={p.author.avatar_url} /></Link>
          : <Avatar name={name} url={p.author.avatar_url} />}
        <div className="post-body">
          <div className="post-head">
            {profilePath ? <Link to={profilePath} className="post-name">{name}</Link> : <span className="post-name">{name}</span>}
            {p.author.username && <span className="muted small">@{p.author.username}</span>}
            <span className="post-time muted small">{timeAgo(p.created_at)}{p.edited_at && ' (đã chỉnh sửa)'}</span>
              <button type="button" className={`icon-btn post-save${p.bookmarked_by_me ? ' saved' : ''}`} aria-pressed={!!p.bookmarked_by_me}
                aria-label={p.bookmarked_by_me ? 'Bỏ lưu bài viết' : 'Lưu bài viết'} onClick={() => toggle(postApi.bookmark, !p.bookmarked_by_me)}>
                <Icon name="bookmark" style={p.bookmarked_by_me ? { fill: 'currentColor' } : undefined} />
              </button>
            {myId && (
              <div className="post-menu" ref={menuRef}>
                <button type="button" className="icon-btn" aria-label="Thêm tùy chọn" aria-expanded={menu}
                  onClick={() => setMenu((v) => !v)}>
                  <Icon name="more" size={20} />
                </button>
                {menu && (
                  <div className="menu" role="menu">
                    {(p.visibility === 'PUBLIC' || p.author.id === myId) && (
                      <button type="button" role="menuitem" onClick={() => { setMenu(false); setQuoting(true) }}>Trích dẫn bài viết</button>
                    )}
                    <button type="button" role="menuitem" onClick={copyLink}>{copied ? 'Đã sao chép ✓' : 'Sao chép liên kết'}</button>
                    {p.like_count > 0 && <button type="button" role="menuitem" onClick={() => { setMenu(false); setShowLikes(true) }}>Xem người đã thích</button>}
                    {p.author.id === myId ? (
                      <>
                        {!p.parent_id && <button type="button" role="menuitem" onClick={() => { setMenu(false); toggle(postApi.pin, !p.pinned) }}>{p.pinned ? 'Bỏ ghim khỏi trang cá nhân' : 'Ghim lên trang cá nhân'}</button>}
                        <button type="button" role="menuitem" onClick={() => { setMenu(false); setEditing(true) }}>Sửa bài viết</button>
                        <button type="button" role="menuitem" className="danger" onClick={remove}>Xóa bài viết</button>
                      </>
                    ) : (
                      <>
                        {feedActions && <button type="button" role="menuitem" onClick={() => hide('post', true)}>Ẩn bài viết này</button>}
                        {feedActions && p.author.username && <button type="button" role="menuitem" onClick={() => hide('author', true)}>Ẩn mọi bài của @{p.author.username}</button>}
                        {p.author.username && <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(false); setBlocking(true) }}>Chặn @{p.author.username}</button>}
                        <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(false); setReporting(true) }}>Báo cáo bài viết</button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          {p.content && <p className="post-text"><Content text={p.content} hashtags={p.hashtags ?? []} /></p>}
          {p.quote && <QuoteCard quote={p.quote} />}
          {p.poll && <PollView post={p} onUpdated={setP} />}
          {images.length > 0 && (
            <div className="media-grid" style={{ alignItems: 'start', gridTemplateColumns: images.length > 1 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', maxWidth: images.length > 1 ? '100%' : 420 }}>
              {images.map((m, idx) => <img key={m.url} src={m.url} alt="Ảnh đính kèm" loading="lazy" decoding="async" className="zoomable" onClick={() => setViewing(idx)} style={{ display: 'block', width: 'auto', maxWidth: '100%', height: 'auto', maxHeight: 520, borderRadius: 12, background: 'var(--line-soft)' }} />)}
            </div>
          )}
          {video && <video src={video.url} controls preload="metadata" style={{ width: 240, maxWidth: '100%', aspectRatio: '3 / 4', borderRadius: 12, background: '#15171b' }} />}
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
      {editing && <EditPostDialog post={p} onClose={() => setEditing(false)} onSaved={(u) => { setP(u); setEditing(false) }} />}
      {quoting && <QuoteDialog post={p} onClose={() => setQuoting(false)} onPosted={(q) => { setQuoting(false); navigate(`/post/${q.id}`) }} />}
      {viewing !== null && <ImageViewer images={images} start={viewing} onClose={() => setViewing(null)} />}
      {showLikes && <LikesDialog postId={p.id} onClose={() => setShowLikes(false)} />}
      {blocking && <BlockDialog username={p.author.username} onClose={() => setBlocking(false)} onBlocked={() => { setBlocking(false); setRemoved(true) }} />}
    </article>
  )
}
