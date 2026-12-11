import { connect } from 'amqplib'

/**
 * Thu hồi ngay access token của người bị khóa hoặc tự vô hiệu hóa tài khoản (bản TypeScript của app/revocation.py).
 *
 * JWT tự kiểm được nên token đã phát vẫn dùng được tới khi hết hạn (15 phút). Auth phát `SessionsRevoked {user_id, at}`;
 * mỗi bản chạy nghe qua một queue tạm của riêng nó (exclusive, tự xóa) nên chạy nhiều bản thì bản nào cũng nhận,
 * rồi nhớ trong RAM: token có `iat` không sau `at` bị từ chối. Đăng nhập lại có `iat` mới nên dùng bình thường.
 * Giới hạn: service khởi động lại trong 15 phút sau khi khóa thì quên, token cũ dùng được tới khi hết hạn.
 */
const EVENT = 'SessionsRevoked'
const KEEP_SECONDS = 2 * 60 * 60 // dài hơn thời gian sống của access token
const revoked = new Map<string, number>() // user_id -> thời điểm thu hồi (epoch giây)
const listeners: ((userId: string) => void)[] = []

export function revoke(userId: string, at: number) {
  const now = Date.now() / 1000
  for (const [u, t] of revoked) if (t < now - KEEP_SECONDS) revoked.delete(u)
  revoked.set(userId, Math.max(at, revoked.get(userId) ?? 0))
  for (const fn of listeners) fn(userId)
}

export function isRevoked(userId: string, issuedAt: number) {
  const at = revoked.get(userId)
  return at !== undefined && issuedAt <= at
}

/** Gọi `fn` mỗi khi một người bị thu hồi phiên (Notification dùng để cắt luồng SSE đang mở). */
export function onRevoked(fn: (userId: string) => void) {
  listeners.push(fn)
}

export async function listenRevocations() {
  for (;;) {
    try {
      const conn = await connect(process.env.RABBITMQ_URL ?? 'amqp://guest:guest@rabbitmq:5672/')
      conn.on('error', () => undefined) // 'close' bên dưới lo việc nối lại
      const ch = await conn.createChannel()
      await ch.assertExchange('oris.events', 'topic', { durable: true })
      const { queue } = await ch.assertQueue('', { exclusive: true, autoDelete: true }) // tên ngẫu nhiên, riêng bản này
      await ch.bindQueue(queue, 'oris.events', EVENT)
      await ch.consume(queue, (m) => {
        if (!m) return
        try {
          const body = JSON.parse(m.content.toString())
          revoke(String(body.user_id), Number(body.at))
        } catch (e) {
          console.error(`[${EVENT}] sự kiện hỏng:`, e)
        }
      }, { noAck: true })
      await new Promise<void>((resolve) => conn.on('close', () => resolve()))
      console.warn(`[${EVENT}] mất kết nối RabbitMQ`)
    } catch (e) {
      console.error(`[${EVENT}] chưa nối được RabbitMQ:`, (e as Error).message)
    }
    await new Promise((r) => setTimeout(r, 5000))
  }
}
