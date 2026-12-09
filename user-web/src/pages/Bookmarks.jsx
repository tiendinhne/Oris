import PageHead from '../components/PageHead'
import PagedFooter from '../components/PagedFooter'
import Post from '../components/Post'
import Shell from '../components/Shell'
import usePaged from '../components/usePaged'
import { postApi } from '../api'

export default function Bookmarks() {
  const list = usePaged((more) => postApi.bookmarks(more), [])
  return (
    <Shell active="bookmarks">
      <PageHead title="Đã lưu" />
      {list.items.map((p) => <Post key={p.id} post={p} />)}
      <PagedFooter p={list} empty="Bạn chưa lưu bài viết nào. Bấm biểu tượng đánh dấu dưới bài viết để lưu." skeleton />
    </Shell>
  )
}
