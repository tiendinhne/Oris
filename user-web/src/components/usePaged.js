import { useCallback, useEffect, useRef, useState } from 'react'

const EMPTY = { items: [], next: null, loading: true, error: '' }

// Tải danh sách có "Xem thêm"; fetcher(more) trả { items, next_cursor | next_offset }, more là { cursor } hoặc { offset }.
// Đổi deps thì tải lại từ đầu.
export default function usePaged(fetcher, deps) {
  const fetchRef = useRef(fetcher)
  fetchRef.current = fetcher
  const [state, setState] = useState(EMPTY)

  // Dọn ngay trong lúc render khi deps đổi: nếu chờ tới effect thì có một lần vẽ dữ liệu cũ với truy vấn mới
  // (ví dụ đổi tab Người dùng -> Bài viết: vẽ người dùng bằng <Post> và lỗi vì không có author)
  const key = JSON.stringify(deps)
  const [shownKey, setShownKey] = useState(key)
  if (shownKey !== key) {
    setShownKey(key)
    setState(EMPTY)
  }

  // Mỗi lần deps đổi tăng epoch; kết quả về trễ của truy vấn cũ thì bỏ
  const epoch = useRef(0)
  const load = useCallback(async (more) => {
    const mine = epoch.current
    setState((s) => ({ ...s, loading: true, error: '' }))
    try {
      const data = await fetchRef.current(more)
      if (mine !== epoch.current) return
      setState((s) => {
        // Phân trang offset lệch khi danh sách đổi giữa hai lần tải: bỏ phần tử đã có để không trùng key
        const seen = new Set(more ? s.items.map((x) => x.id) : [])
        const fresh = data.items.filter((x) => !seen.has(x.id))
        const next = data.next_cursor ? { cursor: data.next_cursor } : data.next_offset ? { offset: data.next_offset } : null
        return { items: more ? [...s.items, ...fresh] : fresh, next, loading: false, error: '' }
      })
    } catch (err) {
      if (mine === epoch.current) setState((s) => ({ ...s, loading: false, error: err.message }))
    }
  }, [])

  useEffect(() => {
    epoch.current += 1
    load()
    return () => { epoch.current += 1 }
  }, [key, load])

  const setItems = useCallback((fn) => setState((s) => ({ ...s, items: typeof fn === 'function' ? fn(s.items) : fn })), [])
  return {
    ...state,
    setItems,
    more: () => load(state.next),
    // Lỗi ở trang đầu thì tải lại từ đầu; lỗi ở trang sau thì thử lại đúng trang đó
    retry: () => load(state.items.length ? state.next : undefined),
  }
}
