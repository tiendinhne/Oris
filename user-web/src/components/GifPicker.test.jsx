import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import GifPicker from './GifPicker'

const GIF = { type: 'IMAGE', url: 'https://media.giphy.com/media/abc/giphy.gif' }
// Không gọi GIPHY thật: bảng giả có một GIF, bấm là chọn
vi.mock('./GifPanel', () => ({
  default: ({ onPick }) => <button type="button" onClick={() => onPick(GIF)}>gif mèo</button>,
}))

afterEach(() => vi.unstubAllEnvs())

describe('GifPicker', () => {
  it('ẩn nút GIF khi chưa có khóa GIPHY', () => {
    vi.stubEnv('VITE_GIPHY_API_KEY', '')
    render(<GifPicker onPick={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Chèn GIF' })).not.toBeInTheDocument()
  })

  it('có khóa: mở bảng, chọn GIF thì gọi onPick rồi đóng bảng', async () => {
    vi.stubEnv('VITE_GIPHY_API_KEY', 'test-key')
    const onPick = vi.fn()
    render(<GifPicker onPick={onPick} />)
    await userEvent.click(screen.getByRole('button', { name: 'Chèn GIF' }))
    await userEvent.click(await screen.findByRole('button', { name: 'gif mèo' }))
    expect(onPick).toHaveBeenCalledWith(GIF)
    expect(screen.queryByRole('button', { name: 'gif mèo' })).not.toBeInTheDocument()
  })
})
