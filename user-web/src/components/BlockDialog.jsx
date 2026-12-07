import { useState } from 'react'
import { userApi } from '../api'

// Xác nhận chặn: hai bên không thấy nhau nữa và tự gỡ theo dõi hai chiều
export default function BlockDialog({ username, onClose, onBlocked }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await userApi.block(username, true)
      onBlocked()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="block-title">
        <div className="dialog-head"><h2 id="block-title">Chặn @{username}?</h2></div>
        <p>Hai bên sẽ không thấy bài viết của nhau và không tìm thấy nhau nữa. Hai bên cũng tự bỏ theo dõi nhau. Bạn có thể bỏ chặn trong Cài đặt.</p>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Hủy</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={confirm}>{busy ? 'Đang chặn…' : 'Chặn'}</button>
        </div>
      </div>
    </div>
  )
}
