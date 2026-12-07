import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Hashtag from './Hashtag'
import { postApi, miscApi } from '../api'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  postApi: { hashtag: vi.fn() },
  miscApi: { trending: vi.fn(), unread: vi.fn() },
}))
vi.mock('../auth', () => ({ useAuth: () => ({ me: { id: 'u1', username: 'a', display_name: 'A' }, unread: 0, signOut: vi.fn() }) }))
vi.mock('../components/Post', () => ({ default: ({ post }) => <article>{post.content}</article> }))

const setup = (path = '/hashtag/Oris') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/hashtag/:name" element={<Hashtag />} /></Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.resetAllMocks()
  postApi.hashtag.mockResolvedValue({ items: [{ id: 'p1', content: 'bài một' }], next_cursor: null })
  miscApi.trending.mockResolvedValue([])
})

describe('Hashtag', () => {
  it('chuẩn hóa tên về chữ thường, gọi API và hiện bài viết', async () => {
    setup()
    expect(await screen.findByText('bài một')).toBeInTheDocument()
    expect(postApi.hashtag).toHaveBeenCalledWith('oris', undefined)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('#oris')
  })

  it('hiện thứ hạng khi hashtag đang thịnh hành', async () => {
    miscApi.trending.mockResolvedValue([{ hashtag: 'oris', rank: 2, post_count: 1500 }])
    setup()
    expect(await screen.findByText(/Đứng thứ 2 trong hashtag thịnh hành/)).toBeInTheDocument()
  })

  it('không thịnh hành thì hiện mô tả mặc định', async () => {
    setup()
    expect(await screen.findByText('Bài viết mới nhất có hashtag này')).toBeInTheDocument()
  })

  it('chưa có bài thì hiện trạng thái trống', async () => {
    postApi.hashtag.mockResolvedValue({ items: [], next_cursor: null })
    setup()
    expect(await screen.findByText('Chưa có bài viết nào với hashtag này.')).toBeInTheDocument()
  })

  it('lỗi tải thì hiện cảnh báo kèm Thử lại', async () => {
    postApi.hashtag.mockRejectedValue(new Error('Máy chủ lỗi'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ lỗi')
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
  })
})
