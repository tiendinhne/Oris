import { Injectable } from '@nestjs/common'

type Sink = { write(chunk: string): unknown; end(): unknown }

/** Giữ các kết nối SSE đang mở theo người dùng để đẩy thông báo xuống ngay (trong bộ nhớ một tiến trình). */
// ponytail: chỉ chạy đúng khi có một bản notification-service; nhiều bản thì cần Redis pub/sub để chuyển sự kiện giữa các bản
@Injectable()
export class StreamHub {
  private clients = new Map<string, Set<Sink>>()

  /** Đăng ký một kết nối; trả về hàm gỡ khi kết nối đóng. */
  add(userId: string, res: Sink) {
    const set = this.clients.get(userId) ?? new Set<Sink>()
    set.add(res)
    this.clients.set(userId, set)
    return () => {
      set.delete(res)
      if (set.size === 0 && this.clients.get(userId) === set) this.clients.delete(userId) // có thể đã bị close() thay bằng tập mới
    }
  }

  push(userId: string, event: string, data: unknown) {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    for (const res of this.clients.get(userId) ?? []) {
      try { res.write(frame) } catch { /* kết nối đã đóng: sự kiện close sẽ gỡ nó */ }
    }
  }

  /** Gửi sự kiện cuối rồi đóng mọi kết nối của người này (khi phiên bị thu hồi). */
  close(userId: string, event: string, data: unknown) {
    this.push(userId, event, data)
    for (const res of this.clients.get(userId) ?? []) {
      try { res.end() } catch { /* đã đóng */ }
    }
    this.clients.delete(userId)
  }

  get connections() {
    let n = 0
    for (const s of this.clients.values()) n += s.size
    return n
  }
}
