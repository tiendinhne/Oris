import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fieldErrors, userApi } from '../api'
import { useAuth } from '../auth'
import PageHead from '../components/PageHead'
import Shell from '../components/Shell'
import UserRow from '../components/UserRow'
import PasswordInput from '../components/PasswordInput'

export default function Settings() {
  const { signOut } = useAuth()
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
        <h2>Thông báo</h2>
        <p className="muted small">Chọn loại thông báo bạn muốn nhận.</p>
        <Link to="/notifications/settings" className="btn btn-outline">Cài đặt thông báo</Link>
      </section>

      <section className="card settings-card">
        <h2>Danh sách chặn</h2>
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

      <form className="card settings-card" onSubmit={changePassword}>
        <h2>Đổi mật khẩu</h2>
        <div className="field"><label htmlFor="old-pw">Mật khẩu hiện tại</label>
          <PasswordInput id="old-pw" autoComplete="current-password" value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} /></div>
        <div className="field"><label htmlFor="new-pw">Mật khẩu mới</label>
          <PasswordInput id="new-pw" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <span className="hint">Ít nhất 8 ký tự, có chữ và số.</span></div>
        {pwMsg && <p role="alert" className={pwMsg.ok ? 'hint ok' : 'alert-error'}>{pwMsg.text}</p>}
        <button type="submit" className="btn btn-primary" disabled={!pw.old || !pw.next}>Đổi mật khẩu</button>
      </form>

      <section className="card settings-card danger-zone">
        <h2>Xóa tài khoản</h2>
        <p className="muted small">Tài khoản bị tắt và ẩn khỏi mọi người. Đăng nhập lại trong 30 ngày để khôi phục.</p>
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
