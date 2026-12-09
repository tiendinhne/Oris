import { useRef, useState } from 'react'
import { idempotencyKeys, postApi } from '../api'
import Avatar from './Avatar'
import { Icon } from './Icons'

const MAX_MEDIA = 4 // khớp giới hạn của post-service
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const VIDEO_TYPES = ['video/mp4', 'video/webm']
const MAX_IMAGE = 5 * 1024 * 1024 // khớp giới hạn upload của post-service
const MAX_VIDEO = 50 * 1024 * 1024
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i
const HTTP_URL = /^https?:\/\/\S+$/i

// Ô soạn bài: chữ, tối đa 4 ảnh / 1 video (chọn file từ máy hoặc dán liên kết), ai xem được, ai trả lời được
export default function Composer({ me, onCreated }) {
  const [text, setText] = useState('')
  const [media, setMedia] = useState([]) // [{ type, url }]
  const [adding, setAdding] = useState(false) // đang mở ô dán liên kết
  const [url, setUrl] = useState('')
  const [mediaError, setMediaError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [visibility, setVisibility] = useState('PUBLIC')
  const [replyPermission, setReplyPermission] = useState('EVERYONE')
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef(null)
  const keys = useRef(idempotencyKeys()).current // lỗi mạng rồi bấm Đăng lại thì không thành hai bài

  // Kiểm tra giới hạn chung của ảnh / video, dùng cho cả file từ máy lẫn liên kết; trả thông báo lỗi hoặc ''
  function problem(list, item) {
    if (list.length >= MAX_MEDIA) return `Tối đa ${MAX_MEDIA} ảnh / video`
    if (list.some((m) => m.url === item.url)) return 'Liên kết này đã được thêm'
    if (item.type === 'VIDEO' && list.some((m) => m.type === 'VIDEO')) return 'Mỗi bài chỉ đăng được một video'
    return ''
  }

  function addMedia() {
    const value = url.trim()
    if (!HTTP_URL.test(value)) return setMediaError('Liên kết phải bắt đầu bằng http:// hoặc https://')
    const item = { type: VIDEO_EXT.test(value) ? 'VIDEO' : 'IMAGE', url: value }
    const bad = problem(media, item)
    if (bad) return setMediaError(bad)
    setMedia([...media, item])
    setUrl('')
    setMediaError('')
  }

  async function pickFiles(e) {
    const files = [...e.target.files]
    e.target.value = '' // cho phép chọn lại đúng file vừa chọn
    if (files.length === 0) return
    setMediaError('')
    setUploading(true)
    let list = media
    for (const file of files) {
      const isVideo = VIDEO_TYPES.includes(file.type)
      if (!isVideo && !IMAGE_TYPES.includes(file.type)) { setMediaError(`"${file.name}" không phải ảnh (JPEG, PNG, GIF, WebP) hay video (MP4, WebM)`); continue }
      if (file.size > (isVideo ? MAX_VIDEO : MAX_IMAGE)) { setMediaError(`"${file.name}" quá lớn (ảnh tối đa 5 MB, video tối đa 50 MB)`); continue }
      const early = problem(list, { type: isVideo ? 'VIDEO' : 'IMAGE', url: '' })
      if (early) { setMediaError(early); break }
      try {
        const item = await postApi.upload(file)
        const bad = problem(list, item)
        if (bad) { setMediaError(bad); continue }
        list = [...list, item]
        setMedia(list)
      } catch (err) {
        setMediaError(err.message)
      }
    }
    setUploading(false)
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
      <Avatar name={me.display_name} url={me.avatar_url} size={36} />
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
        {uploading && <p role="status" className="muted small">Đang tải lên…</p>}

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
          <input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-label="Chọn ảnh hoặc video từ máy" multiple
            accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(',')} onChange={pickFiles} />
          <button type="button" className="btn btn-outline composer-attach" disabled={media.length >= MAX_MEDIA || uploading}
            onClick={() => fileInput.current.click()}>
            <Icon name="image" size={18} />Ảnh / video
          </button>
          <button type="button" className="linklike small" aria-expanded={adding} disabled={media.length >= MAX_MEDIA}
            onClick={() => setAdding((v) => !v)}>Dán liên kết</button>
          <select aria-label="Ai xem được" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="PUBLIC">Công khai</option>
            <option value="PRIVATE">Chỉ mình tôi</option>
          </select>
          <select aria-label="Ai trả lời được" value={replyPermission} onChange={(e) => setReplyPermission(e.target.value)}>
            <option value="EVERYONE">Ai cũng trả lời</option>
            <option value="OFF">Tắt trả lời</option>
          </select>
        </div>

        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="reply-form-foot">
          <span className="muted small">{text.length}/500</span>
          <button type="submit" className="btn btn-primary" disabled={(!text.trim() && media.length === 0) || posting || uploading}>Đăng</button>
        </div>
      </div>
    </form>
  )
}
