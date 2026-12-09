import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import ImageViewer from './ImageViewer'

const images = [{ url: '/a.jpg' }, { url: '/b.jpg' }, { url: '/c.jpg' }]

it('chuyển ảnh bằng phím mũi tên (vòng lại ở hai đầu) và đóng bằng Esc', async () => {
  const onClose = vi.fn()
  render(<ImageViewer images={images} start={0} onClose={onClose} />)
  expect(screen.getByRole('img')).toHaveAttribute('src', '/a.jpg')
  await userEvent.keyboard('{ArrowLeft}')
  expect(screen.getByRole('img')).toHaveAttribute('src', '/c.jpg')
  await userEvent.keyboard('{ArrowRight}{ArrowRight}')
  expect(screen.getByRole('img')).toHaveAttribute('src', '/b.jpg')
  await userEvent.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalled()
})

it('một ảnh thì không có nút chuyển', () => {
  render(<ImageViewer images={[images[0]]} onClose={() => {}} />)
  expect(screen.queryByLabelText('Ảnh sau')).toBeNull()
})
