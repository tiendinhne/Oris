import { useEffect, useRef, useState } from 'react'
import { idempotencyKeys, postApi } from '../api'
import MentionTextarea from './MentionTextarea'
import QuoteCard from './QuoteCard'

// Trích dẫn một bài viết: viết ý kiến của mình, bài gốc hiện thành khung nhỏ bên dưới
export default function QuoteDialog({ post, onClose, onPosted }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const keys = useRef(idempotencyKeys()).current

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = { content: text.trim(), quote_of: post.id }
      const created = await postApi.create(body, keys.keyFor(body))
      onPosted(created)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const quote = { id: post.id, author: post.author, content: post.content, media: post.media, created_at: post.created_at }
  return (
    <div className="dialog-backdrop" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="quote-title">
        <div className="dialog-head"><h2 id="quote-title">Trích dẫn bài viết</h2></div>
        <form onSubmit={submit}>
          <label htmlFor="quote-text" className="sr-only">Ý kiến của bạn</label>
          <MentionTextarea id="quote-text" rows={3} maxLength={500} placeholder="Thêm ý kiến của bạn…" autoFocus
            value={text} onChange={(e) => setText(e.target.value)} />
          <QuoteCard quote={quote} />
          {error && <p role="alert" className="alert-error">{error}</p>}
          <div className="dialog-actions">
            <span className="muted small grow">{text.length}/500</span>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>Hủy</button>
            <button type="submit" className="btn btn-primary" disabled={!text.trim() || busy}>{busy ? 'Đang đăng…' : 'Đăng'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
