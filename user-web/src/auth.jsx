import { createContext, useContext, useEffect, useState } from 'react'
import { authApi, miscApi, sessionNotice, setSessionEndHandler, streamNotifications, tokens } from './api'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

// me = null: chưa đăng nhập; undefined: đang kiểm tra phiên
export function AuthProvider({ children }) {
  const [me, setMe] = useState(tokens.get() ? undefined : null)
  const [unread, setUnread] = useState(0)
  const [live, setLive] = useState(null) // thông báo mới nhất vừa đẩy tới qua SSE

  useEffect(() => {
    setSessionEndHandler(() => setMe(null))
    if (tokens.get()) authApi.me().then(setMe).catch(() => setMe(null))
  }, [])

  const refreshUnread = () => miscApi.unread().then((r) => setUnread(r.count)).catch(() => {})

  // Số thông báo chưa đọc, làm mới mỗi 30 giây
  useEffect(() => {
    if (!me) return
    refreshUnread()
    const t = setInterval(refreshUnread, 30000)
    return () => clearInterval(t)
  }, [me])

  // Thông báo thời gian thực: server đẩy xuống là cập nhật số chưa đọc và hiện toast ngay (polling 30 giây ở trên chỉ còn để đồng bộ lại)
  useEffect(() => {
    if (!me) return undefined
    return streamNotifications((event, data) => {
      if (event === 'session_revoked') { // admin vừa khóa tài khoản: đăng xuất ngay, không chờ request kế tiếp
        sessionNotice.set(`${data.message}. Tài khoản của bạn đã bị khóa hoặc đã tắt.`)
        tokens.clear()
        setMe(null)
        return
      }
      if (event !== 'notification') return
      setUnread(data.unread)
      setLive({ ...data, at: Date.now() })
    })
  }, [me])

  /** Lưu token rồi lấy hồ sơ; dùng sau đăng nhập và sau xác minh email. */
  async function signIn(data, remember = true) {
    tokens.set(data, remember)
    setMe(await authApi.me())
  }

  // Làm mới thông tin tài khoản sau khi sửa hồ sơ (tên, avatar trên thanh điều hướng)
  async function reloadMe() {
    setMe(await authApi.me())
  }

  async function signOut() {
    const t = tokens.get()
    tokens.clear()
    setMe(null)
    if (t?.refresh_token) authApi.logout(t.refresh_token).catch(() => {})
  }

  // setUnread: trang Thông báo trừ số ngay khi đánh dấu đã đọc, không chờ lượt làm mới 30 giây
  return <Ctx.Provider value={{ me, unread, live, setUnread, refreshUnread, signIn, signOut, reloadMe }}>{children}</Ctx.Provider>
}
