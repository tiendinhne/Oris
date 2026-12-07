import { useState } from 'react'
import { EyeIcon, EyeOffIcon } from './Icons'

// Ô mật khẩu có nút Hiện / Ẩn; nhận mọi thuộc tính của <input>
export default function PasswordInput(props) {
  const [show, setShow] = useState(false)
  return (
    <span className="pw-field">
      <input {...props} type={show ? 'text' : 'password'} />
      <button type="button" className="pw-toggle" aria-label={show ? 'Ẩn' : 'Hiện'} aria-pressed={show} title={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        onClick={() => setShow((v) => !v)}>
        {show ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </span>
  )
}
