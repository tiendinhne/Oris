import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { postApi, userApi } from '../api'
import Avatar from '../components/Avatar'
import BlockDialog from '../components/BlockDialog'
import EditProfileDialog from '../components/EditProfileDialog'
import FollowButton from '../components/FollowButton'
import Post from '../components/Post'
import Shell from '../components/Shell'
import { useAuth } from '../auth'

const SAFE_LINK = /^https?:\/\//i
const fmt = (n) => n.toLocaleString('vi-VN')

// Cố định giờ Việt Nam: người tạo tài khoản lúc 0h ngày 1 (giờ VN) không bị hiện thành tháng trước trên máy khác múi giờ
function joinedLabel(iso) {
  const d = new Date(iso)
  return `Tham gia tháng ${d.toLocaleDateString('vi-VN', { month: 'numeric', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}`
}

export default function Profile() {
  const { username } = useParams()
  const { me } = useAuth()
  const navigate = useNavigate()
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState(null) // { notFound, message }
  const [tab, setTab] = useState('posts')
  const [items, setItems] = useState([])
  const [next, setNext] = useState(null)
  const [loading, setLoading] = useState(true)
  const [postsError, setPostsError] = useState('')
  const [editing, setEditing] = useState(false)
  const [blocking, setBlocking] = useState(false)
  const [attempt, setAttempt] = useState(0) // tăng khi bấm "Thử lại" tải hồ sơ

  // Đổi người xem: dọn trạng thái ngay trong lúc render để không lộ dữ liệu của người cũ
  const [shownUser, setShownUser] = useState(username)
  if (shownUser !== username) {
    setShownUser(username)
    setProfile(null); setError(null); setTab('posts'); setItems([]); setNext(null); setPostsError(''); setEditing(false); setBlocking(false)
    setLoading(true) // bài của người mới chưa về: không được lóe "Chưa có bài viết."
  }

  const currentUser = useRef(username)
  currentUser.current = username

  useEffect(() => {
    let ignore = false
    userApi.profile(username)
      .then((data) => { if (!ignore) setProfile(data) })
      .catch((err) => { if (!ignore) setError({ notFound: err.code === 'USER_NOT_FOUND', message: err.message }) })
    return () => { ignore = true }
  }, [username, attempt])

  // Tải lại sau khi theo dõi / lưu hồ sơ để số liệu đúng; bỏ qua nếu đã sang người khác
  const reloadProfile = useCallback(async () => {
    try {
      const data = await userApi.profile(username)
      if (currentUser.current === username) setProfile(data)
    } catch { /* giữ hồ sơ đang hiện */ }
  }, [username])

  const epoch = useRef(0)
  const fetchPosts = useCallback(async (cursor) => {
    const mine = epoch.current
    setLoading(true)
    setPostsError('')
    try {
      const data = await postApi.byUser(username, { replies: tab === 'replies', cursor })
      if (mine !== epoch.current) return
      setItems((old) => (cursor ? [...old, ...data.items] : data.items))
      setNext(data.next_cursor)
    } catch (err) {
      if (mine === epoch.current) setPostsError(err.message)
    } finally {
      if (mine === epoch.current) setLoading(false)
    }
  }, [username, tab])

  useEffect(() => {
    epoch.current += 1
    setItems([]); setNext(null)
    fetchPosts()
    return () => { epoch.current += 1 }
  }, [fetchPosts])

  function saved(updated) {
    setEditing(false)
    if (updated.username !== username) navigate(`/u/${updated.username}`, { replace: true })
    else reloadProfile()
  }

  // Dọn danh sách ngay khi đổi tab: không để lộ một khung hình bài của tab cũ với loading = false
  function selectTab(key) {
    if (key === tab) return
    setTab(key); setItems([]); setNext(null); setPostsError(''); setLoading(true)
  }

  // Hồ sơ chưa về thì đoán theo URL để mục "Hồ sơ" trên Nav sáng ngay
  const isMe = profile ? profile.is_me : me?.username === username

  if (error) {
    return (
      <Shell active={isMe ? 'profile' : 'none'}>
        {error.notFound ? (
          <p className="muted center">Không tìm thấy người dùng này.</p>
        ) : (
          <div role="alert" className="alert-error alert-row">
            <span className="grow">{error.message}</span>
            <button type="button" className="linklike" onClick={() => { setError(null); setAttempt((a) => a + 1) }}>Thử lại</button>
          </div>
        )}
      </Shell>
    )
  }

  return (
    <Shell active={isMe ? 'profile' : 'none'}>
      {!profile && <p className="muted small center">Đang tải…</p>}
      {profile && (
        <section className="card profile-head">
          <div className="profile-top">
            <div className="profile-names">
              <h1>{profile.display_name}</h1>
              <div className="profile-handle">
                <span>@{profile.username}</span>
                {profile.follows_me && !profile.is_me && <span className="tag">Theo dõi bạn</span>}
              </div>
            </div>
            <Avatar name={profile.display_name} url={profile.avatar_url} size={72} />
          </div>
          {profile.bio && <p className="profile-bio">{profile.bio}</p>}
          {/* Chỉ http(s): backend không kiểm scheme, javascript: trong href sẽ chạy script khi bấm */}
          {SAFE_LINK.test(profile.link_url || '') && (
            <a className="profile-link" href={profile.link_url} target="_blank" rel="noopener noreferrer">
              {profile.link_url.replace(/^https?:\/\//, '')}
            </a>
          )}
          <span className="muted small">{joinedLabel(profile.created_at)}</span>
          <div className="profile-stats">
            <Link to={`/u/${profile.username}/followers`}><strong>{fmt(profile.followers_count)}</strong> người theo dõi</Link>
            <Link to={`/u/${profile.username}/following`}><strong>{fmt(profile.following_count)}</strong> đang theo dõi</Link>
          </div>
          <div className="profile-actions">
            {profile.is_me ? (
              <button type="button" className="btn btn-outline btn-block" onClick={() => setEditing(true)}>Chỉnh sửa hồ sơ</button>
            ) : (
              <>
                <FollowButton username={profile.username} following={profile.is_following} followsMe={profile.follows_me}
                  onChange={reloadProfile} />
                <button type="button" className="btn btn-outline" onClick={() => setBlocking(true)}>Chặn</button>
              </>
            )}
          </div>
        </section>
      )}
      <nav className="tabs" aria-label="Nội dung hồ sơ">
        {[['posts', 'Bài viết'], ['replies', 'Trả lời']].map(([key, label]) => (
          <a key={key} href="#" aria-current={tab === key ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); selectTab(key) }}>{label}</a>
        ))}
      </nav>
      {postsError && (
        <div role="alert" className="alert-error alert-row">
          <span className="grow">{postsError}</span>
          {/* Lỗi trang sau thì "Xem thêm" bên dưới đã là nút thử lại */}
          {items.length === 0 && <button type="button" className="linklike" onClick={() => fetchPosts()}>Thử lại</button>}
        </div>
      )}
      {items.map((p) => <Post key={p.id} post={p} showPinned />)}
      {!loading && !postsError && items.length === 0 && (
        <p className="muted small center">{tab === 'posts' ? 'Chưa có bài viết.' : 'Chưa có trả lời.'}</p>
      )}
      {loading && <p className="muted small center">Đang tải bài viết…</p>}
      {!loading && next && <button type="button" className="btn btn-primary" onClick={() => fetchPosts(next)}>Xem thêm</button>}
      {blocking && <BlockDialog username={profile.username} onClose={() => setBlocking(false)} onBlocked={() => navigate('/settings')} />}
      {editing && <EditProfileDialog profile={profile} onClose={() => setEditing(false)} onSaved={saved} />}
    </Shell>
  )
}
