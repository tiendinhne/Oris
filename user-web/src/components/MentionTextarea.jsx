import { useEffect, useId, useRef, useState } from 'react'
import { searchApi, userApi } from '../api'
import { useAuth } from '../auth'
import Avatar from './Avatar'

// Cùng quy tắc với MENTION_RE của post-service: @ + 3–30 ký tự [a-z0-9_.]. Mới gõ @ thì gợi ý người đang theo dõi, gõ thêm thì tìm theo username
const TRIGGER = /(^|\s)@([a-z0-9_.]{0,30})$/i

// Chưa theo dõi ai thì lấy người được gợi ý theo dõi, để gõ @ không bị trống
async function followingOrSuggested(username) {
  const r = await userApi.following(username)
  return r.items.length ? r : { items: await userApi.suggestions() }
}

// Ô nhập nhiều dòng có gợi ý @username: gõ @ra... thì hiện danh sách người, ↑ ↓ chọn, Enter / Tab / bấm để chèn, Esc đóng.
// Nhận mọi prop của <textarea>; onChange được gọi với { target: { value } } cả khi chèn từ gợi ý.
export default function MentionTextarea({ value, onChange, ...rest }) {
  const me = useAuth()?.me // không bọc AuthProvider (test) thì không có
  const ref = useRef(null)
  const listId = useId()
  const [match, setMatch] = useState(null) // { start, query } của @phần-đang-gõ
  const [users, setUsers] = useState([])
  const [active, setActive] = useState(0)
  const open = match !== null && users.length > 0

  function detect(el) {
    const before = el.value.slice(0, el.selectionStart)
    const m = TRIGGER.exec(before)
    setMatch(m ? { start: before.length - m[2].length - 1, query: m[2] } : null)
  }

  // Tìm sau 200ms ngừng gõ; kết quả của lần gõ cũ về trễ thì bỏ
  useEffect(() => {
    if (!match) { setUsers([]); return undefined }
    let stale = false
    const t = setTimeout(() => {
      const found = match.query ? searchApi.users(match.query) : me ? followingOrSuggested(me.username) : Promise.resolve({ items: [] })
      found
        .then((r) => { if (!stale) { setUsers(r.items.slice(0, 5)); setActive(0) } })
        .catch(() => { if (!stale) setUsers([]) })
    }, 200)
    return () => { stale = true; clearTimeout(t) }
  }, [match?.query]) // eslint-disable-line react-hooks/exhaustive-deps

  function pick(u) {
    const el = ref.current
    const caret = el.selectionStart
    const next = `${value.slice(0, match.start)}@${u.username} ${value.slice(caret)}`
    onChange({ target: { value: next } })
    setMatch(null)
    const pos = match.start + u.username.length + 2
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos) })
  }

  function onKeyDown(e) {
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % users.length) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i - 1 + users.length) % users.length) }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(users[active]) }
    else if (e.key === 'Escape') { e.stopPropagation(); setMatch(null) } // không để Esc đóng luôn hộp thoại bên ngoài
  }

  return (
    <div className="mention-wrap">
      <textarea ref={ref} {...rest} value={value}
        onChange={(e) => { onChange(e); detect(e.target) }}
        onKeyDown={onKeyDown}
        onClick={(e) => detect(e.target)}
        onBlur={() => setMatch(null)}
        role="combobox" aria-expanded={open} aria-autocomplete="list" aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined} />
      {open && (
        <ul className="mention-list" id={listId} role="listbox" aria-label="Gợi ý người dùng">
          {users.map((u, i) => (
            <li key={u.id} id={`${listId}-${i}`} role="option" aria-selected={i === active} className={i === active ? 'active' : ''}
              onMouseDown={(e) => { e.preventDefault(); pick(u) }} onMouseEnter={() => setActive(i)}>
              <Avatar name={u.display_name} url={u.avatar_url} size={28} />
              <span className="mention-name">{u.display_name}</span>
              <span className="muted small">@{u.username}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
