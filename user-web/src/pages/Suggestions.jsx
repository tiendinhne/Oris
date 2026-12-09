import { useEffect, useState } from 'react'
import { userApi } from '../api'
import FollowButton from '../components/FollowButton'
import PageHead from '../components/PageHead'
import Shell from '../components/Shell'
import UserRow from '../components/UserRow'

// Trang "Xem tất cả" gợi ý theo dõi (tối đa 20 người)
export default function Suggestions() {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { userApi.suggestions(20).then(setUsers).catch((e) => { setError(e.message); setUsers([]) }) }, [])

  return (
    <Shell active="none">
      <PageHead title="Gợi ý theo dõi" back="/" />
      {users === null && <p className="muted small center">Đang tải…</p>}
      {error && <p role="alert" className="alert-error">{error}</p>}
      {users?.length === 0 && !error && <p className="muted small center">Chưa có gợi ý nào lúc này.</p>}
      {users?.length > 0 && (
        <ul className="card follow-list">
          {users.map((u) => (
            <UserRow key={u.id} user={u}
              extra={u.mutual_count > 0 ? `Theo dõi bởi ${u.followed_by}${u.mutual_count > 1 ? ` +${u.mutual_count - 1}` : ''}` : u.bio}>
              <FollowButton username={u.username} following={false}
                onChange={() => setUsers((old) => old.filter((x) => x.id !== u.id))} />
            </UserRow>
          ))}
        </ul>
      )}
    </Shell>
  )
}
