import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import Avatar from './Avatar'

it('có url thì hiện ảnh; ảnh lỗi thì quay về chữ cái đầu', () => {
  const { container } = render(<Avatar name="Hương Nguyễn" url="/a.png" />)
  const img = container.querySelector('img')
  expect(img).toHaveAttribute('src', '/a.png')
  fireEvent.error(img)
  expect(container.querySelector('img')).toBeNull()
  expect(screen.getByText('HN')).toBeInTheDocument()
})

it('không có url thì hiện chữ cái đầu', () => {
  render(<Avatar name="Minh Anh" />)
  expect(screen.getByText('MA')).toBeInTheDocument()
})
