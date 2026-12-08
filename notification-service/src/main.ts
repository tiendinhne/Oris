import 'reflect-metadata'
import { randomUUID } from 'crypto'
import { NestFactory } from '@nestjs/core'
import { ValidationPipe } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { AppModule } from './app.module'
import { ErrorFilter, validationError } from './errors'

async function bootstrap() {
  for (const k of ['DATABASE_URL', 'JWT_SECRET']) if (!process.env[k]) throw new Error(`Thiếu biến môi trường ${k}`)
  const app = await NestFactory.create(AppModule)
  app.useGlobalFilters(new ErrorFilter())
  // Log mỗi request kèm X-Request-ID do Gateway gắn (cùng định dạng với các service Python)
  app.use((req: any, res: any, next: any) => {
    const rid = req.headers['x-request-id'] || randomUUID().replace(/-/g, '')
    const start = Date.now()
    res.setHeader('X-Request-ID', rid)
    res.on('finish', () => console.log(`[notification-service] rid=${rid} ${req.method} ${req.path} -> ${res.statusCode} ${Date.now() - start}ms`))
    next()
  })
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    // Lỗi dữ liệu trả 422 kèm danh sách trường lỗi, giống Auth/Post
    exceptionFactory: (errors) => validationError(
      errors.map((e) => ({ field: e.property, message: Object.values(e.constraints ?? {})[0] }))),
  }))
  // Swagger tại /docs, giống các service Python; nút "Authorize" nhận access token hoặc X-Internal-Key
  const config = new DocumentBuilder()
    .setTitle('Notification Service')
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Internal-Key' }, 'internal')
    .addTag('notifications', 'Xem, đánh dấu đã đọc thông báo và cài đặt nhận thông báo')
    .addTag('internal', 'Chỉ service nội bộ gọi (cần header X-Internal-Key)')
    .addTag('system', 'Kiểm tra trạng thái service')
    .build()
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config))
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0') // Render tự đặt PORT
}
bootstrap()
