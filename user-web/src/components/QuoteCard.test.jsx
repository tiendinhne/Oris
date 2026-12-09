import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import { deviceLabel } from './SessionsCard'
import QuoteCard from './QuoteCard'

const wrap = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)

it('khung trích dẫn có liên kết tới bài gốc, tên và nội dung', () => {
  wrap(<QuoteCard quote={{ id: 'p1', author: { display_name: 'Ana', username: 'ana' }, content: 'Nội dung gốc', media: [], created_at: new Date().toISOString() }} />)
  expect(screen.getByRole('link', { name: /Ana/ })).toHaveAttribute('href', '/post/p1')
  expect(screen.getByText('Nội dung gốc')).toBeInTheDocument()
})

it('bài gốc không khả dụng thì chỉ báo, không có liên kết', () => {
  wrap(<QuoteCard quote={{ id: 'p1', unavailable: true }} />)
  expect(screen.getByText(/không còn khả dụng/)).toBeInTheDocument()
  expect(screen.queryByRole('link')).toBeNull()
})

it('deviceLabel nhận ra trình duyệt và hệ điều hành', () => {
  expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64) AppleWebKit Chrome/120 Safari/537')).toBe('Chrome trên Windows')
  expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17) AppleWebKit Version/17 Safari/604')).toBe('Safari trên iPhone/iPad')
  expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Edg/120')).toBe('Edge trên Windows')
  expect(deviceLabel(null)).toBe('Thiết bị không rõ')
})
