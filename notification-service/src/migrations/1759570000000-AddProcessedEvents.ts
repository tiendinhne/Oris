import { MigrationInterface, QueryRunner } from 'typeorm'

/** Idempotent consumer: id các sự kiện đã xử lý. RabbitMQ giao lại cùng sự kiện thì bỏ qua, không tạo thông báo trùng. */
export class AddProcessedEvents1759570000000 implements MigrationInterface {
  name = 'AddProcessedEvents1759570000000'

  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE IF NOT EXISTS processed_events (
      event_id     uuid PRIMARY KEY,
      processed_at timestamptz(3) NOT NULL DEFAULT now()
    )`)
  }

  async down(q: QueryRunner) {
    await q.query('DROP TABLE IF EXISTS processed_events')
  }
}
