import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PostSkeletons } from './Skeleton'
import PagedFooter from './PagedFooter'

describe('Khung chờ', () => {
  it('PostSkeletons báo đang tải cho trình đọc màn hình và ẩn phần trang trí', () => {
    render(<PostSkeletons count={2} />)
    const box = screen.getByRole('status', { name: 'Đang tải bài viết' })
    expect(box).toHaveAttribute('aria-busy', 'true')
    expect(box.querySelectorAll('.post-skel')).toHaveLength(2)
  })

  it('PagedFooter: lần tải đầu của danh sách bài viết hiện khung chờ, tải thêm thì hiện chữ', () => {
    const { rerender } = render(<PagedFooter p={{ items: [], loading: true, error: '', next: null }} empty="Trống" skeleton />)
    expect(screen.getByRole('status', { name: 'Đang tải bài viết' })).toBeInTheDocument()
    expect(screen.queryByText('Đang tải…')).not.toBeInTheDocument()
    rerender(<PagedFooter p={{ items: [{ id: 1 }], loading: true, error: '', next: null }} empty="Trống" skeleton />)
    expect(screen.getByText('Đang tải…')).toBeInTheDocument()
  })

  it('không bật skeleton (danh sách người dùng) thì vẫn hiện chữ như cũ', () => {
    render(<PagedFooter p={{ items: [], loading: true, error: '', next: null }} empty="Trống" />)
    expect(screen.getByText('Đang tải…')).toBeInTheDocument()
  })
})
