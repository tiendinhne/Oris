import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import LiveToast from './LiveToast'

let live = null
vi.mock('../auth', () => ({ useAuth: () => ({ live }) }))

describe('LiveToast', () => {
  it('không có thông báo thì không hiện gì', () => {
    live = null
    render(<MemoryRouter><LiveToast /></MemoryRouter>)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('có thông báo mới thì hiện nội dung, liên kết sang trang Thông báo và đóng được', async () => {
    live = { message: 'Lê Thu Hà đã thích bài viết của bạn', unread: 1, at: 1 }
    render(<MemoryRouter><LiveToast /></MemoryRouter>)
    const link = await screen.findByRole('link', { name: 'Lê Thu Hà đã thích bài viết của bạn' })
    expect(link).toHaveAttribute('href', '/notifications')
    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
