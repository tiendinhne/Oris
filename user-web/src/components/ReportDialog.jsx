import { useRef, useState } from 'react'
import { fieldErrors, idempotencyKeys, postApi } from '../api'

const REASONS = [['SPAM', 'Spam'], ['HARASSMENT', 'Quấy rối'], ['HATE', 'Thù ghét'], ['VIOLENCE', 'Bạo lực'],
  ['SENSITIVE', 'Nội dung nhạy cảm'], ['OTHER', 'Khác']]

export default function ReportDialog({ postId, onClose }) {
  const [reason, setReason] = useState('SPAM')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const keys = useRef(idempotencyKeys()).current

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = { reason, description: description.trim() || null }
      await postApi.report(postId, body, keys.keyFor({ postId, ...body }))
      setDone(true)
    } catch (err) {
      setError(fieldErrors(err).description || err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <div className="dialog-head"><h2 id="report-title">Báo cáo bài viết</h2></div>
        {done ? (
          <>
            <p>Cảm ơn bạn. Chúng tôi sẽ xem xét báo cáo này.</p>
            <div className="dialog-actions"><button type="button" className="btn btn-primary" onClick={onClose}>Đóng</button></div>
          </>
        ) : (
          <form onSubmit={submit}>
            <fieldset className="radio-group">
              <legend className="muted small">Lý do báo cáo</legend>
              {REASONS.map(([v, label]) => (
                <label key={v}><input type="radio" name="reason" value={v} checked={reason === v} onChange={() => setReason(v)} />{label}</label>
              ))}
            </fieldset>
            {reason === 'OTHER' && (
              <div className="field">
                <label htmlFor="rp-desc">Mô tả</label>
                <textarea id="rp-desc" rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
            )}
            {error && <p role="alert" className="alert-error">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="btn btn-outline" onClick={onClose}>Hủy</button>
              <button type="submit" className="btn btn-primary" disabled={busy || (reason === 'OTHER' && !description.trim())}>Gửi báo cáo</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
