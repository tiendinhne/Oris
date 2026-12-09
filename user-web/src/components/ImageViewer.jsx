import { useEffect, useState } from 'react'
import { Icon } from './Icons'

// Xem ảnh phóng to: Esc đóng, phím ← → hoặc nút để chuyển ảnh
export default function ImageViewer({ images, start = 0, onClose }) {
  const [i, setI] = useState(start)
  const n = images.length
  const go = (d) => setI((v) => (v + d + n) % n)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (n > 1 && e.key === 'ArrowLeft') go(-1)
      else if (n > 1 && e.key === 'ArrowRight') go(1)
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  })

  return (
    <div className="viewer" role="dialog" aria-modal="true" aria-label="Xem ảnh" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <button type="button" className="viewer-btn viewer-close" aria-label="Đóng" onClick={onClose} autoFocus><Icon name="close" size={22} /></button>
      {n > 1 && <button type="button" className="viewer-btn viewer-prev" aria-label="Ảnh trước" onClick={() => go(-1)}><Icon name="back" size={22} /></button>}
      <img src={images[i].url} alt={`Ảnh ${i + 1} trên ${n}`} />
      {n > 1 && <button type="button" className="viewer-btn viewer-next" aria-label="Ảnh sau" onClick={() => go(1)}><Icon name="chevron" size={22} /></button>}
      {n > 1 && <span className="viewer-count">{i + 1} / {n}</span>}
    </div>
  )
}
