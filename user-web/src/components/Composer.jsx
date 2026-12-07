import { useRef, useState } from 'react'
import { idempotencyKeys, postApi } from '../api'
import Avatar from './Avatar'
import { Icon } from './Icons'

const MAX_MEDIA = 4 // khớp giới hạn của post-service
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i
const HTTP_URL = /^https?:\/\/\S+$/i

// Ô soạn bài: chữ, tối đa 4 ảnh / 1 video (dán liên kết), ai xem được, ai trả lời được
export default function Composer({ me, onCreated }) {
  const [text, setText] = useState('')
  const [media, setMedia] = useState([]) // [{ type, url }]
  const [adding, setAdding] = useState(false)
  const [url, setUrl] = useState('')
  const [mediaError, setMediaError] = useState('')
  const [visibility, setVisibility] = useState('PUBLIC')
  const [replyPermission, setReplyPermission] = useState('EVERYONE')
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const keys = useRef(idempotencyKeys()).current // lỗi mạng rồi bấm Đăng lại thì không thành hai bài

  function addMedia() {
    const value = url.trim()
    const type = VIDEO_EXT.test(value) ? 'VIDEO' : 'IMAGE'
    if (!HTTP_URL.test(value)) return setMediaError('Liên kết phải bắt đầu bằng http:// hoặc https://')
    if (media.length >= MAX_MEDIA) return setMediaError(`Tối đa ${MAX_MEDIA} ảnh / video`)
    if (media.some((m) => m.url === value)) return setMediaError('Liên kết này đã được thêm')
    if (type === 'VIDEO' && media.some((m) => m.type === 'VIDEO')) return setMediaError('Mỗi bài chỉ đăng được một video')
    setMedia([...media, { type, url: value }])
    setUrl('')
    setMediaError('')
  }

  async function publish(e) {
    e.preventDefault()
    setPosting(true)
    setError('')
    try {
      const body = { content: text.trim() || null, media, visibility, reply_permission: replyPermission }
      const created = await postApi.create(body, keys.keyFor(body))
      keys.reset()
      setText(''); setMedia([]); setAdding(false); setUrl(''); setMediaError('')
      onCreated?.(created)
    } catch (err) {
      setError(err.message)
    } finally {
      setPosting(false)
    }
  }

  return (
    <form className="card composer" onSubmit={publish}>
      <Avatar name={me.display_name} size={36} />
      <div className="col grow">
        <label htmlFor="compose" className="sr-only">Nội dung bài viết</label>
        <textarea id="compose" rows={2} maxLength={500} placeholder={`Có gì mới, ${me.display_name}?`}
          value={text} onChange={(e) => setText(e.target.value)} />

        {media.length > 0 && (
          <ul className="composer-media" aria-label="Ảnh và video đính kèm">
            {media.map((m, i) => (
              <li key={m.url}>
                {m.type === 'IMAGE'
                  ? <img src={m.url} alt={`Ảnh ${i + 1}`} />
                  : <span className="composer-video"><Icon name="image" size={18} />Video</span>}
                <button type="button" className="composer-remove" aria-label={`Xóa ${m.type === 'IMAGE' ? 'ảnh' : 'video'} ${i + 1}`}
                  onClick={() => setMedia(media.filter((x) => x.url !== m.url))}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        )}

        {adding && (
          <div className="composer-add">
            <label htmlFor="media-url" className="sr-only">Liên kết ảnh hoặc video</label>
            <input id="media-url" type="url" placeholder="Dán liên kết ảnh hoặc video (.mp4, .webm…)" value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMedia() } }} />
            <button type="button" className="btn btn-outline" onClick={addMedia} disabled={!url.trim()}>Thêm</button>
          </div>
        )}
        {mediaError && <p role="alert" className="hint bad">{mediaError}</p>}

        <div className="composer-options">
          <button type="button" className="btn btn-outline composer-attach" aria-expanded={adding}
            disabled={media.length >= MAX_MEDIA} onClick={() => setAdding((v) => !v)}>
            <Icon name="image" size={18} />Ảnh / video
          </button>
          <label className="sr-only" htmlFor="compose-vis">Ai xem được</label>
          <select id="compose-vis" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="PUBLIC">Mọi người xem được</option>
            <option value="PRIVATE">Chỉ mình tôi</option>
          </select>
          <label className="sr-only" htmlFor="compose-reply">Ai trả lời được</label>
          <select id="compose-reply" value={replyPermission} onChange={(e) => setReplyPermission(e.target.value)}>
            <option value="EVERYONE">Mọi người trả lời được</option>
            <option value="OFF">Tắt trả lời</option>
          </select>
        </div>

        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="reply-form-foot">
          <span className="muted small">{text.length}/500</span>
          <button type="submit" className="btn btn-primary" disabled={(!text.trim() && media.length === 0) || posting}>Đăng</button>
        </div>
      </div>
    </form>
  )
}
