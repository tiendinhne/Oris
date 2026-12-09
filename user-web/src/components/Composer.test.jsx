import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Composer from './Composer'
import { postApi } from '../api'

vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal()), postApi: { create: vi.fn(), upload: vi.fn() } }))

const me = { id: 'u1', username: 'mai', display_name: 'Mai' }
const created = { id: 'p9', content: 'x' }
const setup = (onCreated = vi.fn()) => { render(<Composer me={me} onCreated={onCreated} />); return onCreated }
const addLink = async (link) => {
  if (!screen.queryByLabelText('Liên kết ảnh hoặc video')) await userEvent.click(screen.getByRole('button', { name: 'Dán liên kết' }))
  const input = screen.getByLabelText('Liên kết ảnh hoặc video')
  await userEvent.clear(input)
  await userEvent.click(input)
  await userEvent.paste(link) // dán một lần: gõ từng ký tự rất chậm khi máy bận, test quá hạn rồi chạy ngầm làm hỏng test sau
  await userEvent.click(screen.getByRole('button', { name: 'Thêm' }))
}

beforeEach(() => { vi.resetAllMocks(); postApi.create.mockResolvedValue(created) })

describe('Composer', () => {
  it('nút Đăng bị khóa khi chưa có chữ lẫn media', async () => {
    setup()
    expect(screen.getByRole('button', { name: 'Đăng' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Nội dung bài viết'), 'Xin chào')
    expect(screen.getByRole('button', { name: 'Đăng' })).toBeEnabled()
  })

  it('chỉ chữ: gửi mặc định công khai, ai cũng trả lời được, rồi xóa ô nhập', async () => {
    const onCreated = setup()
    await userEvent.type(screen.getByLabelText('Nội dung bài viết'), 'Xin chào')
    await userEvent.click(screen.getByRole('button', { name: 'Đăng' }))
    expect(postApi.create).toHaveBeenCalledWith(
      { content: 'Xin chào', media: [], visibility: 'PUBLIC', reply_permission: 'EVERYONE' }, expect.any(String))
    expect(onCreated).toHaveBeenCalledWith(created)
    expect(screen.getByLabelText('Nội dung bài viết')).toHaveValue('')
  })

  it('thêm ảnh và video bằng liên kết, tự nhận loại theo đuôi tệp', async () => {
    setup()
    await addLink('https://example.com/a.jpg')
    await addLink('https://example.com/clip.mp4')
    expect(screen.getByRole('img', { name: 'Ảnh 1' })).toHaveAttribute('src', 'https://example.com/a.jpg')
    expect(screen.getByText('Video')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Đăng' })) // chỉ có media, không chữ
    const body = postApi.create.mock.calls[0][0]
    expect(body.content).toBeNull()
    expect(body.media).toEqual([{ type: 'IMAGE', url: 'https://example.com/a.jpg' }, { type: 'VIDEO', url: 'https://example.com/clip.mp4' }])
  })

  it('từ chối liên kết không phải http(s), trùng, quá 4 mục và video thứ hai', async () => {
    setup()
    await addLink('javascript:alert(1)')
    expect(screen.getByRole('alert')).toHaveTextContent('http://')
    await addLink('https://example.com/a.jpg')
    await addLink('https://example.com/a.jpg')
    expect(screen.getByRole('alert')).toHaveTextContent('đã được thêm')
    await addLink('https://example.com/v1.mp4')
    await addLink('https://example.com/v2.mp4')
    expect(screen.getByRole('alert')).toHaveTextContent('một video')
    await addLink('https://example.com/b.jpg')
    await addLink('https://example.com/c.jpg')
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByRole('button', { name: /Ảnh \/ video/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Dán liên kết' })).toBeDisabled()
  })

  it('xóa một ảnh khỏi danh sách', async () => {
    setup()
    await addLink('https://example.com/a.jpg')
    await userEvent.click(screen.getByRole('button', { name: 'Xóa ảnh 1' }))
    expect(screen.queryByRole('img', { name: 'Ảnh 1' })).not.toBeInTheDocument()
  })

  it('chọn chế độ xem và tắt trả lời thì gửi lên server', async () => {
    setup()
    await userEvent.type(screen.getByLabelText('Nội dung bài viết'), 'Riêng tư')
    await userEvent.selectOptions(screen.getByLabelText('Ai xem được'), 'PRIVATE')
    await userEvent.selectOptions(screen.getByLabelText('Ai trả lời được'), 'OFF')
    await userEvent.click(screen.getByRole('button', { name: 'Đăng' }))
    expect(postApi.create.mock.calls[0][0]).toMatchObject({ visibility: 'PRIVATE', reply_permission: 'OFF' })
  })

  it('lỗi từ server thì hiện thông báo và giữ nguyên nội dung', async () => {
    postApi.create.mockRejectedValue(new Error('Máy chủ lỗi'))
    const onCreated = setup()
    await userEvent.type(screen.getByLabelText('Nội dung bài viết'), 'Giữ lại')
    await userEvent.click(screen.getByRole('button', { name: 'Đăng' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Máy chủ lỗi')
    expect(screen.getByLabelText('Nội dung bài viết')).toHaveValue('Giữ lại')
    expect(onCreated).not.toHaveBeenCalled()
  })
})

describe('Composer: chọn file từ máy', () => {
  const file = (name, type, size = 10) => new File([new Uint8Array(size)], name, { type })
  const pick = (...files) => userEvent.upload(screen.getByLabelText('Chọn ảnh hoặc video từ máy'), files)

  it('chọn ảnh thì tải lên rồi hiện xem trước và gửi đúng url khi đăng', async () => {
    postApi.upload.mockResolvedValue({ type: 'IMAGE', url: '/api/post/media/' + 'a'.repeat(32) + '.png' })
    setup()
    await pick(file('anh.png', 'image/png'))
    expect(await screen.findByRole('img', { name: 'Ảnh 1' })).toHaveAttribute('src', '/api/post/media/' + 'a'.repeat(32) + '.png')
    expect(postApi.upload).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Đăng' }))
    expect(postApi.create.mock.calls[0][0].media).toEqual([{ type: 'IMAGE', url: '/api/post/media/' + 'a'.repeat(32) + '.png' }])
  })

  it('chọn nhiều file một lúc, ảnh và video', async () => {
    postApi.upload
      .mockResolvedValueOnce({ type: 'IMAGE', url: '/api/post/media/' + '1'.repeat(32) + '.jpg' })
      .mockResolvedValueOnce({ type: 'VIDEO', url: '/api/post/media/' + '2'.repeat(32) + '.mp4' })
    setup()
    await pick(file('a.jpg', 'image/jpeg'), file('b.mp4', 'video/mp4'))
    expect(await screen.findByText('Video')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('từ chối file không phải ảnh / video và file quá lớn, không gọi API', async () => {
    setup()
    // applyAccept: false vì hộp chọn file thật đã lọc theo `accept`; ở đây giả lập file lọt qua (kéo thả, đổi bộ lọc...)
    await userEvent.setup({ applyAccept: false }).upload(screen.getByLabelText('Chọn ảnh hoặc video từ máy'), file('ghi-chu.pdf', 'application/pdf'))
    expect(screen.getByRole('alert')).toHaveTextContent('không phải ảnh')
    await pick(file('to.png', 'image/png', 5 * 1024 * 1024 + 1))
    expect(screen.getByRole('alert')).toHaveTextContent('quá lớn')
    expect(postApi.upload).not.toHaveBeenCalled()
  })

  it('server từ chối thì báo lỗi và không thêm ảnh', async () => {
    postApi.upload.mockRejectedValue(new Error('Chỉ nhận ảnh JPEG, PNG, GIF, WebP hoặc video MP4, WebM'))
    setup()
    await pick(file('gia.png', 'image/png'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Chỉ nhận ảnh')
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('không cho đăng video thứ hai', async () => {
    postApi.upload.mockResolvedValue({ type: 'VIDEO', url: '/api/post/media/' + '3'.repeat(32) + '.mp4' })
    setup()
    await pick(file('a.mp4', 'video/mp4'))
    await screen.findByText('Video')
    await pick(file('b.webm', 'video/webm'))
    expect(await screen.findByRole('alert')).toHaveTextContent('một video')
    expect(postApi.upload).toHaveBeenCalledTimes(1)
  })

  it('khảo sát: cần ít nhất 2 lựa chọn mới đăng được, gửi kèm poll và khóa ảnh / video', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Khảo sát' }))
    expect(screen.getByRole('button', { name: /Ảnh \/ video/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Đăng' })).toBeDisabled()
    await userEvent.click(screen.getByLabelText('Lựa chọn 1'))
    await userEvent.paste('Cafe')
    expect(screen.getByRole('button', { name: 'Đăng' })).toBeDisabled() // mới có 1 lựa chọn
    await userEvent.click(screen.getByLabelText('Lựa chọn 2'))
    await userEvent.paste('Trà')
    await userEvent.type(screen.getByLabelText('Nội dung bài viết'), 'Uống gì?')
    await userEvent.click(screen.getByRole('button', { name: 'Đăng' }))
    expect(postApi.create.mock.calls[0][0]).toMatchObject({ content: 'Uống gì?', poll: { options: ['Cafe', 'Trà'], duration_hours: 24 } })
  })
})
