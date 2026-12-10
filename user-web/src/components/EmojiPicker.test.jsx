import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EmojiPicker from './EmojiPicker'

// Thay thư viện thật bằng bản giả: một nút bấm là chọn 😀, kèm các prop đã truyền vào để kiểm tra
vi.mock('emoji-picker-react', () => ({
  default: ({ onEmojiClick, colorScheme, labels }) => (
    <div data-testid="picker" data-scheme={colorScheme}>
      <span>{labels.searchPlaceholder}</span>
      <button type="button" onClick={() => onEmojiClick({ emoji: '😀' })}>chọn 😀</button>
    </div>
  ),
}))

describe('EmojiPicker', () => {
  it('mở bảng, chọn emoji thì gọi onPick rồi đóng bảng', async () => {
    const onPick = vi.fn()
    render(<EmojiPicker onPick={onPick} />)
    expect(screen.queryByTestId('picker')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Chèn emoji' }))
    expect(await screen.findByText('Tìm emoji')).toBeInTheDocument() // nhãn tiếng Việt
    await userEvent.click(screen.getByRole('button', { name: 'chọn 😀' }))
    expect(onPick).toHaveBeenCalledWith('😀')
    expect(screen.queryByTestId('picker')).not.toBeInTheDocument()
  })

  it('Esc đóng bảng; bảng theo giao diện tối của trang', async () => {
    document.documentElement.dataset.theme = 'dark'
    render(<EmojiPicker onPick={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Chèn emoji' }))
    expect(await screen.findByTestId('picker')).toHaveAttribute('data-scheme', 'dark')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByTestId('picker')).not.toBeInTheDocument()
    delete document.documentElement.dataset.theme
  })
})
