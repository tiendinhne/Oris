import { Link } from 'react-router-dom'
import Avatar from './Avatar'

export default function UserRow({ user, children }) {
  return (
    <li className="follow-row">
      <Link to={`/u/${user.username}`} aria-hidden="true" tabIndex={-1}><Avatar name={user.display_name} size={44} /></Link>
      <div className="follow-info">
        <Link to={`/u/${user.username}`} className="follow-name">{user.display_name}</Link>
        <span className="muted small">@{user.username}</span>
      </div>
      {children}
    </li>
  )
}
