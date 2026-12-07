import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Post from './Post'
import { feedApi, postApi, userApi } from '../api'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  postApi: { update: vi.fn(), likes: vi.fn(), remove: vi.fn(), like: vi.fn(), repost: vi.fn(), report: vi.fn() },
  feedApi: { hide: vi.fn(), mute: vi.fn() },
  userApi: { block: vi.fn() },
}))
vi.mock('../auth', () => ({ useAuth: () => ({ me: { id: 'me', username: 'mai' } }) }))

const make = (over = {}) => ({
  id: 'p1', author: { id: 'u2', username: 'lan', display_name: 'Lê Lan' }, content: 'Xin chào', visibility: 'PUBLIC',
  reply_permission: 'EVERYONE', media: [], hashtags: [], like_count: 2, reply_count: 0, repost_count: 0,
  liked_by_me: false, reposted_by_me: false, created_at: new Date().toISOString(), edited_at: null, ...over,
})
const setup = (post, props = {}) => render(<MemoryRouter><Post post={post} {...props} /></MemoryRouter>)
const openMenu = () => userEvent.click(screen.getByRole('button', { name: 'Thêm tùy chọn' }))

beforeEach(() => { vi.resetAllMocks(); vi.spyOn(window, 'confirm').mockReturnValue(true) })

describe('Post: menu', () => {
  it('bài của người khác: có Chặn và Báo cáo, không có Sửa / Xóa; ẩn bài chỉ có ở bảng tin', async () => {
    setup(make())
    await openMenu()
    expect(screen.getByRole('menuitem', { name: 'Chặn @lan' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Báo cáo bài viết' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Sửa bài viết' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Ẩn bài viết này' })).not.toBeInTheDocument()
  })

  it('bài của mình: có Sửa và Xóa, không có Chặn', async () => {
    setup(make({ author: { id: 'me', username: 'mai', display_name: 'Mai' } }))
    await openMenu()
    expect(screen.getByRole('menuitem', { name: 'Sửa bài viết' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Xóa bài viết' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Chặn/ })).not.toBeInTheDocument()
  })
})

describe('Post: chặn', () => {
  it('xác nhận chặn thì gọi API và bài biến mất', async () => {
    userApi.block.mockResolvedValue(null)
    setup(make())
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Chặn @lan' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Chặn' }))
    expect(userApi.block).toHaveBeenCalledWith('lan', true)
    expect(screen.queryByText('Xin chào')).not.toBeInTheDocument()
  })

  it('bấm Hủy thì không chặn', async () => {
    setup(make())
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Chặn @lan' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(userApi.block).not.toHaveBeenCalled()
    expect(screen.getByText('Xin chào')).toBeInTheDocument()
  })

  it('lỗi từ server thì báo lỗi và giữ bài', async () => {
    userApi.block.mockRejectedValue(new Error('Không chặn được'))
    setup(make())
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Chặn @lan' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Chặn' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Không chặn được')
    expect(screen.getByText('Xin chào')).toBeInTheDocument()
  })
})

describe('Post: sửa bài', () => {
  const mine = (over) => make({ author: { id: 'me', username: 'mai', display_name: 'Mai' }, ...over })

  it('sửa nội dung trong 15 phút: chỉ gửi trường đã đổi và cập nhật bài', async () => {
    postApi.update.mockResolvedValue(mine({ content: 'Nội dung mới', edited_at: new Date().toISOString() }))
    setup(mine())
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sửa bài viết' }))
    const box = screen.getByLabelText('Nội dung')
    await userEvent.clear(box)
    await userEvent.type(box, 'Nội dung mới')
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(postApi.update).toHaveBeenCalledWith('p1', { content: 'Nội dung mới' })
    expect(await screen.findByText('Nội dung mới')).toBeInTheDocument()
    expect(screen.getByText(/đã chỉnh sửa/)).toBeInTheDocument()
  })

  it('quá 15 phút: khóa ô nội dung, vẫn đổi được quyền trả lời', async () => {
    const old = new Date(Date.now() - 20 * 60 * 1000).toISOString()
    postApi.update.mockResolvedValue(mine({ created_at: old, reply_permission: 'OFF' }))
    setup(mine({ created_at: old }))
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sửa bài viết' }))
    expect(screen.getByLabelText('Nội dung')).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText('Ai trả lời được'), 'OFF')
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(postApi.update).toHaveBeenCalledWith('p1', { reply_permission: 'OFF' })
  })

  it('không đổi gì thì chỉ đóng hộp thoại, không gọi API', async () => {
    setup(mine())
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sửa bài viết' }))
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(postApi.update).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('server từ chối thì hiện lỗi', async () => {
    postApi.update.mockRejectedValue(new Error('Chỉ được sửa nội dung trong 15 phút sau khi đăng'))
    setup(mine())
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sửa bài viết' }))
    await userEvent.type(screen.getByLabelText('Nội dung'), '!')
    await userEvent.click(screen.getByRole('button', { name: 'Lưu' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('15 phút')
  })
})

describe('Post: người đã thích', () => {
  it('mở danh sách người thích từ menu', async () => {
    postApi.likes.mockResolvedValue({ items: [{ id: 'u3', username: 'thu', display_name: 'Võ Thu' }], next_cursor: null })
    setup(make())
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Xem người đã thích' }))
    expect(await screen.findByText('Võ Thu')).toBeInTheDocument()
    expect(postApi.likes).toHaveBeenCalledWith('p1', undefined)
  })

  it('bài chưa có ai thích thì không có mục này', async () => {
    setup(make({ like_count: 0 }))
    await openMenu()
    expect(screen.queryByRole('menuitem', { name: 'Xem người đã thích' })).not.toBeInTheDocument()
  })
})

describe('Post: ẩn khỏi bảng tin', () => {
  it('ẩn bài rồi hoàn tác', async () => {
    feedApi.hide.mockResolvedValue(null)
    setup(make(), { feedActions: true })
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ẩn bài viết này' }))
    expect(feedApi.hide).toHaveBeenCalledWith('p1', true)
    expect(await screen.findByText('Đã ẩn bài viết này khỏi bảng tin.')).toBeInTheDocument()
    expect(screen.queryByText('Xin chào')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }))
    expect(feedApi.hide).toHaveBeenLastCalledWith('p1', false)
    expect(await screen.findByText('Xin chào')).toBeInTheDocument()
  })

  it('ẩn mọi bài của tác giả dùng id người dùng', async () => {
    feedApi.mute.mockResolvedValue(null)
    setup(make(), { feedActions: true })
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ẩn mọi bài của @lan' }))
    expect(feedApi.mute).toHaveBeenCalledWith('u2', true)
    expect(await screen.findByText('Đã ẩn mọi bài của @lan khỏi bảng tin.')).toBeInTheDocument()
  })

  it('lỗi mạng thì giữ nguyên bài', async () => {
    feedApi.hide.mockRejectedValue(new Error('Mất kết nối'))
    setup(make(), { feedActions: true })
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ẩn bài viết này' }))
    expect(screen.getByText('Xin chào')).toBeInTheDocument()
  })
})
