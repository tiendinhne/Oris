import { Link } from 'react-router-dom'
import Avatar from './Avatar'

// extra: dòng phụ dưới @username (tiểu sử, số người theo dõi...); children: nút bên phải
export default function UserRow({ user, extra, children }) {
  return (
    <li className="follow-row">
      <Link to={`/u/${user.username}`} aria-hidden="true" tabIndex={-1}><Avatar name={user.display_name} url={user.avatar_url} size={44} /></Link>
      <div className="follow-info">
        <Link to={`/u/${user.username}`} className="follow-name">{user.display_name}</Link>
        <span className="muted small">@{user.username}</span>
        {extra && <span className="follow-bio">{extra}</span>}
      </div>
      {children}
    </li>
  )
}
