import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { searchApi, userApi } from '../api'
import MentionTextarea from './MentionTextarea'

vi.mock('../api', () => ({ searchApi: { users: vi.fn() }, userApi: { following: vi.fn(), suggestions: vi.fn() } }))
vi.mock('../auth', () => ({ useAuth: () => ({ me: { id: 'me', username: 'mai' } }) }))

function Box() {
  const [v, setV] = useState('')
  return <MentionTextarea aria-label="nd" value={v} onChange={(e) => setV(e.target.value)} />
}
const ana = { id: 'u1', username: 'ana', display_name: 'Ana Nguyễn', avatar_url: null }
const anh = { id: 'u2', username: 'anh.le', display_name: 'Anh Lê', avatar_url: null }

describe('MentionTextarea', () => {
  beforeEach(() => { vi.resetAllMocks(); searchApi.users.mockResolvedValue({ items: [ana, anh] }) })

  it('mới gõ @ thì gợi ý những người đang theo dõi', async () => {
    userApi.following.mockResolvedValue({ items: [ana] })
    render(<Box />)
    await userEvent.type(screen.getByRole('combobox'), '@')
    expect(await screen.findByRole('option', { name: /Ana Nguyễn/ })).toBeInTheDocument()
    expect(userApi.following).toHaveBeenCalledWith('mai')
    expect(searchApi.users).not.toHaveBeenCalled()
  })

  it('chưa theo dõi ai thì mới gõ @ sẽ lấy người được gợi ý', async () => {
    userApi.following.mockResolvedValue({ items: [] })
    userApi.suggestions.mockResolvedValue([anh])
    render(<Box />)
    await userEvent.type(screen.getByRole('combobox'), '@')
    expect(await screen.findByRole('option', { name: /Anh Lê/ })).toBeInTheDocument()
  })

  it('gõ @an thì gợi ý, Enter chèn @username kèm khoảng trắng', async () => {
    render(<Box />)
    await userEvent.type(screen.getByRole('combobox'), 'Chào @an')
    expect(await screen.findByRole('listbox')).toBeInTheDocument()
    expect(searchApi.users).toHaveBeenCalledWith('an')
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(screen.getByRole('combobox')).toHaveValue('Chào @anh.le ')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('email hoặc @ giữa từ thì không gợi ý; Esc đóng danh sách', async () => {
    render(<Box />)
    await userEvent.type(screen.getByRole('combobox'), 'a@b')
    await new Promise((r) => setTimeout(r, 300))
    expect(searchApi.users).not.toHaveBeenCalled()
    await userEvent.type(screen.getByRole('combobox'), ' @a')
    await screen.findByRole('listbox')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
  })
})
