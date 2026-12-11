// Gọi API qua proxy của Vite: /api/<service>/... → service tương ứng.
// Tự làm mới access token khi hết hạn (TOKEN_EXPIRED) rồi gọi lại một lần.

const KEY = 'user_tokens'

const read = () => sessionStorage.getItem(KEY) || localStorage.getItem(KEY)
export const tokens = {
  get: () => JSON.parse(read() || 'null'),
  // remember bỏ trống = giữ nguyên nơi đang lưu (dùng khi làm mới access token)
  set: (t, remember) => {
    const persist = remember ?? !sessionStorage.getItem(KEY)
    tokens.clear()
    ;(persist ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(t))
  },
  clear: () => { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY) },
}

export class ApiError extends Error {
  constructor(status, detail) {
    super(detail?.message || 'Đã có lỗi xảy ra, vui lòng thử lại')
    this.status = status
    this.code = detail?.code || 'UNKNOWN'
    this.detail = detail || {}
  }
}

// Idempotency-Key cho thao tác ghi (đăng bài, trả lời, báo cáo, xóa bài...): thử lại cùng nội dung (mất mạng, bấm lại)
// thì gửi lại đúng key cũ để server trả kết quả lần đầu thay vì tạo trùng; nội dung đổi thì tạo key mới.
export function idempotencyKeys() {
  let last = null
  return {
    keyFor(body) {
      const s = JSON.stringify(body)
      if (last?.s !== s) last = { s, key: crypto.randomUUID() }
      return last.key
    },
    reset() { last = null }, // gọi sau khi thành công: lần gửi sau là thao tác mới
  }
}

let onSessionEnd = () => {}
export const setSessionEndHandler = (fn) => { onSessionEnd = fn }

// Lời nhắn hiện ở trang Đăng nhập khi phiên bị server cắt (tài khoản bị khóa / tắt), đọc một lần rồi xóa
const NOTICE = 'session_notice'
export const sessionNotice = {
  set: (msg) => sessionStorage.setItem(NOTICE, msg),
  peek: () => sessionStorage.getItem(NOTICE) || '',
  clear: () => sessionStorage.removeItem(NOTICE),
}

async function raw(path, { method = 'GET', body, token, idempotencyKey } = {}) {
  const form = body instanceof FormData // tải file lên: để trình duyệt tự đặt Content-Type (kèm boundary)
  const headers = form ? {} : { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  let res
  try {
    res = await fetch(path, { method, headers, body: form ? body : body ? JSON.stringify(body) : undefined })
  } catch {
    throw new ApiError(0, { code: 'NETWORK', message: 'Không kết nối được máy chủ' })
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.detail)
  return data
}

export async function refreshAccessToken() {
  const t = tokens.get()
  if (!t?.refresh_token) return null
  try {
    const data = await raw('/api/auth/auth/refresh', { method: 'POST', body: { refresh_token: t.refresh_token } })
    tokens.set({ ...t, access_token: data.access_token })
    return data.access_token
  } catch {
    return null
  }
}

export async function api(path, options = {}) {
  try {
    return await raw(path, { ...options, token: tokens.get()?.access_token })
  } catch (err) {
    if (err.status === 401 && err.code === 'TOKEN_EXPIRED') {
      const fresh = await refreshAccessToken()
      if (fresh) return raw(path, { ...options, token: fresh })
    }
    if (err.status === 401) {
      if (err.code === 'SESSION_REVOKED') sessionNotice.set(err.message)
      tokens.clear()
      onSessionEnd()
    }
    throw err
  }
}

const qs = (params = {}) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))
  return s.toString() ? `?${s}` : ''
}
const post = (path, body, idempotencyKey) => api(path, { method: 'POST', body: body ?? {}, idempotencyKey })

// Lỗi theo trường: 409 trả object {trường: thông_báo}, 422 trả mảng [{field, message}].
export const fieldErrors = (err) => {
  const f = err?.detail?.fields
  if (Array.isArray(f)) return Object.fromEntries(f.map((x) => [x.field, x.message]))
  return f && typeof f === 'object' ? { ...f } : {}
}

export const authApi = {
  login: (email, password) => raw('/api/auth/auth/login', { method: 'POST', body: { email, password } }),
  logout: (refresh_token) => raw('/api/auth/auth/logout', { method: 'POST', body: { refresh_token } }),
  register: (body) => raw('/api/auth/auth/register', { method: 'POST', body }),
  verifyEmail: (email, code) => raw('/api/auth/auth/verify-email', { method: 'POST', body: { email, code } }),
  resendOtp: (email) => raw('/api/auth/auth/resend-otp', { method: 'POST', body: { email } }),
  me: () => api('/api/auth/auth/me'),
  forgot: (email) => raw('/api/auth/auth/forgot-password', { method: 'POST', body: { email } }),
  reset: (token, new_password) => raw('/api/auth/auth/reset-password', { method: 'POST', body: { token, new_password } }),
}

export const userApi = {
  profile: (username) => api(`/api/auth/users/${encodeURIComponent(username)}`),
  update: (body) => api('/api/auth/users/me', { method: 'PATCH', body }),
  follow: (username, on) => api(`/api/auth/users/${encodeURIComponent(username)}/follow`, { method: on ? 'POST' : 'DELETE' }),
  followers: (username, p) => api(`/api/auth/users/${encodeURIComponent(username)}/followers${qs(p)}`),
  following: (username, p) => api(`/api/auth/users/${encodeURIComponent(username)}/following${qs(p)}`),
  blocks: () => api('/api/auth/users/me/blocks'),
  block: (username, on) => api(`/api/auth/users/${encodeURIComponent(username)}/block`, { method: on ? 'POST' : 'DELETE' }),
  changePassword: (old_password, new_password) => post('/api/auth/users/me/password', { old_password, new_password }),
  deactivate: (password) => api('/api/auth/users/me', { method: 'DELETE', body: { password } }),
  suggestions: (limit) => api(`/api/auth/users/me/suggestions${qs({ limit })}`),
  sessions: (refresh_token) => post('/api/auth/users/me/sessions', { refresh_token }),
  revokeSession: (id) => api(`/api/auth/users/me/sessions/${id}`, { method: 'DELETE' }),
  revokeOtherSessions: (refresh_token) => post('/api/auth/users/me/sessions/revoke-others', { refresh_token }),
  relations: () => api('/api/auth/users/me/relations'),
}

