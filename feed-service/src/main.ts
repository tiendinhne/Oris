import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { AppModule } from './app.module'
import { ErrorFilter } from './errors'

async function bootstrap() {
  for (const k of ['DATABASE_URL', 'JWT_SECRET']) if (!process.env[k]) throw new Error(`Thiếu biến môi trường ${k}`)
  const app = await NestFactory.create(AppModule)
  app.useGlobalFilters(new ErrorFilter())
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
  await app.listen(3000, '0.0.0.0')
}
bootstrap()
