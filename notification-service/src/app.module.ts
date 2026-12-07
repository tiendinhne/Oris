import { Module } from '@nestjs/common'
import { EventConsumer } from './consumer'
import { TypeOrmModule } from '@nestjs/typeorm'
import { dataSourceOptions } from './data-source'
import { EventsController } from './events.controller'
import { Notification, NotificationActor, NotificationSetting } from './notification.entity'
import { NotificationsController } from './notifications.controller'
import { StreamHub } from './stream.hub'

@Module({
  imports: [
    // Khởi động là tự chạy các migration chưa áp dụng (giống `alembic upgrade head` bên Python)
    TypeOrmModule.forRoot({ ...dataSourceOptions, migrationsRun: true }),
    TypeOrmModule.forFeature([Notification, NotificationActor, NotificationSetting]),
  ],
  providers: [EventConsumer, EventsController, StreamHub], // controller cũng khai báo ở đây để consumer gọi được hàm xử lý,
  controllers: [NotificationsController, EventsController],
})
export class AppModule {}
