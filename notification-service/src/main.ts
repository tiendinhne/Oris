import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { ValidationPipe } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { AppModule } from './app.module'
import { ErrorFilter, validationError } from './errors'

async function bootstrap() {
  for (const k of ['DATABASE_URL', 'JWT_SECRET']) if (!process.env[k]) throw new Error(`Thiếu biến môi trường ${k}`)
  const app = await NestFactory.create(AppModule)
  app.useGlobalFilters(new ErrorFilter())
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
  await app.listen(3000, '0.0.0.0')
}
bootstrap()
