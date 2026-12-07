import { connect } from 'amqplib'

/**
 * Nhận sự kiện từ RabbitMQ: exchange `oris.events` (topic), mỗi service một queue riêng, bind theo tên sự kiện.
 * Xử lý lỗi thì sự kiện vào `dead-letters` (không chặn các sự kiện sau); mất kết nối thì tự nối lại sau 5 giây.
 * Giao hàng "ít nhất một lần": handler bỏ qua sự kiện có event_id đã xử lý (bảng processed_events).
 */
export async function consume(queue: string, keys: string[], handle: (msg: any) => Promise<unknown>) {
  for (;;) {
    try {
      const conn = await connect(process.env.RABBITMQ_URL ?? 'amqp://guest:guest@rabbitmq:5672/')
      conn.on('error', () => undefined) // 'close' bên dưới lo việc nối lại
      const ch = await conn.createChannel()
      await ch.assertExchange('oris.events', 'topic', { durable: true })
      await ch.assertExchange('oris.events.dlx', 'fanout', { durable: true })
      await ch.assertQueue('dead-letters', { durable: true })
      await ch.bindQueue('dead-letters', 'oris.events.dlx', '')
      await ch.assertQueue(queue, { durable: true, arguments: { 'x-dead-letter-exchange': 'oris.events.dlx' } })
      for (const k of keys) await ch.bindQueue(queue, 'oris.events', k)
      // Mỗi lần một sự kiện: callback async với prefetch > 1 chạy song song, sự kiện đến sau (PostLiked)
      // có thể xử lý trước sự kiện đến trước (PostCreated), và hai lượt thích cùng lúc tạo hai thông báo thay vì gộp
      await ch.prefetch(1)
      await ch.consume(queue, async (m) => {
        if (!m) return
        try {
          await handle(JSON.parse(m.content.toString()))
          ch.ack(m)
        } catch (e) {
          console.error(`[${queue}] xử lý sự kiện lỗi, chuyển vào dead-letters:`, e)
          ch.nack(m, false, false)
        }
      })
      await new Promise<void>((resolve) => conn.on('close', () => resolve()))
      console.warn(`[${queue}] mất kết nối RabbitMQ`)
    } catch (e) {
      console.error(`[${queue}] chưa nối được RabbitMQ:`, (e as Error).message)
    }
    await new Promise((r) => setTimeout(r, 5000))
  }
}
