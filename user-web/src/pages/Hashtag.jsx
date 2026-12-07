import { useParams } from 'react-router-dom'
import { postApi } from '../api'
import PageHead from '../components/PageHead'
import PagedFooter from '../components/PagedFooter'
import Post from '../components/Post'
import Shell from '../components/Shell'
import usePaged from '../components/usePaged'

export default function Hashtag() {
  const { name } = useParams()
  const list = usePaged((more) => postApi.hashtag(name, more), [name])
  return (
    <Shell active="search">
      <PageHead title={`#${name}`} back="/search" />
      {list.items.map((p) => <Post key={p.id} post={p} />)}
      <PagedFooter p={list} empty="Chưa có bài viết nào với hashtag này." />
    </Shell>
  )
}
