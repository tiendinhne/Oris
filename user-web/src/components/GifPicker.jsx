import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { currentTheme } from './EmojiPicker'

const GifPanel = lazy(() => import('./GifPanel'))

// Nút GIF: mở bảng tìm GIF, chọn một GIF thì gọi onPick({ type: 'IMAGE', url }). Esc hoặc bấm ra ngoài để đóng.
export default function GifPicker({ onPick, disabled }) {
  // Khóa Web SDK miễn phí của GIPHY (developers.giphy.com → Create an App → SDK). Không có khóa thì ẩn nút GIF.
  const API_KEY = import.meta.env.VITE_GIPHY_API_KEY
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const down = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open])

  if (!API_KEY) return null
  return (
    <span className="emoji-wrap" ref={box}>
      <button type="button" className="tool tool-gif" aria-label="Chèn GIF" title="GIF" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen((v) => !v)}>GIF</button>
      {open && (
        <div className="picker-pop gif-pop">
          <Suspense fallback={<p className="muted small picker-loading">Đang tải…</p>}>
            <GifPanel apiKey={API_KEY} dark={currentTheme() === 'dark'} onPick={(gif) => { onPick(gif); setOpen(false) }} />
          </Suspense>
        </div>
      )}
    </span>
  )
}
