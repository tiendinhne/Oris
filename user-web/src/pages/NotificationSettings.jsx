import { useEffect, useState } from 'react'
import { notifApi } from '../api'
import PageHead from '../components/PageHead'
import Shell from '../components/Shell'

const LABEL = { LIKE: 'Lượt thích', REPLY: 'Trả lời', REPOST: 'Đăng lại', FOLLOW: 'Người theo dõi mới', MENTION: 'Nhắc đến bạn' }

export default function NotificationSettings() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { notifApi.settings().then(setRows).catch((e) => setError(e.message)) }, [])

  async function toggle(r) {
    const enabled = !r.enabled
    setRows((old) => old.map((x) => (x.type === r.type ? { ...x, enabled } : x)))
    try { await notifApi.setSetting(r.type, { enabled }) } catch (e) {
      setError(e.message)
      setRows((old) => old.map((x) => (x.type === r.type ? { ...x, enabled: r.enabled } : x)))
    }
  }

  return (
    <Shell active="notifications">
      <PageHead title="Cài đặt thông báo" back="/notifications" />
      {error && <p role="alert" className="alert-error">{error}</p>}
      {!rows && !error && <p className="muted small center">Đang tải…</p>}
      {rows && (
        <ul className="card follow-list">
          {rows.map((r) => (
            <li key={r.type} className="follow-row">
              <span className="grow">{LABEL[r.type] || r.type}</span>
              <button type="button" role="switch" aria-checked={r.enabled} aria-label={LABEL[r.type]}
                className="switch" onClick={() => toggle(r)}><span /></button>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  )
}
