// Khung chờ khi tải bài viết: giữ chỗ nên trang không nhảy khi dữ liệu về, đọc màn hình biết đang tải
export function PostSkeletons({ count = 3 }) {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải bài viết" className="skel-list">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card post-skel" aria-hidden="true">
          <div className="skel skel-avatar" />
          <div className="skel-lines">
            <div className="skel skel-line skel-w40" />
            <div className="skel skel-line" />
            <div className="skel skel-line skel-w80" />
          </div>
        </div>
      ))}
    </div>
  )
}
