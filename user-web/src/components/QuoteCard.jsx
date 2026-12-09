import { Link } from 'react-router-dom'
import { timeAgo } from '../time'
import Avatar from './Avatar'

// Khung bài được trích dẫn (rút gọn) nằm trong bài trích dẫn; bấm vào để mở bài gốc
export default function QuoteCard({ quote }) {
  if (quote.unavailable) return <div className="quote-card quote-gone">Bài viết này không còn khả dụng.</div>
  const name = quote.author?.display_name || 'Người dùng'
  const image = quote.media?.find((m) => m.type === 'IMAGE')
  return (
    <Link to={`/post/${quote.id}`} className="quote-card" aria-label={`Bài được trích dẫn của ${name}`}>
      <span className="quote-head">
        <Avatar name={name} url={quote.author?.avatar_url} size={20} />
        <strong>{name}</strong>
        {quote.author?.username && <span className="muted small">@{quote.author.username}</span>}
        <span className="muted small">· {timeAgo(quote.created_at)}</span>
      </span>
      {quote.content && <span className="quote-text">{quote.content}</span>}
      {image && <img src={image.url} alt="" loading="lazy" className="quote-img" />}
    </Link>
  )
}
