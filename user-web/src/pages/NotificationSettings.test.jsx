import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import NotificationSettings from './NotificationSettings'
import { notifApi, miscApi } from '../api'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  notifApi: { settings: vi.fn(), setSetting: vi.fn() },
  miscApi: { trending: vi.fn(), unread: vi.fn() },
}))
vi.mock('../auth', () => ({ useAuth: () => ({ me: { id: 'u1', username: 'a', display_name: 'A' }, unread: 0, signOut: vi.fn() }) }))

const rows = ['LIKE', 'REPLY', 'REPOST', 'FOLLOW', 'MENTION'].map((type) => ({ type, enabled: true, scope: 'EVERYONE' }))
const setup = () => render(<MemoryRouter><NotificationSettings /></MemoryRouter>)

beforeEach(() => {
  vi.resetAllMocks()
  notifApi.settings.mockResolvedValue(rows)
  miscApi.trending.mockResolvedValue([])
})

describe('NotificationSettings', () => {
  it('hiện 5 công tắc, FOLLOW không có ô phạm vi', async () => {
    setup()
    expect(await screen.findAllByRole('switch')).toHaveLength(5)
    expect(screen.getAllByRole('combobox')).toHaveLength(4)
    expect(screen.getByText('Luôn bật')).toBeInTheDocument()
  })

  it('tắt một loại thì gửi enabled=false và khóa ô phạm vi', async () => {
    notifApi.setSetting.mockResolvedValue({ type: 'LIKE', enabled: false, scope: 'EVERYONE' })
    setup()
    const sw = (await screen.findAllByRole('switch'))[0]
    await userEvent.click(sw)
    expect(notifApi.setSetting).toHaveBeenCalledWith('LIKE', { enabled: false })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('combobox', { name: 'Nhận lượt thích từ' })).toBeDisabled()
  })

  it('đổi phạm vi gửi scope mới', async () => {
    notifApi.setSetting.mockResolvedValue({ type: 'LIKE', enabled: true, scope: 'FOLLOWING' })
    setup()
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Nhận lượt thích từ' }), 'FOLLOWING')
    expect(notifApi.setSetting).toHaveBeenCalledWith('LIKE', { scope: 'FOLLOWING' })
  })

  it('server từ chối thì trả công tắc về giá trị cũ và báo lỗi', async () => {
    notifApi.setSetting.mockRejectedValue(new Error('Lưu thất bại'))
    setup()
    const sw = (await screen.findAllByRole('switch'))[0]
    await userEvent.click(sw)
    expect(await screen.findByRole('alert')).toHaveTextContent('Lưu thất bại')
    expect(sw).toHaveAttribute('aria-checked', 'true')
  })

  it('tải lỗi thì có nút Thử lại và tải lại được', async () => {
    notifApi.settings.mockRejectedValueOnce(new Error('Mạng lỗi'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Mạng lỗi')
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findAllByRole('switch')).toHaveLength(5)
  })
})
