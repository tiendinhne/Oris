import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fieldErrors, userApi } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icons'
import { getTheme, setTheme } from '../theme'
import PageHead from '../components/PageHead'
import Shell from '../components/Shell'
import UserRow from '../components/UserRow'
import PasswordInput from '../components/PasswordInput'
import SessionsCard from '../components/SessionsCard'

function Head({ icon, title, desc }) {
  return (
    <div className="set-head">
      <span className="set-ico"><Icon name={icon} size={20} /></span>
      <div><h2>{title}</h2><p className="muted small">{desc}</p></div>
    </div>
  )
}

export default function Settings() {
  const { signOut } = useAuth()
  const [theme, setMode] = useState(getTheme)
  const [blocks, setBlocks] = useState(null)
  const [pw, setPw] = useState({ old: '', next: '' })
  const [pwMsg, setPwMsg] = useState(null) // { ok, text }
  const [delPw, setDelPw] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const [delError, setDelError] = useState('')

  useEffect(() => { userApi.blocks().then(setBlocks).catch(() => setBlocks([])) }, [])

  async function unblock(u) {
    await userApi.block(u.username, false).catch(() => {})
    setBlocks((old) => old.filter((x) => x.id !== u.id))
  }

  async function changePassword(e) {
    e.preventDefault()
    setPwMsg(null)
    try {
      await userApi.changePassword(pw.old, pw.next)
      setPw({ old: '', next: '' })
      setPwMsg({ ok: true, text: 'Đã đổi mật khẩu.' })
    } catch (err) {
      setPwMsg({ ok: false, text: fieldErrors(err).new_password || err.message })
    }
  }

  async function deactivate(e) {
    e.preventDefault()
    setDelError('')
    try { await userApi.deactivate(delPw); signOut() } catch (err) { setDelError(err.message) }
  }

  return (
    <Shell active="settings">
      <PageHead title="Cài đặt" />
      <section className="card settings-card">
        <Head icon="palette" title="Giao diện" desc="Chọn màu sắc phù hợp với mắt bạn." />
        <div className="theme-opts" role="group" aria-label="Chế độ giao diện">
          {[['system', 'monitor', 'Theo hệ thống'], ['light', 'sun', 'Sáng'], ['dark', 'moon', 'Tối']].map(([m, ico, label]) => (
            <button key={m} type="button" className={`theme-opt t-${m}`} aria-pressed={theme === m}
              onClick={() => { setTheme(m); setMode(m) }}>
              <span className="theme-prev" aria-hidden="true"><i /><i /><i /></span>
              <span className="theme-label"><Icon name={ico} size={16} />{label}</span>
            </button>
          ))}
        </div>
      </section>

      <Link to="/bookmarks" className="card settings-card set-link">
        <Head icon="bookmark" title="Bài đã lưu" desc="Xem lại những bài bạn đã lưu." />
        <Icon name="chevron" size={20} className="set-chev" />
      </Link>

      <Link to="/notifications/settings" className="card settings-card set-link">
        <Head icon="bell" title="Thông báo" desc="Chọn loại thông báo bạn muốn nhận." />
        <Icon name="chevron" size={20} className="set-chev" />
      </Link>

      <section className="card settings-card">
        <Head icon="block" title="Danh sách chặn" desc="Những người bạn đã chặn." />
        {blocks === null && <p className="muted small">Đang tải…</p>}
        {blocks?.length === 0 && <p className="muted small">Bạn chưa chặn ai.</p>}
        {blocks?.length > 0 && (
          <ul className="follow-list flush">
            {blocks.map((u) => (
              <UserRow key={u.id} user={u}>
                <button type="button" className="btn btn-outline" onClick={() => unblock(u)}>Bỏ chặn</button>
              </UserRow>
            ))}
          </ul>
        )}
      </section>

      <section className="card settings-card">
        <Head icon="monitor" title="Thiết bị đăng nhập" desc="Những nơi tài khoản của bạn đang đăng nhập. Không nhận ra thiết bị nào thì hãy đăng xuất nó và đổi mật khẩu." />
        <SessionsCard />
      </section>

      <form className="card settings-card" onSubmit={changePassword}>
        <Head icon="lock" title="Đổi mật khẩu" desc="Dùng mật khẩu mạnh và không trùng với nơi khác." />
        <div className="field"><label htmlFor="old-pw">Mật khẩu hiện tại</label>
          <PasswordInput id="old-pw" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} /></div>
        <div className="field"><label htmlFor="new-pw">Mật khẩu mới</label>
          <PasswordInput id="new-pw" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <span className="hint">Ít nhất 8 ký tự, có chữ và số.</span></div>
        {pwMsg && <p role="alert" className={pwMsg.ok ? 'hint ok' : 'alert-error'}>{pwMsg.text}</p>}
        <button type="submit" className="btn btn-primary" disabled={!pw.old || !pw.next}>Đổi mật khẩu</button>
      </form>

      <section className="card settings-card danger-zone">
        <Head icon="trash" title="Xóa tài khoản" desc="Tài khoản bị tắt và ẩn khỏi mọi người. Đăng nhập lại trong 30 ngày để khôi phục." />
        {!confirmDel ? (
          <button type="button" className="btn btn-danger" onClick={() => setConfirmDel(true)}>Xóa tài khoản</button>
        ) : (
          <form onSubmit={deactivate}>
            <div className="field"><label htmlFor="del-pw">Nhập mật khẩu để xác nhận</label>
              <PasswordInput id="del-pw" autoComplete="current-password" value={delPw} onChange={(e) => setDelPw(e.target.value)} autoFocus /></div>
            {delError && <p role="alert" className="alert-error">{delError}</p>}
            <div className="dialog-actions">
              <button type="button" className="btn btn-outline" onClick={() => setConfirmDel(false)}>Hủy</button>
              <button type="submit" className="btn btn-danger" disabled={!delPw}>Xác nhận xóa</button>
            </div>
          </form>
        )}
      </section>
    </Shell>
  )
}
