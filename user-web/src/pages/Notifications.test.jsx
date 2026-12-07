import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Notifications from './Notifications'
import { notifApi, miscApi } from '../api'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  notifApi: { list: vi.fn(), read: vi.fn(), readAll: vi.fn() },
  miscApi: { trending: vi.fn(), unread: vi.fn() },
}))
const auth = { me: { id: 'u1', username: 'minhanh', display_name: 'Minh Anh' }, unread: 2, setUnread: vi.fn(), refreshUnread: vi.fn(), signOut: vi.fn() }
vi.mock('../auth', () => ({ useAuth: () => auth }))

const n = (id, kind, message, extra = {}) => ({
  id, kind, message, postId: null, readAt: null, createdAt: new Date().toISOString(), ...extra,
})
const setup = () => render(<MemoryRouter><Notifications /></MemoryRouter>)

beforeEach(() => {
  vi.resetAllMocks()
  auth.unread = 2
  notifApi.list.mockResolvedValue({
    items: [
      n('n1', 'LIKE', 'Lê Thu Hà đã thích bài viết của bạn', { postId: 'p1' }),
      n('n2', 'FOLLOW', 'Bùi Thịnh đã bắt đầu theo dõi bạn'),
      n('n3', 'SYSTEM', 'Bài viết của bạn đã bị gỡ', { readAt: new Date().toISOString() }),
    ],
    next_cursor: null,
  })
  notifApi.read.mockResolvedValue({})
  miscApi.trending.mockResolvedValue([])
})

describe('Notifications', () => {
  it('hiện danh sách, in đậm người thực hiện và số chưa đọc', async () => {
    setup()
    expect(await screen.findByText('Lê Thu Hà')).toBeInTheDocument()
    expect(screen.getByText('Lê Thu Hà').tagName).toBe('STRONG')
    expect(screen.getByText('2 thông báo chưa đọc')).toBeInTheDocument()
    expect(screen.getByText('Bài viết của bạn đã bị gỡ')).toBeInTheDocument()
    expect(auth.refreshUnread).toHaveBeenCalled()
  })

  it('thông báo có bài viết dẫn tới bài, FOLLOW dẫn tới danh sách người theo dõi', async () => {
    setup()
    const like = (await screen.findByText('Lê Thu Hà')).closest('a')
    expect(like).toHaveAttribute('href', '/post/p1')
    expect(screen.getByText('Bùi Thịnh').closest('a')).toHaveAttribute('href', '/u/minhanh/followers')
  })

  it('bấm thông báo chưa đọc thì đánh dấu đã đọc và giảm số chưa đọc', async () => {
    setup()
    await userEvent.click((await screen.findByText('Lê Thu Hà')).closest('a'))
    expect(notifApi.read).toHaveBeenCalledWith('n1')
    expect(auth.setUnread).toHaveBeenCalledWith(expect.any(Function))
  })

  it('thông báo đã đọc không gọi API đọc', async () => {
    setup()
    await userEvent.click(await screen.findByText('Bài viết của bạn đã bị gỡ'))
    expect(notifApi.read).not.toHaveBeenCalled()
  })

  it('bộ lọc Chưa đọc gọi API với unread=true', async () => {
    setup()
    await screen.findByText('Lê Thu Hà')
    await userEvent.click(screen.getByRole('button', { name: 'Chưa đọc' }))
    await waitFor(() => expect(notifApi.list).toHaveBeenLastCalledWith({ unread: true }))
  })

  it('Đánh dấu tất cả đã đọc: gọi API, đặt về 0 và tải lại', async () => {
    notifApi.readAll.mockResolvedValue({})
    setup()
    await screen.findByText('Lê Thu Hà')
    await userEvent.click(screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }))
    expect(notifApi.readAll).toHaveBeenCalled()
    await waitFor(() => expect(auth.setUnread).toHaveBeenCalledWith(0))
    await waitFor(() => expect(notifApi.list).toHaveBeenCalledTimes(2))
  })

  it('đánh dấu tất cả lỗi thì hiện cảnh báo và không đặt về 0', async () => {
    notifApi.readAll.mockRejectedValue(new Error('Không kết nối được'))
    setup()
    await screen.findByText('Lê Thu Hà')
    await userEvent.click(screen.getByRole('button', { name: 'Đánh dấu tất cả đã đọc' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được')
    expect(auth.setUnread).not.toHaveBeenCalled()
  })

  it('không có thông báo thì hiện trạng thái trống', async () => {
    notifApi.list.mockResolvedValue({ items: [], next_cursor: null })
    setup()
    expect(await screen.findByText('Chưa có thông báo nào.')).toBeInTheDocument()
  })
})
