import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { notifApi } from '../api'
import { useAuth } from '../auth'
import { Heart, Icon } from '../components/Icons'
import PagedFooter from '../components/PagedFooter'
import Shell from '../components/Shell'
import usePaged from '../components/usePaged'
import { timeAgo } from '../time'

const FILTERS = [['all', 'Tất cả'], ['unread', 'Chưa đọc']]

// Câu thông báo do notification-service ghép sẵn: "<ai đó> <hành động>"; in đậm phần người làm như thiết kế
const ACTION = {
  LIKE: 'đã thích bài viết của bạn',
  REPOST: 'đã đăng lại bài viết của bạn',
  FOLLOW: 'đã bắt đầu theo dõi bạn',
  REPLY: 'đã trả lời bài viết của bạn',
  MENTION: 'đã nhắc đến bạn trong một bài viết',
}

const ICON = {
  LIKE: ['like', <Heart key="i" filled size={18} />],
  REPLY: ['reply', <Icon key="i" name="comment" size={18} />],
  REPOST: ['reply', <Icon key="i" name="repost" size={18} />],
  FOLLOW: ['follow', <Icon key="i" name="userPlus" size={18} />],
  MENTION: ['follow', <Icon key="i" name="at" size={18} />],
}
const SYSTEM_ICON = ['system', <Icon key="i" name="alert" size={18} />]

function Message({ n }) {
  const action = ACTION[n.kind]
  if (action && n.message.endsWith(action)) {
    return <><strong>{n.message.slice(0, -action.length).trim()}</strong> {action}</>
  }
  return n.message
}

export default function Notifications() {
  const { me, unread, live, setUnread, refreshUnread } = useAuth()
  const [filter, setFilter] = useState('all')
  const [version, setVersion] = useState(0) // tăng sau "Đánh dấu tất cả đã đọc" để tải lại danh sách
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const list = usePaged((more) => notifApi.list({ unread: filter === 'unread' || undefined, ...more }), [filter, version])

  // Vào trang thì lấy lại số chưa đọc ngay, không chờ lượt làm mới 30 giây
  useEffect(() => { refreshUnread() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Có thông báo mới đẩy tới khi đang xem trang này thì tải lại danh sách ngay
  useEffect(() => { if (live) setVersion((v) => v + 1) }, [live])

  async function readAll() {
    setBusy(true)
    setError('')
    try {
      await notifApi.readAll()
      setUnread(0)
      setVersion((v) => v + 1)
    } catch (err) {
      setError(err.message) // không đánh dấu trên giao diện khi server chưa ghi nhận
    } finally {
      setBusy(false)
    }
  }

  function markRead(n) {
    if (n.readAt) return
    const now = new Date().toISOString()
    list.setItems((items) => items.map((x) => (x.id === n.id ? { ...x, readAt: now } : x)))
    setUnread((c) => Math.max(0, c - 1))
    notifApi.read(n.id).catch(() => {}) // lỗi thì lượt làm mới số chưa đọc kế tiếp sẽ sửa lại
  }

  function target(n) {
    if (n.postId) return `/post/${n.postId}`
    if (n.kind === 'FOLLOW') return `/u/${me.username}/followers`
    return null
  }

  return (
    <Shell active="notifications">
      <div className="noti-head">
        <div className="grow">
          <h1 className="page-title">Thông báo</h1>
          <p className="muted small">{unread > 0 ? `${unread} thông báo chưa đọc` : 'Không có thông báo chưa đọc'}</p>
        </div>
        <button type="button" className="btn btn-outline" disabled={busy || unread === 0} onClick={readAll}>
          Đánh dấu tất cả đã đọc
        </button>
        <Link to="/notifications/settings" className="icon-btn icon-btn-outline" aria-label="Cài đặt thông báo">
          <Icon name="settings" />
        </Link>
      </div>
      <div className="chips" role="group" aria-label="Lọc thông báo">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="alert-error">{error}</p>}
      {list.items.length > 0 && (
        <ul className="card noti-list">
          {list.items.map((n) => {
            const [tone, icon] = ICON[n.kind] ?? SYSTEM_ICON
            const to = target(n)
            const Row = to ? Link : n.readAt ? 'div' : 'button'
            const rowProps = to ? { to } : n.readAt ? {} : { type: 'button' }
            return (
              <li key={n.id}>
                <Row className={'noti' + (n.readAt ? '' : ' unread')} onClick={() => markRead(n)} {...rowProps}>
                  <span className={`noti-icon ${tone}`}>{icon}</span>
                  <span className="noti-body">
                    <span className="noti-text"><Message n={n} /></span>
                    <span className="muted small">{timeAgo(n.lastActivityAt ?? n.createdAt)}</span>
                  </span>
                  {!n.readAt && <span className="noti-dot"><span className="sr-only">Chưa đọc</span></span>}
                </Row>
              </li>
            )
          })}
        </ul>
      )}
      <PagedFooter p={list} empty={filter === 'unread' ? 'Không có thông báo chưa đọc.' : 'Chưa có thông báo nào.'} />
    </Shell>
  )
}
