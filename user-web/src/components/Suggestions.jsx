import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { userApi } from '../api'
import FollowButton from './FollowButton'
import UserRow from './UserRow'

// Gợi ý người để theo dõi; theo dõi xong thì người đó rời khỏi danh sách
export default function Suggestions() {
  const [users, setUsers] = useState([])
  useEffect(() => { userApi.suggestions().then(setUsers).catch(() => {}) }, [])
  if (users.length === 0) return null

  return (
    <aside className="trending suggest" aria-labelledby="suggest-title">
      <div className="suggest-head">
        <h2 id="suggest-title">Gợi ý cho bạn</h2>
        <Link to="/suggestions">Xem tất cả</Link>
      </div>
      <ul className="follow-list flush">
        {users.map((u) => (
          <UserRow key={u.id} user={u}
            extra={u.mutual_count > 0
              ? `Theo dõi bởi ${u.followed_by}${u.mutual_count > 1 ? ` +${u.mutual_count - 1}` : ''}`
              : 'Gợi ý cho bạn'}>
            <FollowButton username={u.username} following={false}
              onChange={() => setUsers((old) => old.filter((x) => x.id !== u.id))} />
          </UserRow>
        ))}
      </ul>
    </aside>
  )
}
