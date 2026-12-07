import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { authApi, fieldErrors } from '../api'
import AuthSplit from '../components/AuthSplit'
import PasswordInput from '../components/PasswordInput'

export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const f = new FormData(e.target)
    if (f.get('password') !== f.get('confirm')) return setError('Hai mật khẩu không khớp.')
    setBusy(true)
    setError('')
    try { await authApi.reset(token, f.get('password')); setDone(true) } catch (err) {
      setError(fieldErrors(err).new_password || err.message)
    } finally { setBusy(false) }
  }

  if (!token) return <AuthSplit title="Đặt lại mật khẩu"><p className="alert-error">Liên kết không hợp lệ.</p><p className="auth-alt"><Link to="/forgot-password">Gửi lại liên kết</Link></p></AuthSplit>
  return (
    <AuthSplit title="Đặt lại mật khẩu">
      {done ? (
        <>
          <p>Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới.</p>
          <Link to="/login" className="btn btn-primary btn-xl">Đăng nhập</Link>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="field"><label htmlFor="password">Mật khẩu mới</label>
            <PasswordInput id="password" name="password" autoComplete="new-password" />
            <span className="hint">Ít nhất 8 ký tự, có chữ và số.</span></div>
          <div className="field"><label htmlFor="confirm">Nhập lại mật khẩu</label>
            <PasswordInput id="confirm" name="confirm" autoComplete="new-password" /></div>
          {error && <p role="alert" className="alert-error">{error}</p>}
          <button type="submit" className="btn btn-primary btn-xl" disabled={busy}>{busy ? 'Đang lưu…' : 'Đặt lại mật khẩu'}</button>
        </form>
      )}
    </AuthSplit>
  )
}
