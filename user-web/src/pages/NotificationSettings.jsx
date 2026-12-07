import { useEffect, useState } from 'react'
import { notifApi } from '../api'
import PageHead from '../components/PageHead'
import Shell from '../components/Shell'

const ROWS = [
  ['LIKE', 'Lượt thích', 'Khi có người thích bài viết hoặc trả lời của bạn'],
  ['REPLY', 'Trả lời', 'Khi có người trả lời bạn'],
  ['REPOST', 'Đăng lại', 'Khi có người đăng lại bài viết của bạn'],
  ['FOLLOW', 'Người theo dõi mới', 'Khi có người bắt đầu theo dõi bạn'],
  ['MENTION', 'Nhắc tên', 'Khi có người nhắc @tên của bạn'],
]
// Theo dõi mới thì "chỉ từ người tôi theo dõi" không có nghĩa: thiết kế không có ô phạm vi
const NO_SCOPE = new Set(['FOLLOW'])

export default function NotificationSettings() {
  const [settings, setSettings] = useState(null) // { LIKE: {enabled, scope}, ... }
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(() => new Set())
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let ignore = false
    setLoadError('')
    notifApi.settings()
      .then((rows) => { if (!ignore) setSettings(Object.fromEntries(rows.map((r) => [r.type, r]))) })
      .catch((err) => { if (!ignore) setLoadError(err.message) })
    return () => { ignore = true }
  }, [attempt])

  // Đổi ngay trên giao diện; server từ chối thì trả lại giá trị cũ
  async function change(type, patch) {
    const before = settings[type]
    setSettings((s) => ({ ...s, [type]: { ...s[type], ...patch } }))
    setSaving((s) => new Set(s).add(type))
    setSaveError('')
    try {
      const saved = await notifApi.setSetting(type, patch)
      setSettings((s) => ({ ...s, [type]: saved }))
    } catch (err) {
      setSettings((s) => ({ ...s, [type]: before }))
      setSaveError(err.message)
    } finally {
      setSaving((s) => { const copy = new Set(s); copy.delete(type); return copy })
    }
  }

  return (
    <Shell active="notifications">
      <PageHead title="Cài đặt thông báo" sub="Tắt một loại thì bạn sẽ không nhận thông báo mới thuộc loại đó." back="/notifications" />
      {saveError && <p role="alert" className="alert-error">{saveError}</p>}
      {loadError && (
        <div role="alert" className="alert-error alert-row">
          <span className="grow">{loadError}</span>
          <button type="button" className="linklike" onClick={() => setAttempt((a) => a + 1)}>Thử lại</button>
        </div>
      )}
      {!settings && !loadError && <p className="muted small center">Đang tải…</p>}
      {settings && (
        <ul className="card setting-list">
          {ROWS.map(([type, title, desc]) => {
            const s = settings[type]
            const busy = saving.has(type)
            return (
              <li key={type} className="setting-row">
                <div className="grow">
                  <strong id={`set-${type}`}>{title}</strong>
                  <span className="muted small">{desc}</span>
                </div>
                {!NO_SCOPE.has(type) && (
                  <select aria-label={`Nhận ${title.toLowerCase()} từ`} value={s.scope} disabled={busy || !s.enabled}
                    onChange={(e) => change(type, { scope: e.target.value })}>
                    <option value="EVERYONE">Từ mọi người</option>
                    <option value="FOLLOWING">Chỉ từ người tôi theo dõi</option>
                  </select>
                )}
                <button type="button" role="switch" className="switch" aria-checked={s.enabled} aria-labelledby={`set-${type}`}
                  disabled={busy} onClick={() => change(type, { enabled: !s.enabled })}><span /></button>
              </li>
            )
          })}
          <li className="setting-row">
            <div className="grow">
              <strong>Thông báo hệ thống</strong>
              <span className="muted small">Về tài khoản, bài viết bị xóa và kết quả báo cáo</span>
            </div>
            <span className="small">Luôn bật</span>
          </li>
        </ul>
      )}
    </Shell>
  )
}
