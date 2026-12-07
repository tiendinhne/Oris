import PagedFooter from './PagedFooter'
import UserRow from './UserRow'
import usePaged from './usePaged'
import { postApi } from '../api'

// Danh sách người đã thích một bài viết
export default function LikesDialog({ postId, onClose }) {
  const list = usePaged((more) => postApi.likes(postId, more), [postId])
  return (
    <div className="dialog-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="likes-title">
        <div className="dialog-head"><h2 id="likes-title">Người đã thích</h2></div>
        {list.items.length > 0 && (
          <ul className="follow-list">
            {list.items.map((u) => <UserRow key={u.id} user={u} />)}
          </ul>
        )}
        <PagedFooter p={list} empty="Chưa có ai thích bài viết này." />
        <div className="dialog-actions"><button type="button" className="btn btn-outline" onClick={onClose}>Đóng</button></div>
      </div>
    </div>
  )
}