export const postApi = {
  create: (body, key) => post('/api/post/posts', body, key),
  get: (id) => api(`/api/post/posts/${id}`),
  replies: (id, p) => api(`/api/post/posts/${id}/replies${qs(p)}`),
  reply: (id, body, key) => post(`/api/post/posts/${id}/replies`, body, key),
  like: (id, on) => api(`/api/post/posts/${id}/like`, { method: on ? 'POST' : 'DELETE' }),
  pin: (id, on) => api(`/api/post/posts/${id}/pin`, { method: on ? 'POST' : 'DELETE' }),
  vote: (id, option_id) => post(`/api/post/posts/${id}/vote`, { option_id }),
  bookmark: (id, on) => api(`/api/post/posts/${id}/bookmark`, { method: on ? 'POST' : 'DELETE' }),
  bookmarks: (p) => api(`/api/post/posts/bookmarks${qs(p)}`),
  repost: (id, on) => api(`/api/post/posts/${id}/repost`, { method: on ? 'POST' : 'DELETE' }),
  remove: (id) => api(`/api/post/posts/${id}`, { method: 'DELETE' }),
  update: (id, body) => api(`/api/post/posts/${id}`, { method: 'PATCH', body }),
  upload: (file) => {
    const form = new FormData()
    form.append('file', file)
    return api('/api/post/media', { method: 'POST', body: form }) // { type, url }
  },
  likes: (id, p) => api(`/api/post/posts/${id}/likes${qs(p)}`),
  report: (id, body, key) => post(`/api/post/posts/${id}/report`, body, key),
  hashtag: (name, p) => api(`/api/post/hashtags/${encodeURIComponent(name)}/posts${qs(p)}`),
  byUser: (username, p) => api(`/api/post/posts/by-user/${encodeURIComponent(username)}${qs(p)}`),
}

export const feedApi = {
  following: (p) => api(`/api/feed/feed${qs(p)}`),
  explore: (p) => api(`/api/feed/feed/explore${qs(p)}`),
  hide: (postId, on) => api(`/api/feed/feed/hide/${postId}`, { method: on ? 'POST' : 'DELETE' }),
  mute: (userId, on) => api(`/api/feed/feed/mute/${userId}`, { method: on ? 'POST' : 'DELETE' }),
}

export const searchApi = {
  users: (q, p) => api(`/api/search/search/users${qs({ q, ...p })}`),
  posts: (q, p) => api(`/api/search/search/posts${qs({ q, ...p })}`),
}

export const notifApi = {
  list: (p) => api(`/api/notification/notifications${qs(p)}`),
  read: (id) => api(`/api/notification/notifications/${id}/read`, { method: 'POST', body: {} }),
  readAll: () => api('/api/notification/notifications/read-all', { method: 'POST', body: {} }),
  settings: () => api('/api/notification/notifications/settings'),
  setSetting: (type, body) => api(`/api/notification/notifications/settings/${type}`, { method: 'PUT', body }),
}

export const miscApi = {
  trending: () => api('/api/search/trending/hashtags'),
  unread: () => api('/api/notification/notifications/unread-count'),
}

// ---- Thông báo thời gian thực (Server-Sent Events) ----
// Dùng fetch thay EventSource vì EventSource không gửi được header Authorization (không muốn để token trên URL).

/** Tách một khối SSE ("event: x" rồi "data: {...}") thành { event, data }; khối chú thích (": ping") trả null. */
export function parseSseBlock(block) {
  let event = 'message'
  const data = []
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) data.push(line.slice(5).trim())
  }
  if (!data.length) return null
  try { return { event, data: JSON.parse(data.join('\n')) } } catch { return null }
}

async function readSse(body, onEvent) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buf += decoder.decode(value, { stream: true })
    let i
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const msg = parseSseBlock(buf.slice(0, i))
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '')
      if (msg) onEvent(msg.event, msg.data)
    }
  }
}

/** Mở luồng thông báo, tự nối lại (chờ tăng dần tới 30 giây) và tự làm mới token hết hạn. Trả về hàm đóng luồng. */
export function streamNotifications(onEvent) {
  const ctrl = new AbortController()
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  ;(async () => {
    let delay = 1000
    let retried401 = false
    while (!ctrl.signal.aborted) {
      try {
        const res = await fetch('/api/notification/notifications/stream', {
          headers: { Authorization: `Bearer ${tokens.get()?.access_token}`, Accept: 'text/event-stream' },
          signal: ctrl.signal,
        })
        if (res.status === 401) {
          if (retried401 || !(await refreshAccessToken())) return // hết phiên: request thường kế tiếp sẽ đưa về đăng nhập
          retried401 = true
          continue
        }
        if (!res.ok || !res.body) throw new Error('stream')
        retried401 = false
        delay = 1000
        await readSse(res.body, onEvent)
      } catch {
        if (ctrl.signal.aborted) return
      }
      await sleep(delay)
      delay = Math.min(delay * 2, 30000)
    }
  })()
  return () => ctrl.abort()
}
