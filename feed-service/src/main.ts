import 'reflect-metadata'
import { randomUUID } from 'crypto'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { DataSource } from 'typeorm'
import { AppModule } from './app.module'
import { ErrorFilter } from './errors'

/**
 * Bù bảng tin cho các lượt theo dõi có từ trước bản sửa "theo dõi thì thấy cả bài cũ": chép mọi bài công khai
 * của người được theo dõi vào bảng tin người theo dõi. Bài đã có thì bỏ qua (unique owner + post), nên chạy lại
 * mỗi lần khởi động cũng không tạo trùng; bài bị ẩn vẫn bị lọc khi đọc bảng tin.
 */
async function backfillFollows(db: DataSource) {
  try {
    const [{ n }] = await db.query(`WITH ins AS (
        INSERT INTO feed_items (id, owner_id, post_id, author_id, activity_at)
        SELECT gen_random_uuid(), f.follower_id, s.post_id, s.author_id, s.post_created_at
        FROM follow_refs f JOIN post_scores s ON s.author_id = f.following_id
        ON CONFLICT DO NOTHING RETURNING 1)
      SELECT count(*)::int AS n FROM ins`)
    if (n > 0) console.log(`[feed-service] đã bù ${n} bài cũ vào bảng tin của người theo dõi`)
  } catch (err) {
    console.warn('[feed-service] không bù được bảng tin:', (err as Error).message)  // không chặn khởi động
  }
}

async function bootstrap() {
  for (const k of ['DATABASE_URL', 'JWT_SECRET']) if (!process.env[k]) throw new Error(`Thiếu biến môi trường ${k}`)
  const app = await NestFactory.create(AppModule)
  await backfillFollows(app.get(DataSource))
  app.useGlobalFilters(new ErrorFilter())
  // Log mỗi request kèm X-Request-ID do Gateway gắn (cùng định dạng với các service Python)
  app.use((req: any, res: any, next: any) => {
    const rid = req.headers['x-request-id'] || randomUUID().replace(/-/g, '')
    const start = Date.now()
    res.setHeader('X-Request-ID', rid)
    res.on('finish', () => console.log(`[feed-service] rid=${rid} ${req.method} ${req.path} -> ${res.statusCode} ${Date.now() - start}ms`))
    next()
  })
  // Swagger tại /docs, giống các service Python; nút "Authorize" nhận access token hoặc X-Internal-Key
  const config = new DocumentBuilder()
    .setTitle('Feed Service')
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Internal-Key' }, 'internal')
    .addTag('feed', 'Bảng tin, khám phá, ẩn bài / ẩn người dùng khỏi bảng tin')
    .addTag('internal', 'Chỉ service nội bộ gọi (cần header X-Internal-Key)')
    .addTag('system', 'Kiểm tra trạng thái service')
    .build()
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config))
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0') // Render tự đặt PORT
}
bootstrap()
