import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Icon } from './Icons'

// Thư viện emoji-picker-react (MIT): đủ bộ emoji, tìm kiếm, chia nhóm, nhớ emoji dùng gần đây.
// Chỉ tải khi mở bảng lần đầu để trang đầu không nặng thêm.
const Picker = lazy(() => import('emoji-picker-react'))
const viData = () => import('emoji-picker-react/data/emojis-vi') // tên nhóm và từ khóa tìm kiếm tiếng Việt

const CATEGORIES = [
  { category: 'suggested', name: 'Dùng gần đây' },
  'smileys_people', 'animals_nature', 'food_drink', 'travel_places', 'activities', 'objects', 'symbols', 'flags',
]
const LABELS = {
  searchPlaceholder: 'Tìm emoji', searchLabel: 'Tìm emoji', searchClear: 'Xóa', searchResultsNone: 'Không tìm thấy emoji',
  searchResultsOne: '1 kết quả', searchResultsMany: '%n kết quả', categoryNavigation: 'Nhóm emoji',
  loading: 'Đang tải…', loadingError: 'Không tải được emoji', retryLoading: 'Thử lại',
  skinToneNeutral: 'Màu da mặc định', skinToneLight: 'Da sáng', skinToneMediumLight: 'Da sáng vừa',
  skinToneMedium: 'Da trung bình', skinToneMediumDark: 'Da ngăm', skinToneDark: 'Da tối',
}

// Trang đổi sáng / tối bằng <html data-theme>, không theo hệ điều hành
export const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')

// Nút chọn emoji: bấm mở bảng, chọn một emoji thì gọi onPick(emoji). Esc hoặc bấm ra ngoài để đóng.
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
      <button type="button" className="tool tool-emoji" aria-label="Chèn emoji" title="Emoji" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen((v) => !v)}><Icon name="smile" size={22} /></button>
      {open && (
        <div className="picker-pop">
          <Suspense fallback={<p className="muted small picker-loading">Đang tải…</p>}>
            <Picker emojiData={viData} categories={CATEGORIES} labels={LABELS} colorScheme={currentTheme()}
              width={320} height={380} lazyLoadEmojis previewConfig={{ showPreview: false }}
              onEmojiClick={(data) => { onPick(data.emoji); setOpen(false) }} />
          </Suspense>
        </div>
      )}
    </span>
  )
}
