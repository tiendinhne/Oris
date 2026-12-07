import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { notifApi } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icons'
import PageHead from '../components/PageHead'
import PagedFooter from '../components/PagedFooter'
import Shell from '../components/Shell'
import usePaged from '../components/usePaged'
import { timeAgo } from '../time'

export default function Notifications() {
  const nav = useNavigate()
  const { refreshUnread } = useAuth()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const list = usePaged((more) => notifApi.list({ unread: unreadOnly ? 'true' : '', ...more }), [unreadOnly])

  async function open(n) {
    if (!n.readAt) {
      await notifApi.read(n.id).catch(() => {})
      list.setItems((old) => old.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)))
      refreshUnread?.()
    }
    if (n.postId) nav(`/post/${n.postId}`)
  }

  async function readAll() {
    await notifApi.readAll().catch(() => {})
    list.setItems((old) => old.map((x) => ({ ...x, readAt: x.readAt || new Date().toISOString() })))
    refreshUnread?.()
  }

  return (
    <Shell active="notifications">
      <div className="page-head">
        <div className="follow-names grow"><h1>Thông báo</h1></div>
        <button type="button" className="btn btn-outline" onClick={readAll}><Icon name="check" size={16} />Đọc tất cả</button>
        <Link to="/notifications/settings" className="icon-btn" aria-label="Cài đặt thông báo"><Icon name="settings" /></Link>
      </div>
      <nav className="tabs" aria-label="Lọc thông báo">
        {[[false, 'Tất cả'], [true, 'Chưa đọc']].map(([v, label]) => (
          <a key={label} href="#" aria-current={unreadOnly === v ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); setUnreadOnly(v) }}>{label}</a>
        ))}
      </nav>
      {list.items.length > 0 && (
        <ul className="card notif-list">
          {list.items.map((n) => (
            <li key={n.id}>
              <button type="button" className={'notif' + (n.readAt ? '' : ' unread')} onClick={() => open(n)}>
                <span className="notif-dot" aria-hidden="true" />
                <span className="grow">
                  <span className="notif-msg">{n.message}</span>
                  <span className="muted small">{timeAgo(n.lastActivityAt || n.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <PagedFooter p={list} empty={unreadOnly ? 'Không có thông báo chưa đọc.' : 'Chưa có thông báo nào.'} />
    </Shell>
  )
}
