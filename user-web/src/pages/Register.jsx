import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '../api'
import AuthSplit from '../components/AuthSplit'
import { Icon } from '../components/Icons'
import PasswordInput from '../components/PasswordInput'

// Quy tắc theo gợi ý trong thiết kế (AU1)
const USERNAME_RE = /^(?!\.)(?!.*\.$)[a-z0-9._]{3,30}$/
// Gợi ý username từ phần trước @ của email: chữ thường, ký tự lạ thành gạch dưới, bỏ dấu chấm ở hai đầu, tối đa 30
const usernameFromEmail = (email) => email.split('@')[0].toLowerCase().replace(/[^a-z0-9._]/g, '_').replace(/^\.+|\.+$/g, '').slice(0, 30)
const passwordOk = (v) => v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v)

export default function Register() {
  const nav = useNavigate()
  const [username, setUsername] = useState('')
  const [userEdited, setUserEdited] = useState(false) // người dùng tự sửa username thì không tự điền theo email nữa
  const [password, setPassword] = useState('')
  const [tried, setTried] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState({})
  const [busy, setBusy] = useState(false)
  const userBad = (tried && !USERNAME_RE.test(username)) || !!fields.username
  const passBad = tried && !passwordOk(password)

  async function submit(e) {
    e.preventDefault()
    setTried(true)
    setError('')
    setFields({})
    if (!(USERNAME_RE.test(username) && passwordOk(password) && e.target.checkValidity())) return
    const email = new FormData(e.target).get('email').trim()
    setBusy(true)
    try {
      await authApi.register({ email, username, display_name: username, password })
      nav(`/verify?email=${encodeURIComponent(email)}`)
    } catch (err) {
      setFields(err.detail.fields || {})
      setError(err.detail.fields ? '' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthSplit title="Tạo tài khoản">
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" aria-invalid={!!fields.email}
            onChange={(e) => { if (!userEdited) setUsername(usernameFromEmail(e.target.value)) }} />
          {fields.email && <span className="hint bad">{fields.email}</span>}
        </div>
        <div className="field">
          <label htmlFor="username">Username</label>
          <div className={'input-prefix' + (userBad ? ' invalid' : '')}>
            <span aria-hidden="true">@</span>
            <input id="username" value={username} onChange={(e) => { setUserEdited(true); setUsername(e.target.value.toLowerCase()) }}
              autoComplete="username" aria-describedby="username-hint" />
          </div>
          <span id="username-hint" className={'hint' + (userBad ? ' bad' : '')}>
            {fields.username || '3–30 ký tự gồm chữ thường, số, dấu chấm và gạch dưới; không bắt đầu hoặc kết thúc bằng dấu chấm.'}
          </span>
        </div>
        <div className="field">
          <label htmlFor="password">Mật khẩu</label>
          <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password" aria-describedby="password-hint" aria-invalid={passBad} />
          <span id="password-hint" className={'hint' + (passBad ? ' bad' : passwordOk(password) ? ' ok' : '')}>
            {passwordOk(password) && <Icon name="check" size={14} strokeWidth={2.6} />}
            Ít nhất 8 ký tự, có cả chữ và số
          </span>
        </div>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <button type="submit" className="btn btn-primary btn-xl" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo tài khoản'}</button>
        <p className="auth-alt">Đã có tài khoản? <Link to="/login"><b>Đăng nhập</b></Link></p>
      </form>
    </AuthSplit>
  )
}
