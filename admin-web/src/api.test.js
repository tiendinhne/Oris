import { describe, it, expect, beforeEach, vi } from 'vitest'

// Môi trường node: giả lập kho lưu trữ của trình duyệt
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
vi.stubGlobal('sessionStorage', store())
vi.stubGlobal('localStorage', store())

const { api, tokens, ApiError, idempotencyKeys, adminApi, setSessionEndHandler } = await import('./api')

const reply = (status, body) => ({ status, ok: status < 400, json: async () => body })

beforeEach(() => {
  tokens.clear()
  vi.stubGlobal('fetch', vi.fn())
  setSessionEndHandler(() => {})
})

describe('idempotencyKeys', () => {
  it('cùng nội dung thì giữ key, đổi nội dung hoặc reset thì tạo key mới', () => {
    const k = idempotencyKeys()
    const a = k.keyFor({ reason: 'spam' })
    expect(k.keyFor({ reason: 'spam' })).toBe(a)
    expect(k.keyFor({ reason: 'khác' })).not.toBe(a)
    const b = k.keyFor({ reason: 'khác' })
    k.reset()
    expect(k.keyFor({ reason: 'khác' })).not.toBe(b)
  })
})

describe('api', () => {
  it('gửi Bearer token và Idempotency-Key', async () => {
    tokens.set({ access_token: 'AT', refresh_token: 'RT' }, false)
    fetch.mockResolvedValue(reply(200, { ok: 1 }))
    await adminApi.deletePost('p1', 'vi phạm', 'KEY-1')
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/post/admin/posts/p1')
    expect(init.method).toBe('DELETE')
    expect(init.headers.Authorization).toBe('Bearer AT')
    expect(init.headers['Idempotency-Key']).toBe('KEY-1')
  })

  it('204 trả null', async () => {
    fetch.mockResolvedValue(reply(204))
    expect(await api('/x')).toBeNull()
  })

  it('lỗi server thành ApiError có status và code', async () => {
    fetch.mockResolvedValue(reply(409, { detail: { code: 'CONFLICT', message: 'Trùng' } }))
    await expect(api('/x')).rejects.toMatchObject({ status: 409, code: 'CONFLICT', message: 'Trùng' })
  })

  it('mất mạng thành ApiError NETWORK', async () => {
    fetch.mockRejectedValue(new TypeError('fail'))
    const err = await api('/x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe('NETWORK')
  })

  it('TOKEN_EXPIRED thì làm mới token rồi gọi lại một lần', async () => {
    tokens.set({ access_token: 'OLD', refresh_token: 'RT' }, false)
    fetch
      .mockResolvedValueOnce(reply(401, { detail: { code: 'TOKEN_EXPIRED' } }))
      .mockResolvedValueOnce(reply(200, { access_token: 'NEW' }))
      .mockResolvedValueOnce(reply(200, { data: 1 }))
    expect(await api('/x')).toEqual({ data: 1 })
    expect(fetch.mock.calls[1][0]).toBe('/api/auth/auth/refresh')
    expect(fetch.mock.calls[2][1].headers.Authorization).toBe('Bearer NEW')
    expect(tokens.get().access_token).toBe('NEW')
  })

  it('401 khác thì xóa token và báo hết phiên', async () => {
    const ended = vi.fn()
    setSessionEndHandler(ended)
    tokens.set({ access_token: 'AT', refresh_token: 'RT' }, false)
    fetch.mockResolvedValue(reply(401, { detail: { code: 'INVALID_TOKEN' } }))
    await expect(api('/x')).rejects.toMatchObject({ status: 401 })
    expect(tokens.get()).toBeNull()
    expect(ended).toHaveBeenCalled()
  })

  it('làm mới thất bại thì coi như hết phiên', async () => {
    const ended = vi.fn()
    setSessionEndHandler(ended)
    tokens.set({ access_token: 'OLD', refresh_token: 'RT' }, false)
    fetch
      .mockResolvedValueOnce(reply(401, { detail: { code: 'TOKEN_EXPIRED' } }))
      .mockResolvedValueOnce(reply(401, { detail: { code: 'INVALID_TOKEN' } }))
    await expect(api('/x')).rejects.toMatchObject({ status: 401 })
    expect(ended).toHaveBeenCalled()
  })

  it('bộ lọc rỗng không vào query string', async () => {
    fetch.mockResolvedValue(reply(200, []))
    await adminApi.users({ q: 'a', status: '', page: null })
    expect(fetch.mock.calls[0][0]).toBe('/api/auth/admin/users?q=a')
  })
})
