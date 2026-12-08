import 'reflect-metadata'
import { randomUUID } from 'crypto'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { AppModule } from './app.module'
import { ErrorFilter } from './errors'

async function bootstrap() {
  for (const k of ['DATABASE_URL', 'JWT_SECRET']) if (!process.env[k]) throw new Error(`Thiếu biến môi trường ${k}`)
  const app = await NestFactory.create(AppModule)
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
