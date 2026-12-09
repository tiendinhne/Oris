import { Body, Controller, Get, Param, Put, Post, HttpCode, Req, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger'
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm'
import { DataSource, IsNull, Repository } from 'typeorm'
import { CurrentUser, InternalGuard, JwtGuard } from './auth.guard'
import { EventDto, UpdateSettingDto } from './dto'
import { apiError } from './errors'
import { Notification, NotificationActor, NotificationSetting } from './notification.entity'
import { StreamHub } from './stream.hub'

const CONFIGURABLE = ['LIKE', 'REPLY', 'REPOST', 'FOLLOW', 'MENTION'] as const
const GROUPED = ['LIKE', 'REPOST', 'FOLLOW']  // BR-NO1-02: gộp "A và N người khác"
const ACTION: Record<string, string> = {
  LIKE: 'đã thích bài viết của bạn', REPOST: 'đã đăng lại bài viết của bạn', FOLLOW: 'đã bắt đầu theo dõi bạn',
  REPLY: 'đã trả lời bài viết của bạn', MENTION: 'đã nhắc đến bạn trong một bài viết',
}

/** Hỏi Auth: `follower` có đang theo dõi `following` không. Auth không trả lời thì coi như có (thà dư một thông báo còn hơn mất). */
async function followsViaAuth(follower: string, following: string): Promise<boolean> {
  try {
    const res = await fetch(`${process.env.AUTH_URL ?? 'http://auth-service:8000'}/internal/follows/check?follower_id=${follower}&following_id=${following}`, {
      headers: { 'x-internal-key': process.env.INTERNAL_API_KEY ?? '' },
      // UPSTREAM_TIMEOUT (giây): bản deploy free đặt 60 vì Auth có thể đang ngủ
      signal: AbortSignal.timeout(Number(process.env.UPSTREAM_TIMEOUT ?? 3) * 1000),
    })
    if (!res.ok) throw new Error(`Auth trả ${res.status}`)
    return Boolean(((await res.json()) as { follows: boolean }).follows)
  } catch (err) {
    console.warn('[notification-service] không hỏi được Auth về phạm vi thông báo:', (err as Error).message)
    return true
  }
}

const text = (type: string, name: string | null, n: number) =>
  name === null ? `${n} người ${ACTION[type]}` : n <= 1 ? `${name} ${ACTION[type]}` : `${name} và ${n - 1} người khác ${ACTION[type]}`

@Controller()
export class EventsController {
  constructor(
    @InjectDataSource() private db: DataSource,
    @InjectRepository(NotificationSetting) private settings: Repository<NotificationSetting>,
    private hub: StreamHub,
  ) {}

  /** Auth / Post báo có người thích, trả lời, theo dõi... `remove: true` khi họ hoàn tác (BR-NO1-05). */
  @Post('internal/events')
  @HttpCode(200)
  @UseGuards(InternalGuard)
  @ApiTags('internal') @ApiSecurity('internal') @ApiOperation({ summary: '[Nội bộ] Nhận sự kiện tương tác để tạo / gộp thông báo' })
  async event(@Body() e: EventDto) {
    if (e.recipient_id === e.actor_id) return { status: 'ignored' }
    // Phạm vi "chỉ từ người tôi theo dõi": hỏi Auth trước khi mở transaction (không giữ giao dịch DB trong lúc chờ HTTP)
    let filtered = false
    if (!e.remove && (CONFIGURABLE as readonly string[]).includes(e.type)) {
      const s = await this.settings.findOneBy({ userId: e.recipient_id, type: e.type })
      if (s && s.enabled && s.scope === 'FOLLOWING') filtered = !(await followsViaAuth(e.recipient_id, e.actor_id))
    }
    // Idempotent consumer: event_id ghi cùng transaction với thông báo; RabbitMQ giao lại thì bỏ qua, không tạo trùng
    const result = await this.db.transaction(async (m) => {
      if (e.event_id) {
        const fresh = await m.query(
          'INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id', [e.event_id])
        if (fresh.length === 0) return { status: 'duplicate' }
      }
      if (filtered) return { status: 'filtered' }
      return this.apply(e, m.getRepository(Notification), m.getRepository(NotificationActor),
        m.getRepository(NotificationSetting))
    })
    await this.pushLive(e, result)
    return result
  }

  /**
   * Sự kiện `SystemNotice` (Auth / Post phát khi admin xóa bài, xử lý báo cáo, khóa tài khoản): tạo thông báo SYSTEM.
   * SYSTEM luôn bật và không gộp. Idempotent theo event_id giống `event()`.
   */
  async system(e: { user_id?: string; message?: string; event_id?: string }) {
    if (!e.user_id || !e.message) throw new Error('SystemNotice thiếu user_id hoặc message')  // vào dead-letters
    const message = e.message.slice(0, 1000)
    const status = await this.db.transaction(async (m) => {
      if (e.event_id) {
        const fresh = await m.query(
          'INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id', [e.event_id])
        if (fresh.length === 0) return 'duplicate'
      }
      const notifs = m.getRepository(Notification)
      await notifs.save(notifs.create({ userId: e.user_id, kind: 'SYSTEM', message }))
      return 'created'
    })
    await this.pushLive({ recipient_id: e.user_id, type: 'SYSTEM' } as EventDto, { status, message })
    return { status }
  }

  /** Thông báo mới hoặc vừa được gộp thêm người: đẩy xuống trình duyệt đang mở (SSE), sau khi đã commit. */
  private async pushLive(e: EventDto, r: { status: string; message?: string }) {
    if (!r.message || (r.status !== 'created' && r.status !== 'grouped')) return
    const unread = await this.db.getRepository(Notification).count({ where: { userId: e.recipient_id, readAt: IsNull() } })
    this.hub.push(e.recipient_id, 'notification', { kind: e.type, message: r.message, post_id: e.post_id ?? null, unread })
  }

  private async apply(e: EventDto, notifs: Repository<Notification>, actors: Repository<NotificationActor>,
    settings: Repository<NotificationSetting>) {
    const setting = await settings.findOneBy({ userId: e.recipient_id, type: e.type })
    if (setting && !setting.enabled) return { status: 'disabled' }

    if (!GROUPED.includes(e.type)) {
      if (e.remove) return { status: 'ignored' }
      await notifs.save(notifs.create({
        userId: e.recipient_id, kind: e.type, postId: e.post_id ?? null, message: text(e.type, e.actor_name, 1), actorCount: 1,
      }))
      return { status: 'created', message: text(e.type, e.actor_name, 1) }
    }

    const groupKey = `${e.type}:${e.post_id ?? 'profile'}:${new Date().toISOString().slice(0, 10)}`
    let n = await notifs.findOneBy({ userId: e.recipient_id, groupKey })
    if (e.remove) {
      if (!n) return { status: 'ignored' }
      await actors.delete({ notificationId: n.id, actorId: e.actor_id })
      const count = await actors.countBy({ notificationId: n.id })
      if (count === 0) await notifs.delete(n.id)
      else await notifs.update(n.id, { actorCount: count, message: text(e.type, count === 1 ? e.actor_name : null, count) })
      return { status: 'removed' }
    }
    n ??= await notifs.save(notifs.create({
      userId: e.recipient_id, kind: e.type, postId: e.post_id ?? null, groupKey, message: '',
    }))
    await actors.createQueryBuilder().insert().values({ notificationId: n.id, actorId: e.actor_id })
      .orIgnore().execute()
    const count = await actors.countBy({ notificationId: n.id })
    await notifs.update(n.id, {
      actorCount: count, message: text(e.type, e.actor_name, count), readAt: null, lastActivityAt: new Date(),
    })
    return { status: 'grouped', count, message: text(e.type, e.actor_name, count) }
  }

  /** Cài đặt từng loại; loại chưa có dòng nghĩa là bật cho mọi người. */
  @Get('notifications/settings')
  @UseGuards(JwtGuard)
  @ApiTags('notifications') @ApiBearerAuth() @ApiOperation({ summary: 'Xem cài đặt nhận thông báo' })
  async getSettings(@Req() req: { user: CurrentUser }) {
    const rows = await this.settings.findBy({ userId: req.user.id })
    return CONFIGURABLE.map(type => {
      const r = rows.find(x => x.type === type)
      return { type, enabled: r?.enabled ?? true, scope: r?.scope ?? 'EVERYONE' }
    })
  }

  @Put('notifications/settings/:type')
  @UseGuards(JwtGuard)
  @ApiTags('notifications') @ApiBearerAuth() @ApiOperation({ summary: 'Bật / tắt một loại thông báo' })
  @ApiParam({ name: 'type', enum: [...CONFIGURABLE] })
  async putSetting(@Req() req: { user: CurrentUser }, @Param('type') type: string, @Body() dto: UpdateSettingDto) {
    if (!(CONFIGURABLE as readonly string[]).includes(type)) {
      throw apiError(404, 'UNKNOWN_NOTIFICATION_TYPE', 'Loại thông báo không hợp lệ')  // SYSTEM luôn bật
    }
    const cur = await this.settings.findOneBy({ userId: req.user.id, type })
    const next = { userId: req.user.id, type, enabled: dto.enabled ?? cur?.enabled ?? true, scope: dto.scope ?? cur?.scope ?? 'EVERYONE' }
    await this.settings.save(next)
    return { type, enabled: next.enabled, scope: next.scope }
  }
}
