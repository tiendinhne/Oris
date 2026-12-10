import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import PostDetail from './PostDetail'
import { postApi } from '../api'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  postApi: { get: vi.fn(), replies: vi.fn(), reply: vi.fn() },
}))
vi.mock('../auth', () => ({ useAuth: () => ({ me: { id: 'u1', username: 'mai', display_name: 'Mai' } }) }))
// Khung trang và thẻ bài không phải thứ đang kiểm tra: thay bằng bản đơn giản
vi.mock('../components/Shell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('../components/Post', () => ({ default: ({ post }) => <article>{post.content ?? 'GIF'}</article> }))
vi.mock('emoji-picker-react', () => ({
  default: ({ onEmojiClick }) => <button type="button" onClick={() => onEmojiClick({ emoji: '🔥' })}>chọn 🔥</button>,
}))
const GIF = { type: 'IMAGE', url: 'https://media.giphy.com/media/abc/giphy.gif' }
vi.mock('../components/GifPanel', () => ({
  default: ({ onPick }) => <button type="button" onClick={() => onPick(GIF)}>gif mèo</button>,
}))

const post = { id: 'p1', content: 'Bài gốc', reply_count: 0, reply_permission: 'EVERYONE', is_mine: false,
  author: { id: 'u2', username: 'lan', display_name: 'Lan' } }

const open = () => render(
  <MemoryRouter initialEntries={['/post/p1']}>
    <Routes><Route path="/post/:id" element={<PostDetail />} /></Routes>
  </MemoryRouter>,
)

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('VITE_GIPHY_API_KEY', 'test-key')
  postApi.get.mockResolvedValue(post)
  postApi.replies.mockResolvedValue({ items: [], next_cursor: null })
  postApi.reply.mockImplementation(async (id, body) => ({ id: 'r1', ...body }))
})

describe('PostDetail – bình luận kèm emoji và GIF', () => {
  it('chỉ chọn GIF, không gõ chữ: vẫn gửi được, nội dung null và media là GIF', async () => {
    open()
    const send = await screen.findByRole('button', { name: 'Trả lời' })
    expect(send).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Chèn GIF' }))
    await userEvent.click(await screen.findByRole('button', { name: 'gif mèo' }))
    expect(screen.getByAltText('GIF đã chọn')).toHaveAttribute('src', GIF.url)
    await userEvent.click(send)
    expect(postApi.reply).toHaveBeenCalledWith('p1', { content: null, media: [GIF] }, expect.any(String))
    expect(screen.queryByAltText('GIF đã chọn')).not.toBeInTheDocument() // gửi xong thì xóa GIF đã chọn
  })

  it('emoji chèn vào cuối câu; bỏ GIF thì gửi chữ không kèm media', async () => {
    open()
    const box = await screen.findByLabelText('Trả lời Lan')
    await userEvent.type(box, 'Hay quá')
    await userEvent.click(screen.getByRole('button', { name: 'Chèn emoji' }))
    await userEvent.click(await screen.findByRole('button', { name: 'chọn 🔥' }))
    expect(box).toHaveValue('Hay quá🔥')
    await userEvent.click(screen.getByRole('button', { name: 'Chèn GIF' }))
    await userEvent.click(await screen.findByRole('button', { name: 'gif mèo' }))
    await userEvent.click(screen.getByRole('button', { name: 'Bỏ GIF' }))
    await userEvent.click(screen.getByRole('button', { name: 'Trả lời' }))
    expect(postApi.reply).toHaveBeenCalledWith('p1', { content: 'Hay quá🔥', media: [] }, expect.any(String))
  })
})
