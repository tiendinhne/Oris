import { PostSkeletons } from './Skeleton'

// Phần cuối danh sách: lỗi kèm "Thử lại", trạng thái trống, đang tải, "Xem thêm". p là kết quả của usePaged.
export default function PagedFooter({ p, empty, skeleton = false }) {
  return (
    <>
      {p.error && (
        <div role="alert" className="alert-error alert-row">
          <span className="grow">{p.error}</span>
          <button type="button" className="linklike" onClick={p.retry}>Thử lại</button>
        </div>
      )}
      {!p.loading && !p.error && p.items.length === 0 && <p className="muted small center">{empty}</p>}
      {p.loading && skeleton && p.items.length === 0 && <PostSkeletons />}
      {p.loading && !(skeleton && p.items.length === 0) && <p className="muted small center">Đang tải…</p>}
      {!p.loading && !p.error && p.next && <button type="button" className="btn btn-primary" onClick={p.more}>Xem thêm</button>}
    </>
  )
}
