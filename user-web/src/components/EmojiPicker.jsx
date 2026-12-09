import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'

const EMOJIS = ['😀', '😂', '🥹', '😍', '🥰', '😎', '🤔', '😅', '😭', '😡', '🙏', '👍', '👏', '🔥', '🎉', '❤️', '💔', '✨', '🌟', '💯',
  '😴', '🤗', '😘', '🙌', '💪', '🎶', '☕', '🍜', '🌧️', '☀️', '🌸', '🐶', '🐱', '📚', '💻', '🚀', '🎮', '⚽', '✈️', '🏠']

// Nút chọn emoji: bấm mở bảng nhỏ, chọn một emoji thì gọi onPick(emoji). Esc hoặc bấm ra ngoài để đóng.
export default function EmojiPicker({ onPick, disabled }) {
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

  return (
    <span className="emoji-wrap" ref={box}>
      <button type="button" className="tool tool-emoji" aria-label="Chèn emoji" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen((v) => !v)}><Icon name="smile" size={22} /></button>
      {open && (
        <div className="emoji-grid" role="listbox" aria-label="Chọn emoji">
          {EMOJIS.map((e) => (
            <button key={e} type="button" role="option" aria-selected="false" aria-label={e} onClick={() => { onPick(e); setOpen(false) }}>{e}</button>
          ))}
        </div>
      )}
    </span>
  )
}
