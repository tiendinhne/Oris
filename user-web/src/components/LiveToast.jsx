import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { Icon } from './Icons'

// Hiện thông báo vừa đẩy tới qua SSE trong 5 giây
export default function LiveToast() {
  const live = useAuth()?.live
  const [shown, setShown] = useState(null)

  useEffect(() => {
    if (!live) return undefined
    setShown(live)
    const t = setTimeout(() => setShown(null), 5000)
    return () => clearTimeout(t)
  }, [live])

  if (!shown) return null
  return (
    <div className="toast" role="status">
      <Icon name="bell" size={18} />
      <Link to="/notifications" className="toast-text" onClick={() => setShown(null)}>{shown.message}</Link>
      <button type="button" className="toast-close" aria-label="Đóng" onClick={() => setShown(null)}><Icon name="close" size={16} /></button>
    </div>
  )
}
