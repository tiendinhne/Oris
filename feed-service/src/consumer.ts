import { Injectable, OnModuleInit } from '@nestjs/common'
import { consume } from './bus'
import { FeedController } from './feed.controller'
import { listenRevocations } from './revocation'

const KEYS = ['PostCreated', 'PostDeleted', 'PostLiked', 'PostUnliked', 'PostReposted', 'PostUnreposted',
  'PostReplied', 'UserFollowed', 'UserUnfollowed']

@Injectable()
export class EventConsumer implements OnModuleInit {
  constructor(private readonly feed: FeedController) {}
  onModuleInit() { // chạy nền, không chặn khởi động
    void consume('feed.events', KEYS, (m) => this.feed.event(m))
    void listenRevocations()
  }
}
