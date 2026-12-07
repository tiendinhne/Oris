import { useCallback, useEffect, useState } from 'react'

// Tải danh sách có "Xem thêm"; fetcher(params) trả { items, next_cursor | next_offset }. Đổi deps thì tải lại từ đầu.
export default function usePaged(fetcher, deps) {
  const [items, setItems] = useState([])
  const [next, setNext] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async (more) => {
    setLoading(true)
    setError('')
    try {
      const data = await fetcher(more)
      setItems((old) => (more ? [...old, ...data.items] : data.items))
      setNext(data.next_cursor ? { cursor: data.next_cursor } : data.next_offset ? { offset: data.next_offset } : null)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, deps)

  useEffect(() => { setItems([]); setNext(null); load() }, [load])
  return { items, setItems, next, loading, error, more: () => load(next) }
}
