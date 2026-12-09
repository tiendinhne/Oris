import MentionTextarea from './MentionTextarea'
import { useState } from 'react'
import { postApi } from '../api'

const EDIT_WINDOW_MS = 15 * 60 * 1000 // khớp EDIT_WINDOW của post-service

// Sửa bài của mình: nội dung chỉ sửa được trong 15 phút đầu; quyền xem và quyền trả lời sửa lúc nào cũng được
export default function EditPostDialog({ post, onClose, onSaved }) {
  const [content, setContent] = useState(post.content ?? '')
  const [visibility, setVisibility] = useState(post.visibility)
  const [replyPermission, setReplyPermission] = useState(post.reply_permission)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const canEditContent = Date.now() - new Date(post.created_at).getTime() < EDIT_WINDOW_MS
  const hasMedia = (post.media ?? []).length > 0
  const empty = !content.trim() && !hasMedia

  async function submit(e) {
    e.preventDefault()
    const body = {}
    if (canEditContent && content.trim() !== (post.content ?? '')) body.content = content
    if (visibility !== post.visibility) body.visibility = visibility
    if (replyPermission !== post.reply_permission) body.reply_permission = replyPermission
    if (Object.keys(body).length === 0) return onClose()
    setBusy(true)
    setError('')
    try {
      onSaved(await postApi.update(post.id, body))
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="edit-title">
        <div className="dialog-head"><h2 id="edit-title">Sửa bài viết</h2></div>
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="edit-content">Nội dung</label>
            <MentionTextarea id="edit-content" rows={4} maxLength={500} value={content} disabled={!canEditContent}
              onChange={(e) => setContent(e.target.value)} />
            <span className="hint">
              {canEditContent ? `${content.length}/500 · Chỉ sửa được nội dung trong 15 phút sau khi đăng.` : 'Đã quá 15 phút nên không sửa được nội dung, chỉ đổi được hai mục bên dưới.'}
            </span>
          </div>
          <div className="field">
            <label htmlFor="edit-vis">Ai xem được</label>
            <select id="edit-vis" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="PUBLIC">Mọi người</option>
              <option value="PRIVATE">Chỉ mình tôi</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="edit-reply">Ai trả lời được</label>
            <select id="edit-reply" value={replyPermission} onChange={(e) => setReplyPermission(e.target.value)}>
              <option value="EVERYONE">Mọi người</option>
              <option value="OFF">Tắt trả lời</option>
            </select>
          </div>
          {error && <p role="alert" className="alert-error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="btn btn-outline" onClick={onClose}>Hủy</button>
            <button type="submit" className="btn btn-primary" disabled={busy || (canEditContent && empty)}>Lưu</button>
          </div>
        </form>
      </div>
    </div>
  )
}
