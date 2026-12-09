import { useEffect, useState } from 'react'

const tones = [['#E0E7FF', '#4338CA'], ['#FCE8EE', '#8E1F45'], ['#E0F2FE', '#075985'], ['#FFF0DC', '#7A4A00']]

export function initials(name) {
  const w = name.trim().split(/\s+/)
  return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase()
}

// Không truyền tone thì chọn theo tên: cùng một người luôn cùng màu
const toneOf = (name) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % tones.length

// url: ảnh đại diện; không có hoặc ảnh lỗi thì hiện chữ cái đầu
export default function Avatar({ name, url, tone = toneOf(name), size = 40 }) {
  const [bg, fg] = tones[tone % tones.length]
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [url])
  return (
    <span className="avatar" aria-hidden="true"
      style={{ width: size, height: size, background: bg, color: fg, fontSize: size >= 40 ? 14 : size >= 36 ? 13 : 12, overflow: 'hidden' }}>
      {url && !broken
        ? <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : initials(name)}
    </span>
  )
}
