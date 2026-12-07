import { useSearchParams } from 'react-router-dom'
import { searchApi } from '../api'
import PageHead from '../components/PageHead'
import PagedFooter from '../components/PagedFooter'
import Post from '../components/Post'
import Shell from '../components/Shell'
import UserRow from '../components/UserRow'
import usePaged from '../components/usePaged'

export default function Search() {
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') || '').trim()
  const tab = params.get('tab') === 'users' ? 'users' : 'posts'
  const list = usePaged((more) => (q ? (tab === 'users' ? searchApi.users : searchApi.posts)(q, more) : Promise.resolve({ items: [] })), [q, tab])

  function submit(e) {
    e.preventDefault()
    setParams({ q: new FormData(e.target).get('q').trim(), tab })
  }

  return (
    <Shell active="search">
      <PageHead title="Tìm kiếm" />
      <form className="searchbox" onSubmit={submit} role="search">
        <label htmlFor="q" className="sr-only">Từ khóa</label>
        <input id="q" name="q" key={q} defaultValue={q} placeholder="Tìm bài viết hoặc @username" maxLength={100} autoFocus />
        <button type="submit" className="btn btn-primary">Tìm</button>
      </form>
      <nav className="tabs" aria-label="Loại kết quả">
        {[['posts', 'Bài viết'], ['users', 'Người dùng']].map(([key, label]) => (
          <a key={key} href="#" aria-current={tab === key ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); setParams({ q, tab: key }) }}>{label}</a>
        ))}
      </nav>
      {!q ? <p className="muted small center">Nhập từ khóa để tìm kiếm.</p> : (
        <>
          {tab === 'posts' && list.items.map((p) => <Post key={p.id} post={p} />)}
          {tab === 'users' && list.items.length > 0 && (
            <ul className="card follow-list">{list.items.map((u) => <UserRow key={u.id} user={u} />)}</ul>
          )}
          <PagedFooter p={list} empty={`Không tìm thấy kết quả cho "${q}".`} />
        </>
      )}
    </Shell>
  )
}
