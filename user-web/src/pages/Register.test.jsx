import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Register from './Register'

const setup = () => render(<MemoryRouter><Register /></MemoryRouter>)

describe('Register: username lấy theo email', () => {
  it('gõ email thì username tự điền bằng phần trước @', async () => {
    setup()
    await userEvent.type(screen.getByLabelText('Email'), 'Nguyen.Van_A@gmail.com')
    expect(screen.getByLabelText('Username')).toHaveValue('nguyen.van_a')
  })

  it('ký tự không hợp lệ đổi thành gạch dưới', async () => {
    setup()
    await userEvent.type(screen.getByLabelText('Email'), 'an+tag-1@x.com')
    expect(screen.getByLabelText('Username')).toHaveValue('an_tag_1')
  })

  it('người dùng đã tự sửa username thì không bị ghi đè khi đổi email', async () => {
    setup()
    await userEvent.type(screen.getByLabelText('Username'), 'toi_tu_chon')
    await userEvent.type(screen.getByLabelText('Email'), 'abc@x.com')
    expect(screen.getByLabelText('Username')).toHaveValue('toi_tu_chon')
  })
})
