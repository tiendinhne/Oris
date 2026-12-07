import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { searchApi, userApi } from '../api'
import { useAuth } from '../auth'
import FollowButton from '../components/FollowButton'
import { Icon } from '../components/Icons'
import PagedFooter from '../components/PagedFooter'
import Post from '../components/Post'
import Shell from '../components/Shell'
import UserRow from '../components/UserRow'
import usePaged from '../components/usePaged'

const TABS = [['posts', 'Bài viết'], ['users', 'Người dùng']]
const ONE_TAG = /^#([\p{L}\p{M}\p{N}_]{1,50})$/u
const fmt = (n) => n.toLocaleString('vi-VN')
// Server bỏ @ / # ở đầu từ khóa; làm giống để biết từ khóa có rỗng không
const clean = (q) => q.trim().replace(/^[@#]+/, '')

export default function Search() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const q = params.get('q') ?? ''
  const tab = params.get('tab') === 'users' ? 'users' : 'posts'
  const [text, setText] = useState(q)

  // Quay lại / tiến tới trong lịch sử thì ô tìm kiếm theo URL
  useEffect(() => { setText(q) }, [q])

  function submit(e) {
    e.preventDefault()
    const value = text.trim()
    const tag = value.match(ONE_TAG)
    if (tag) return navigate(`/hashtag/${encodeURIComponent(tag[1].toLowerCase())}`)
    setParams({ q: value, tab: value.startsWith('@') ? 'users' : tab })
  }

  const term = clean(q)
  return (
    <Shell active="search">
      <h1 className="page-title">Tìm kiếm</h1>
      <form role="search" className="search-box" onSubmit={submit}>
        <Icon name="search" />
        <label htmlFor="search-q" className="sr-only">Từ khóa</label>
        <input id="search-q" type="search" maxLength={100} placeholder="Tìm bài viết, @người dùng hoặc #hashtag"
          value={text} onChange={(e) => setText(e.target.value)} autoFocus={!q} />
      </form>
      <nav className="tabs" aria-label="Loại kết quả">
        {TABS.map(([key, label]) => (
          <Link key={key} to={`?${new URLSearchParams({ q, tab: key })}`} replace aria-current={tab === key ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {!term ? (
        <p className="muted small center">Nhập từ khóa để tìm bài viết, hoặc @tên để tìm người dùng.</p>
      ) : tab === 'posts' ? (
        <PostResults term={term} />
      ) : (
        <UserResults term={term} />
      )}
    </Shell>
  )
}

function PostResults({ term }) {
  const list = usePaged((more) => searchApi.posts(term, more), [term])
  return (
    <>
      <p className="muted small">Kết quả cho “{term}”</p>
      {list.items.map((p) => <Post key={p.id} post={p} />)}
      <PagedFooter p={list} empty="Không tìm thấy bài viết nào." skeleton />
    </>
  )
}

function UserResults({ term }) {
  const { me } = useAuth()
  const list = usePaged((more) => searchApi.users(term, more), [term])
  const [following, setFollowing] = useState(() => new Set())

  // Kết quả tìm kiếm không có trạng thái theo dõi: lấy một lần từ relations
  useEffect(() => {
    let ignore = false
    userApi.relations().then((r) => { if (!ignore) setFollowing(new Set(r.following)) }).catch(() => {})
    return () => { ignore = true }
  }, [])

  function changed(id, now) {
    setFollowing((old) => {
      const copy = new Set(old)
      if (now) copy.add(id); else copy.delete(id)
      return copy
    })
    list.setItems((items) => items.map((u) => (u.id === id ? { ...u, follower_count: u.follower_count + (now ? 1 : -1) } : u)))
  }

  return (
    <>
      <p className="muted small">Tài khoản có username bắt đầu bằng “{term}”</p>
      {list.items.length > 0 && (
        <ul className="card follow-list">
          {list.items.map((u) => (
            <UserRow key={u.id} user={u} extra={`${fmt(u.follower_count)} người theo dõi`}>
              {u.id !== me?.id && (
                <FollowButton username={u.username} following={following.has(u.id)} followsMe={false}
                  onChange={(now) => changed(u.id, now)} />
              )}
            </UserRow>
          ))}
        </ul>
      )}
      <PagedFooter p={list} empty="Không tìm thấy tài khoản nào." />
    </>
  )
}
