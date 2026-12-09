import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { postApi } from '../api'
import PollView from './PollView'

vi.mock('../api', () => ({ postApi: { vote: vi.fn() } }))

const future = new Date(Date.now() + 3 * 3600 * 1000 + 5 * 60 * 1000).toISOString()
const open = { options: [{ id: 'a', text: 'Cafe', votes: 0 }, { id: 'b', text: 'Tra', votes: 0 }], total_votes: 0, my_vote: null, ends_at: future, closed: false }
const post = { id: 'p1', poll: open }

describe('PollView', () => {
  beforeEach(() => vi.resetAllMocks())

  it('chưa bình chọn thì hiện nút; bấm thì gửi lên và trả bài đã cập nhật', async () => {
    const voted = { ...post, poll: { ...open, my_vote: 'a', total_votes: 1, options: [{ ...open.options[0], votes: 1 }, open.options[1]] } }
    postApi.vote.mockResolvedValue(voted)
    const onUpdated = vi.fn()
    render(<PollView post={post} onUpdated={onUpdated} />)
    expect(screen.getByText(/còn 3 giờ/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cafe' }))
    expect(postApi.vote).toHaveBeenCalledWith('p1', 'a')
    expect(onUpdated).toHaveBeenCalledWith(voted)
  })

  it('đã bình chọn hoặc hết hạn thì hiện kết quả phần trăm, không còn nút', () => {
    const done = { ...open, my_vote: 'b', total_votes: 4, closed: true, options: [{ ...open.options[0], votes: 1 }, { ...open.options[1], votes: 3 }] }
    render(<PollView post={{ ...post, poll: done }} onUpdated={() => {}} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('25%')).toBeInTheDocument()
    expect(screen.getByText('75%')).toBeInTheDocument()
    expect(screen.getByText(/4 lượt bình chọn · đã kết thúc/)).toBeInTheDocument()
  })

  it('hiện lỗi từ server khi bình chọn thất bại', async () => {
    postApi.vote.mockRejectedValue(new Error('Bạn đã bình chọn khảo sát này rồi'))
    render(<PollView post={post} onUpdated={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Tra' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('đã bình chọn')
  })
})
