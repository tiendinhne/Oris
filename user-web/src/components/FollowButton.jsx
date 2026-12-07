import { useState } from 'react'
import { userApi } from '../api'

export default function FollowButton({ username, following, followsMe, onChange }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      await userApi.follow(username, !following)
    } catch (err) {
      setError(err.message)
      return
    } finally {
      setBusy(false)
    }
    // Ngoài try: lỗi trong onChange của trang cha không bị hiện thành "lỗi theo dõi"
    onChange?.(!following)
  }

  const label = following ? 'Đang theo dõi' : followsMe ? 'Theo dõi lại' : 'Theo dõi'
  return (
    <span className="follow-btn">
      <button type="button" className={'btn ' + (following ? 'btn-outline' : 'btn-primary')} disabled={busy} onClick={toggle}>
        {label}
      </button>
      {error && <span role="alert" className="hint bad">{error}</span>}
    </span>
  )
}
