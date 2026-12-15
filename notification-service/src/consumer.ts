import { Injectable, OnModuleInit } from '@nestjs/common'
import { consume } from './bus'
import { EventsController } from './events.controller'
import { listenRevocations, onRevoked } from './revocation'
import { StreamHub } from './stream.hub'

// tên sự kiện -> [loại thông báo, có phải hoàn tác không]
const TYPES: Record<string, [string, boolean]> = {
  PostLiked: ['LIKE', false], PostUnliked: ['LIKE', true], PostReposted: ['REPOST', false],
  PostUnreposted: ['REPOST', true], PostReplied: ['REPLY', false], UserMentioned: ['MENTION', false], PostQuoted: ['REPOST', false],
  UserFollowed: ['FOLLOW', false], UserUnfollowed: ['FOLLOW', true],
}

@Injectable()
export class EventConsumer implements OnModuleInit {
  constructor(private readonly events: EventsController, private readonly hub: StreamHub) {}
  onModuleInit() {
    // bị khóa / vô hiệu hóa: báo trình duyệt đăng xuất ngay rồi đóng luồng SSE đang mở
    onRevoked((userId) => this.hub.close(userId, 'session_revoked', { message: 'Phiên đăng nhập đã bị thu hồi' }))
    void listenRevocations()
    void consume('notification.events', [...Object.keys(TYPES), 'SystemNotice'], (m) => {
      if (m.name === 'SystemNotice') return this.events.system(m)  // thông báo hệ thống: xóa bài, xử lý báo cáo, khóa
      const [type, remove] = TYPES[m.name]
      return this.events.event({ ...m, type, remove })
    })
  }
}
