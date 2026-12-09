import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Search from './Search'
import { searchApi, userApi, miscApi } from '../api'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  searchApi: { posts: vi.fn(), users: vi.fn() },
  userApi: { suggestions: vi.fn(), relations: vi.fn(), follow: vi.fn() },
  miscApi: { trending: vi.fn(), unread: vi.fn() },
}))
const me = { id: 'u1', username: 'minhanh', display_name: 'Minh Anh' }
vi.mock('../auth', () => ({ useAuth: () => ({ me, unread: 0, signOut: vi.fn() }) }))
vi.mock('../components/Post', () => ({ default: ({ post }) => <article>{post.content}</article> }))

const setup = (path = '/search') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/search" element={<Search />} />
        <Route path="/hashtag/:name" element={<p>TRANG HASHTAG</p>} />
      </Routes>
    </MemoryRouter>,
  )

const user = (id, username, n = 3) => ({ id, username, display_name: username.toUpperCase(), follower_count: n })

beforeEach(() => {
  vi.resetAllMocks()
  searchApi.posts.mockResolvedValue({ items: [{ id: 'p1', content: 'kết quả một' }], next_offset: null })
  searchApi.users.mockResolvedValue({ items: [user('u2', 'thuha')], next_offset: null })
  userApi.relations.mockResolvedValue({ following: [] })
  miscApi.trending.mockResolvedValue([])
  userApi.suggestions.mockResolvedValue([])
})

describe('Search', () => {
  it('chưa có từ khóa thì chỉ hiện gợi ý, không gọi API', () => {
    setup()
    expect(screen.getByText(/Nhập từ khóa để tìm bài viết/)).toBeInTheDocument()
    expect(searchApi.posts).not.toHaveBeenCalled()
  })

  it('có q trên URL thì tìm bài viết', async () => {
    setup('/search?q=oris')
    expect(await screen.findByText('kết quả một')).toBeInTheDocument()
    expect(searchApi.posts).toHaveBeenCalledWith('oris', undefined)
  })

  it('gõ từ khóa rồi Enter thì tìm bài viết', async () => {
    setup()
    await userEvent.type(screen.getByRole('searchbox'), 'xin chào{enter}')
    expect(await screen.findByText('kết quả một')).toBeInTheDocument()
    expect(searchApi.posts).toHaveBeenCalledWith('xin chào', undefined)
  })

  it('một hashtag thì chuyển sang trang hashtag', async () => {
    setup()
    await userEvent.type(screen.getByRole('searchbox'), '#Oris{enter}')
    expect(await screen.findByText('TRANG HASHTAG')).toBeInTheDocument()
    expect(searchApi.posts).not.toHaveBeenCalled()
  })

  it('@tên chuyển sang tab Người dùng và bỏ ký tự @', async () => {
    setup()
    await userEvent.type(screen.getByRole('searchbox'), '@thu{enter}')
    expect(await screen.findByText('THUHA')).toBeInTheDocument()
    expect(searchApi.users).toHaveBeenCalledWith('thu', undefined)
    expect(screen.getByText('3 người theo dõi')).toBeInTheDocument()
  })

  it('theo dõi từ kết quả tăng số người theo dõi tại chỗ', async () => {
    userApi.follow.mockResolvedValue({})
    setup('/search?q=thu&tab=users')
    await userEvent.click(await screen.findByRole('button', { name: 'Theo dõi' }))
    expect(userApi.follow).toHaveBeenCalledWith('thuha', true)
    expect(await screen.findByText('4 người theo dõi')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đang theo dõi' })).toBeInTheDocument()
  })

  it('không hiện nút theo dõi ở chính mình', async () => {
    searchApi.users.mockResolvedValue({ items: [user('u1', 'minhanh')], next_offset: null })
    setup('/search?q=minh&tab=users')
    await screen.findByText('MINHANH')
    expect(screen.queryByRole('button', { name: /Theo dõi/ })).not.toBeInTheDocument()
  })

  it('không có kết quả thì hiện trạng thái trống', async () => {
    searchApi.posts.mockResolvedValue({ items: [], next_offset: null })
    setup('/search?q=zzz')
    expect(await screen.findByText('Không tìm thấy bài viết nào.')).toBeInTheDocument()
  })
})
