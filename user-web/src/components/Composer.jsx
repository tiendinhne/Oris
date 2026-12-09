import { useRef, useState } from 'react'
import { idempotencyKeys, postApi } from '../api'
import Avatar from './Avatar'
import EmojiPicker from './EmojiPicker'
import MentionTextarea from './MentionTextarea'
import { Icon } from './Icons'

const MAX_MEDIA = 4 // khớp giới hạn của post-service
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const VIDEO_TYPES = ['video/mp4', 'video/webm']
const MAX_IMAGE = 5 * 1024 * 1024 // khớp giới hạn upload của post-service
const MAX_VIDEO = 50 * 1024 * 1024
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogv)(\?.*)?$/i
const POLL_HOURS = [[1, '1 giờ'], [6, '6 giờ'], [24, '1 ngày'], [72, '3 ngày'], [168, '7 ngày']]
const HTTP_URL = /^https?:\/\/\S+$/i

// Ô soạn bài: chữ, tối đa 4 ảnh / 1 video (chọn file từ máy hoặc dán liên kết), ai xem được, ai trả lời được
export default function Composer({ me, onCreated }) {
  const [text, setText] = useState('')
  const [media, setMedia] = useState([]) // [{ type, url }]
  const [adding, setAdding] = useState(false) // đang mở ô dán liên kết
  const [url, setUrl] = useState('')
  const [mediaError, setMediaError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [poll, setPoll] = useState(null) // { options: ['', ''], hours } khi đang soạn khảo sát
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
      if (poll) body.poll = { options: poll.options.map((o) => o.trim()), duration_hours: poll.hours }
      const created = await postApi.create(body, keys.keyFor(body))
      keys.reset()
      setText(''); setPoll(null); setMedia([]); setAdding(false); setUrl(''); setMediaError('')
      onCreated?.(created)
    } catch (err) {
      setError(err.message)
    } finally {
      setPosting(false)
    }
  }

  const expanded = !!(text || media.length || poll || adding || uploading)
  const pollOk = !poll || poll.options.filter((o) => o.trim()).length >= 2
  const canPost = (text.trim() || media.length > 0 || poll) && pollOk && !posting && !uploading

  return (
    <form className={'card composer' + (expanded ? ' expanded' : '')} onSubmit={publish}>
      <Avatar name={me.display_name} url={me.avatar_url} size={40} />
      <div className="col grow">
        <label htmlFor="compose" className="sr-only">Nội dung bài viết</label>
        <MentionTextarea id="compose" className="composer-input" rows={2} maxLength={500} placeholder={`Bạn đang nghĩ gì, ${me.display_name}?`}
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

        {poll && (
          <fieldset className="poll-editor">
            <legend className="sr-only">Khảo sát</legend>
            <div className="poll-edit-head">
              <strong>Tạo khảo sát</strong>
              <button type="button" className="poll-remove" onClick={() => setPoll(null)}>Xóa khảo sát</button>
            </div>
            {poll.options.map((o, i) => (
              <div key={i} className="poll-edit-row">
                <input aria-label={`Lựa chọn ${i + 1}`} maxLength={60} placeholder={`Lựa chọn ${i + 1}${i < 2 ? '' : ' (không bắt buộc)'}`} value={o}
                  onChange={(e) => setPoll({ ...poll, options: poll.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                {poll.options.length > 2 && (
                  <button type="button" className="icon-btn" aria-label={`Xóa lựa chọn ${i + 1}`}
                    onClick={() => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== i) })}><Icon name="close" size={16} /></button>
                )}
              </div>
            ))}
            <div className="poll-edit-foot">
              {poll.options.length < 4
                ? <button type="button" className="poll-add" onClick={() => setPoll({ ...poll, options: [...poll.options, ''] })}><Icon name="plus" size={16} strokeWidth={2.2} />Thêm lựa chọn</button>
                : <span />}
              <label className="poll-duration">Thời gian
                <select aria-label="Thời gian khảo sát" value={poll.hours} onChange={(e) => setPoll({ ...poll, hours: Number(e.target.value) })}>
                  {POLL_HOURS.map(([h, label]) => <option key={h} value={h}>{label}</option>)}
                </select>
              </label>
            </div>
          </fieldset>
        )}

        {error && <p role="alert" className="alert-error">{error}</p>}

        <div className="composer-tools">
          <div className="composer-icons">
            <input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-label="Chọn ảnh hoặc video từ máy" multiple
              accept={[...IMAGE_TYPES, ...VIDEO_TYPES].join(',')} onChange={pickFiles} />
            <button type="button" className="tool tool-image" aria-label="Ảnh / video" title="Ảnh / video"
              disabled={media.length >= MAX_MEDIA || uploading || !!poll} onClick={() => fileInput.current.click()}>
              <Icon name="image" size={22} />
            </button>
            <button type="button" className="tool tool-link" aria-label="Dán liên kết" title="Dán liên kết ảnh / video" aria-expanded={adding}
              disabled={media.length >= MAX_MEDIA || !!poll} onClick={() => setAdding((v) => !v)}>
              <Icon name="link" size={22} />
            </button>
            <button type="button" className={'tool tool-poll' + (poll ? ' on' : '')} aria-label="Khảo sát" title="Khảo sát" aria-pressed={!!poll}
              disabled={media.length > 0} onClick={() => setPoll(poll ? null : { options: ['', ''], hours: 24 })}>
              <Icon name="poll" size={22} />
            </button>
            <EmojiPicker disabled={posting} onPick={(e) => setText((t) => (t + e).slice(0, 500))} />
          </div>
          <div className="composer-audience">
            <select aria-label="Ai xem được" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="PUBLIC">🌐 Công khai</option>
              <option value="PRIVATE">🔒 Chỉ mình tôi</option>
            </select>
            <select aria-label="Ai trả lời được" value={replyPermission} onChange={(e) => setReplyPermission(e.target.value)}>
              <option value="EVERYONE">Ai cũng trả lời</option>
              <option value="OFF">Tắt trả lời</option>
            </select>
          </div>
          <div className="composer-submit">
            {text.length > 0 && <span className={'muted small' + (text.length > 450 ? ' warn' : '')}>{text.length}/500</span>}
            <button type="submit" className="btn btn-primary" disabled={!canPost}>Đăng</button>
          </div>
        </div>
      </div>
    </form>
  )
}
