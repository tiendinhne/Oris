import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PasswordInput from './PasswordInput'

describe('PasswordInput', () => {
  it('mặc định ẩn mật khẩu, bấm nút thì hiện rồi bấm lại thì ẩn', async () => {
    render(<><label htmlFor="pw">Mật khẩu</label><PasswordInput id="pw" defaultValue="Demo1234" /></>)
    const input = screen.getByLabelText('Mật khẩu')
    expect(input).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Hiện' }))
    expect(input).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: 'Ẩn' }))
    expect(input).toHaveAttribute('type', 'password')
  })

  it('nút không gửi form và giữ nguyên giá trị đang gõ', async () => {
    render(<PasswordInput aria-label="mk" defaultValue="abc" />)
    await userEvent.click(screen.getByRole('button', { name: 'Hiện' }))
    expect(screen.getByLabelText('mk')).toHaveValue('abc')
  })
})
