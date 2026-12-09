import { useEffect, useRef, useState } from 'react'

const VIEW = 280 // cạnh khung cắt (px)
const OUT = 512  // cạnh ảnh xuất ra (px)

// Giữ ảnh luôn phủ kín khung: mép trái/trên không vượt 0, mép phải/dưới không hụt VIEW
export const clamp = (pos, size) => Math.min(0, Math.max(VIEW - size, pos))

// Cắt vuông ảnh đại diện: kéo để chọn vùng, thanh trượt để phóng to. onDone nhận Blob JPEG 512x512.
export default function AvatarCropper({ file, onDone, onCancel }) {
  const [img, setImg] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [err, setErr] = useState('')
  const drag = useRef(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    const el = new Image()
    el.onload = () => {
      const s = VIEW / Math.min(el.naturalWidth, el.naturalHeight)
      setPos({ x: (VIEW - el.naturalWidth * s) / 2, y: (VIEW - el.naturalHeight * s) / 2 })
      setImg(el)
    }
    el.onerror = () => setErr('Không đọc được ảnh này')
    el.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1
  const scale = base * zoom
  const w = img ? img.naturalWidth * scale : 0
  const h = img ? img.naturalHeight * scale : 0
  const move = (x, y) => setPos({ x: clamp(x, w), y: clamp(y, h) })

  function changeZoom(z) {
    // Phóng to quanh tâm khung
    const k = (base * z) / scale
    const cx = VIEW / 2
    setZoom(z)
    setPos({ x: clamp(cx - (cx - pos.x) * k, img.naturalWidth * base * z), y: clamp(cx - (cx - pos.y) * k, img.naturalHeight * base * z) })
  }

  function onKey(e) {
    const d = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key]
    if (d) { e.preventDefault(); move(pos.x + d[0], pos.y + d[1]) }
  }

  function confirm() {
    const c = document.createElement('canvas')
    c.width = c.height = OUT
    const g = c.getContext('2d')
    g.fillStyle = '#fff' // PNG trong suốt không bị đen khi chuyển sang JPEG
    g.fillRect(0, 0, OUT, OUT)
    g.drawImage(img, -pos.x / scale, -pos.y / scale, VIEW / scale, VIEW / scale, 0, 0, OUT, OUT)
    c.toBlob((b) => (b ? onDone(b) : setErr('Không xử lý được ảnh')), 'image/jpeg', 0.9)
  }

  return (
    <div className="cropper">
      <p className="muted small">Kéo ảnh để chọn vùng hiển thị.</p>
      {err ? <p role="alert" className="alert-error">{err}</p> : (
        <div className="crop-view" style={{ width: VIEW, height: VIEW }} tabIndex={0} role="group" aria-label="Khung cắt ảnh, dùng phím mũi tên để dịch chuyển"
          onKeyDown={onKey}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y } }}
          onPointerMove={(e) => { if (drag.current) move(e.clientX - drag.current.x, e.clientY - drag.current.y) }}
          onPointerUp={() => { drag.current = null }}>
          {img && <img src={img.src} alt="" draggable={false} style={{ left: pos.x, top: pos.y, width: w, height: h }} />}
          <span className="crop-mask" aria-hidden="true" />
        </div>
      )}
      <label className="crop-zoom">Thu phóng
        <input type="range" min="1" max="3" step="0.01" value={zoom} disabled={!img} onChange={(e) => changeZoom(Number(e.target.value))} />
      </label>
      <div className="dialog-actions">
        <button type="button" className="btn btn-outline" onClick={onCancel}>Hủy</button>
        <button type="button" className="btn btn-primary" onClick={confirm} disabled={!img}>Dùng ảnh này</button>
      </div>
    </div>
  )
}
