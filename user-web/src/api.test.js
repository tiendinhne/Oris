import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { userApi, postApi, searchApi, notifApi, fieldErrors, ApiError, idempotencyKeys } from './api'

const ok = (status = 200, body = {}) => ({ ok: true, status, json: async () => body })

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ok()))
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const lastCall = () => globalThis.fetch.mock.calls.at(-1)

describe('userApi', () => {
  it('profile gọi GET đúng đường dẫn', async () => {
    await userApi.profile('a b')
    const [url, init] = lastCall()
    expect(url).toBe('/api/auth/users/a%20b')
    expect(init.method).toBe('GET')
  })

  it('update gửi PATCH với body JSON', async () => {
    await userApi.update({ display_name: 'An' })
    const [url, init] = lastCall()
    expect(url).toBe('/api/auth/users/me')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body)).toEqual({ display_name: 'An' })
  })

  it('follow(…, true) gọi POST, false gọi DELETE', async () => {
    globalThis.fetch.mockResolvedValue(ok(204))
    await userApi.follow('a', true)
    expect(lastCall()[0]).toBe('/api/auth/users/a/follow')
    expect(lastCall()[1].method).toBe('POST')
    await userApi.follow('a', false)
    expect(lastCall()[1].method).toBe('DELETE')
  })

  it('followers và following nhận offset', async () => {
    await userApi.followers('a', { offset: 20 })
    expect(lastCall()[0]).toBe('/api/auth/users/a/followers?offset=20')
    await userApi.following('a', { offset: 20 })
    expect(lastCall()[0]).toBe('/api/auth/users/a/following?offset=20')
    await userApi.followers('a')
    expect(lastCall()[0]).toBe('/api/auth/users/a/followers')
  })

  it('relations gọi GET /users/me/relations', async () => {
    await userApi.relations()
    expect(lastCall()[0]).toBe('/api/auth/users/me/relations')
  })
})

describe('postApi', () => {
  it('byUser thêm ?replies=true', async () => {
    await postApi.byUser('a', { replies: true })
    expect(lastCall()[0]).toBe('/api/post/posts/by-user/a?replies=true')
  })

  it('hashtag mã hóa tên và nhận cursor', async () => {
    await postApi.hashtag('cà phê', { cursor: 'c1' })
    expect(lastCall()[0]).toBe('/api/post/hashtags/c%C3%A0%20ph%C3%AA/posts?cursor=c1')
  })
})

describe('searchApi', () => {
  it('users và posts gửi q và offset', async () => {
    await searchApi.users('@thu', { offset: 20 })
    expect(lastCall()[0]).toBe('/api/search/search/users?q=%40thu&offset=20')
    await searchApi.posts('cà phê')
    expect(lastCall()[0]).toBe('/api/search/search/posts?q=c%C3%A0+ph%C3%AA')
  })
})

describe('notifApi', () => {
  it('list nhận unread và cursor, bỏ unread khi không lọc', async () => {
    await notifApi.list({ unread: true, cursor: 'x' })
    expect(lastCall()[0]).toBe('/api/notification/notifications?unread=true&cursor=x')
    await notifApi.list({ unread: undefined })
    expect(lastCall()[0]).toBe('/api/notification/notifications')
  })

  it('read, readAll gọi POST', async () => {
    await notifApi.read('id1')
    expect(lastCall()[0]).toBe('/api/notification/notifications/id1/read')
    expect(lastCall()[1].method).toBe('POST')
    await notifApi.readAll()
    expect(lastCall()[0]).toBe('/api/notification/notifications/read-all')
    expect(lastCall()[1].method).toBe('POST')
  })

  it('setSetting gửi PUT với body', async () => {
    await notifApi.setSetting('LIKE', { enabled: false })
    const [url, init] = lastCall()
    expect(url).toBe('/api/notification/notifications/settings/LIKE')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toEqual({ enabled: false })
  })
})

describe('fieldErrors', () => {
  it('đọc dạng object của 409', () => {
    const err = new ApiError(409, { code: 'ALREADY_EXISTS', fields: { username: 'Đã được sử dụng' } })
    expect(fieldErrors(err)).toEqual({ username: 'Đã được sử dụng' })
  })

  it('đọc dạng mảng của 422', () => {
    const err = new ApiError(422, {
      code: 'VALIDATION_ERROR',
      fields: [{ field: 'display_name', message: 'Quá dài' }, { field: 'bio', message: 'Quá dài' }],
    })
    expect(fieldErrors(err)).toEqual({ display_name: 'Quá dài', bio: 'Quá dài' })
  })

  it('không có fields thì trả {}', () => {
    expect(fieldErrors(new ApiError(500, { code: 'X' }))).toEqual({})
    expect(fieldErrors(new Error('boom'))).toEqual({})
    expect(fieldErrors(undefined)).toEqual({})
  })
})

describe('Idempotency-Key', () => {
  it('create gửi header Idempotency-Key khi có key, không gửi khi không có', async () => {
    await postApi.create({ content: 'a' }, 'k-1')
    expect(lastCall()[1].headers['Idempotency-Key']).toBe('k-1')
    await postApi.create({ content: 'a' })
    expect(lastCall()[1].headers['Idempotency-Key']).toBeUndefined()
  })

  it('reply và report cũng gửi key', async () => {
    await postApi.reply('p1', { content: 'a' }, 'k-2')
    expect(lastCall()[1].headers['Idempotency-Key']).toBe('k-2')
    await postApi.report('p1', { reason: 'SPAM' }, 'k-3')
    expect(lastCall()[1].headers['Idempotency-Key']).toBe('k-3')
  })

  it('thử lại cùng nội dung giữ nguyên key, đổi nội dung hoặc reset thì tạo key mới', () => {
    const keys = idempotencyKeys()
    const k1 = keys.keyFor({ content: 'a' })
    expect(keys.keyFor({ content: 'a' })).toBe(k1)
    const k2 = keys.keyFor({ content: 'b' })
    expect(k2).not.toBe(k1)
    keys.reset()
    expect(keys.keyFor({ content: 'b' })).not.toBe(k2)
  })
})

describe('SSE thông báo thời gian thực', () => {
  it('parseSseBlock đọc event và data, bỏ qua chú thích ping', async () => {
    const { parseSseBlock } = await import('./api')
    expect(parseSseBlock('event: notification\ndata: {"unread":3,"message":"x"}')).toEqual({ event: 'notification', data: { unread: 3, message: 'x' } })
    expect(parseSseBlock(': ping')).toBeNull()
    expect(parseSseBlock('event: notification\ndata: không-phải-json')).toBeNull()
  })

  it('streamNotifications gửi Bearer token và gọi onEvent cho từng sự kiện (kể cả khi bị cắt giữa chừng)', async () => {
    const { streamNotifications, tokens } = await import('./api')
    tokens.set({ access_token: 'AT', refresh_token: 'RT' }, false)
    const enc = new TextEncoder()
    const body = new ReadableStream({
      start(c) {
        c.enqueue(enc.encode('retry: 3000\n\n: ping\n\nevent: notification\nda'))
        c.enqueue(enc.encode('ta: {"unread":2}\n\n'))
        c.close()
      },
    })
    const calls = []
    globalThis.fetch = vi.fn().mockResolvedValueOnce({ status: 200, ok: true, body })
      .mockImplementation(() => new Promise(() => {})) // lần nối lại: treo, không làm gì
    const stop = streamNotifications((ev, data) => calls.push([ev, data]))
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual(['notification', { unread: 2 }])
    expect(fetch.mock.calls[0][0]).toBe('/api/notification/notifications/stream')
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer AT')
    stop()
  })
})
