export default function PagedFooter({ p, empty }) {
  return (
    <>
      {p.error && <p role="alert" className="alert-error">{p.error}</p>}
      {!p.loading && !p.error && p.items.length === 0 && <p className="muted small center">{empty}</p>}
      {p.loading && <p className="muted small center">Đang tải…</p>}
      {!p.loading && p.next && <button type="button" className="btn btn-primary" onClick={p.more}>Xem thêm</button>}
    </>
  )
}
