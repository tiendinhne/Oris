import { useState } from 'react'
import { Link } from 'react-router-dom'
import { authApi } from '../api'
import AuthSplit from '../components/AuthSplit'

export default function ForgotPassword() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const email = new FormData(e.target).get('email').trim()
    if (!email) return setError('Vui lòng nhập email.')
    setBusy(true)
    setError('')
    try { await authApi.forgot(email); setSent(true) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <AuthSplit title="Quên mật khẩu">
      {sent ? (
        <>
          <p>Nếu email tồn tại, chúng tôi đã gửi liên kết đặt lại mật khẩu (hiệu lực 15 phút).</p>
          <p className="auth-alt"><Link to="/login"><b>Quay lại đăng nhập</b></Link></p>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="muted">Nhập email đã đăng ký, chúng tôi sẽ gửi liên kết đặt lại mật khẩu.</p>
          <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" /></div>
          {error && <p role="alert" className="alert-error">{error}</p>}
          <button type="submit" className="btn btn-primary btn-xl" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi liên kết'}</button>
          <p className="auth-alt"><Link to="/login">Quay lại đăng nhập</Link></p>
        </form>
      )}
    </AuthSplit>
  )
}
