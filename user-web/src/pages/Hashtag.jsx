import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { miscApi, postApi } from '../api'
import { Icon } from '../components/Icons'
import PagedFooter from '../components/PagedFooter'
import Post from '../components/Post'
import Shell from '../components/Shell'
import usePaged from '../components/usePaged'

export default function Hashtag() {
  const { name } = useParams()
  const tag = name.replace(/^#/, '').toLowerCase()
  const list = usePaged((more) => postApi.hashtag(tag, more), [tag])
  const [rank, setRank] = useState(null)

  useEffect(() => {
    let ignore = false
    setRank(null)
    miscApi.trending()
      .then((rows) => { if (!ignore) setRank(rows.find((r) => r.hashtag === tag) ?? null) })
      .catch(() => {})
    return () => { ignore = true }
  }, [tag])

  return (
    <Shell active="search">
      <Link to="/search" className="back-link"><Icon name="back" size={16} strokeWidth={2} />Tìm kiếm</Link>
      <section className="card hashtag-head">
        <h1>#{tag}</h1>
        <p className="muted">
          {rank
            ? `Đứng thứ ${rank.rank} trong hashtag thịnh hành, ${rank.post_count.toLocaleString('vi-VN')} bài viết trong 24 giờ qua`
            : 'Bài viết mới nhất có hashtag này'}
        </p>
      </section>
      {list.items.map((p) => <Post key={p.id} post={p} />)}
      <PagedFooter p={list} empty="Chưa có bài viết nào với hashtag này." skeleton />
    </Shell>
  )
}
