import { useEffect, useRef, useState } from 'react'
import { postApi, userApi, fieldErrors } from '../api'
import { useAuth } from '../auth'
import Avatar from './Avatar'
import AvatarCropper from './AvatarCropper'
import { Icon } from './Icons'

const FIELDS = ['display_name', 'username', 'bio', 'link_url', 'avatar_url']
const FOCUSABLE = 'button:not([disabled]), input, textarea, select, a[href]'

export default function EditProfileDialog({ profile, onClose, onSaved }) {
  const { reloadMe } = useAuth()
  const [form, setForm] = useState({
    display_name: profile.display_name ?? '',
    username: profile.username ?? '',
    bio: profile.bio ?? '',
    link_url: profile.link_url ?? '',
    avatar_url: profile.avatar_url ?? '',
  })
  const [uploading, setUploading] = useState(false)
  const [cropFile, setCropFile] = useState(null) // file vừa chọn, đang ở bước cắt
  const [fields, setFields] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const dialogRef = useRef(null)
  const pressedOnBackdrop = useRef(false)

  // Đang lưu thì không đóng: tránh đóng giữa chừng rồi hồ sơ vẫn đổi mà người dùng không thấy
  const close = () => { if (!busy) onClose() }

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') close()
      // Giữ Tab trong hộp thoại (aria-modal): đi vòng từ phần tử cuối về đầu và ngược lại
      if (e.key === 'Tab' && dialogRef.current) {
        const els = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
        if (!els.length) return
        const first = els[0]
        const last = els[els.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Mở: focus ô đầu tiên; đóng: trả focus về nút đã mở hộp thoại (ghi lại lúc render đầu, trước khi focus đổi).
  // Làm trong cùng một effect thay vì autoFocus: StrictMode chạy setup/cleanup hai lần vẫn kết thúc ở ô đầu tiên.
  const [opener] = useState(() => document.activeElement)
  useEffect(() => {
    dialogRef.current?.querySelector('input')?.focus()
    return () => { if (opener instanceof HTMLElement && opener.isConnected) opener.focus() }
  }, [opener])

  function pickAvatar(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // cho phép chọn lại cùng một file
    if (!file) return
    setError('')
    setCropFile(file)
  }

  async function uploadCropped(blob) {
    setCropFile(null)
    setUploading(true)
    try {
      const m = await postApi.upload(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }))
      if (m.type !== 'IMAGE') throw new Error('Ảnh đại diện phải là file ảnh')
      set('avatar_url', m.url)
    } catch (err) {
      setError(err.message)
    } finally {
      setUploading(false)
    }
  }

  async function submit(e) {
    e.preventDefault()
    // Chỉ gửi trường đã đổi; chuỗi rỗng nghĩa là xóa trường đó
    const diff = {}
    for (const key of FIELDS) {
      const value = form[key].trim()
      if (value !== (profile[key] ?? '')) diff[key] = value
    }
    if (!Object.keys(diff).length) return onClose()

    setBusy(true)
    setFields({})
    setError('')
    let saved
    try {
      saved = await userApi.update(diff)
    } catch (err) {
      if (err.code === 'USERNAME_COOLDOWN') {
        const at = new Date(err.detail.available_at)
        const when = isNaN(at) ? '' : ` Đổi lại được từ ${at.toLocaleDateString('vi-VN')}`
        setFields({ username: `Chỉ được đổi tên người dùng 30 ngày một lần.${when}` })
      } else {
        const byField = fieldErrors(err)
        if (FIELDS.some((k) => byField[k])) setFields(byField)
        else setError(err.message)
      }
      setBusy(false)
      return
    }
    // Hồ sơ đã lưu: tải lại tên trên thanh điều hướng lỗi cũng không giữ hộp thoại mở
    // (nếu giữ, bấm Lưu lần nữa sẽ gửi lại diff so với hồ sơ cũ)
    await reloadMe().catch(() => {})
    setBusy(false)
    onSaved(saved)
  }

  const nameEmpty = !form.display_name.trim()

  return (
    // Chỉ đóng khi cả nhấn và thả chuột đều trên nền mờ: kéo chọn chữ trong ô nhập rồi thả ra ngoài không làm mất form
    <div className="dialog-backdrop"
      onMouseDown={(e) => { pressedOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (pressedOnBackdrop.current && e.target === e.currentTarget) close() }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="edit-title" ref={dialogRef}>
        <div className="dialog-head">
          <h2 id="edit-title">Chỉnh sửa hồ sơ</h2>
          <button type="button" className="icon-btn" aria-label="Đóng" onClick={close} disabled={busy}>
            <Icon name="close" strokeWidth={2} />
          </button>
        </div>
        {cropFile && <AvatarCropper file={cropFile} onDone={uploadCropped} onCancel={() => setCropFile(null)} />}
        <form onSubmit={submit} hidden={!!cropFile}>
          <div className="avatar-edit">
            <Avatar name={form.display_name || profile.display_name || 'U'} url={form.avatar_url} size={72} />
            <div className="avatar-edit-actions">
              <label className={'btn btn-outline' + (uploading ? ' disabled' : '')}>
                {uploading ? 'Đang tải…' : 'Đổi ảnh đại diện'}
                <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="sr-only" onChange={pickAvatar} disabled={uploading} />
              </label>
              {form.avatar_url && <button type="button" className="linklike" onClick={() => set('avatar_url', '')}>Xóa ảnh</button>}
              <span className="hint">JPEG, PNG, GIF hoặc WebP. Ảnh được cắt vuông trước khi tải lên.</span>
            </div>
          </div>
          <div className="field">
            <div className="field-row">
              <label htmlFor="display-name">Tên hiển thị</label>
              <span className="hint">{form.display_name.length}/50</span>
            </div>
            <input id="display-name" maxLength={50} value={form.display_name}
              onChange={(e) => set('display_name', e.target.value)} aria-invalid={!!fields.display_name}
              aria-describedby={fields.display_name ? 'display-name-err' : undefined} />
            {fields.display_name && <span id="display-name-err" className="hint bad">{fields.display_name}</span>}
          </div>
          <div className="field">
            <label htmlFor="username">Username</label>
            <div className={'input-prefix' + (fields.username ? ' invalid' : '')}>
              <span aria-hidden="true">@</span>
              <input id="username" value={form.username} autoComplete="off" aria-describedby="username-note"
                aria-invalid={!!fields.username}
                onChange={(e) => set('username', e.target.value.toLowerCase())} />
            </div>
            <span id="username-note" className={'hint' + (fields.username ? ' bad' : '')}>
              {fields.username || 'Đổi được 1 lần mỗi 30 ngày. Username cũ sẽ được người khác dùng được ngay.'}
            </span>
          </div>
          <div className="field">
            <div className="field-row">
              <label htmlFor="bio">Tiểu sử</label>
              <span className="hint">{form.bio.length}/150</span>
            </div>
            <textarea id="bio" rows={3} maxLength={150} value={form.bio}
              onChange={(e) => set('bio', e.target.value)} aria-invalid={!!fields.bio}
              aria-describedby={fields.bio ? 'bio-err' : undefined} />
            {fields.bio && <span id="bio-err" className="hint bad">{fields.bio}</span>}
          </div>
          <div className="field">
            <label htmlFor="link">Liên kết <span className="muted">(không bắt buộc)</span></label>
            <input id="link" type="url" placeholder="https://" value={form.link_url}
              onChange={(e) => set('link_url', e.target.value)} aria-invalid={!!fields.link_url}
              aria-describedby={fields.link_url ? 'link-err' : undefined} />
            {fields.link_url && <span id="link-err" className="hint bad">{fields.link_url}</span>}
          </div>
          {error && <p role="alert" className="alert-error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="btn btn-outline" onClick={close} disabled={busy}>Hủy</button>
            <button type="submit" className="btn btn-primary" disabled={busy || uploading || nameEmpty}>
              {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
