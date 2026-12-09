import { useEffect, useState } from 'react'
import { tokens, userApi } from '../api'
import { Icon } from './Icons'

// "Chrome trên Windows", "Safari trên iPhone"... từ chuỗi User-Agent (đoán đơn giản, đủ để người dùng nhận ra thiết bị)
export function deviceLabel(ua) {
  if (!ua) return 'Thiết bị không rõ'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Trình duyệt'
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} trên ${os}` : browser
}

function when(iso) {
  return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
}

// Danh sách thiết bị đang đăng nhập; đăng xuất từ xa từng thiết bị hoặc mọi thiết bị khác
export default function SessionsCard() {
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const refresh = () => tokens.get()?.refresh_token

  async function load() {
    try { setList(await userApi.sessions(refresh())) } catch (err) { setError(err.message); setList([]) }
  }
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function revoke(id) {
    setError('')
    try { await userApi.revokeSession(id); setList((old) => old.filter((s) => s.id !== id)) } catch (err) { setError(err.message) }
  }
  async function revokeOthers() {
    if (!window.confirm('Đăng xuất khỏi mọi thiết bị khác?')) return
    setError('')
    try { await userApi.revokeOtherSessions(refresh()); setList((old) => old.filter((s) => s.current)) } catch (err) { setError(err.message) }
  }

  const others = list?.filter((s) => !s.current).length ?? 0
  return (
    <>
      {list === null && <p className="muted small">Đang tải…</p>}
      {list?.length > 0 && (
        <ul className="session-list">
          {list.map((s) => (
            <li key={s.id} className="session-row">
              <span className="session-ico"><Icon name={/iPhone|Android/.test(s.user_agent || '') ? 'phone' : 'monitor'} size={20} /></span>
              <div className="grow">
                <strong>{deviceLabel(s.user_agent)}</strong>
                {s.current && <span className="tag">Thiết bị này</span>}
                <div className="muted small">{s.ip || 'IP không rõ'} · Hoạt động {when(s.last_used_at || s.created_at)}</div>
              </div>
              {!s.current && <button type="button" className="btn btn-outline" onClick={() => revoke(s.id)}>Đăng xuất</button>}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="alert-error">{error}</p>}
      {others > 0 && <button type="button" className="btn btn-outline" onClick={revokeOthers}>Đăng xuất mọi thiết bị khác</button>}
    </>
  )
}
