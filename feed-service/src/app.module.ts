import { Module } from '@nestjs/common'
import { EventConsumer } from './consumer'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ENTITIES } from './entities'
import { FeedController } from './feed.controller'

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      entities: ENTITIES,
      // Giống Notification: tự tạo bảng khi khởi động; chuyển sang migration TypeORM khi cần lịch sử thay đổi
      synchronize: true,
    }),
  ],
  providers: [EventConsumer, FeedController], // controller cũng khai báo ở đây để consumer gọi được hàm xử lý,
  controllers: [FeedController],
})
export class AppModule {}
