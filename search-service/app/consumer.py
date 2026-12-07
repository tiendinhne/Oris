"""Nhận sự kiện từ RabbitMQ (queue `search.events`) và cập nhật chỉ mục bằng đúng logic đã có trong routers/events.py.

Xử lý lỗi thì sự kiện vào hàng đợi `dead-letters` để xem lại, không chặn các sự kiện sau.
Giao hàng "ít nhất một lần": sự kiện gửi lại bị bỏ qua nhờ bảng processed_events (xem routers/events.py).
"""
import asyncio
import json
import logging

import aio_pika

from app.config import settings
from app.database import SessionLocal
from app.routers.events import Event, handle

log = logging.getLogger("uvicorn.error")
QUEUE = "search.events"
KEYS = ["UserIndexed", "UserBanned", "UserUnbanned", "UserDeactivated", "UserFollowed", "UserUnfollowed",
        "UserBlocked", "UserUnblocked", "PostCreated", "PostEdited", "PostDeleted", "PostLiked", "PostUnliked",
        "PostReposted", "PostUnreposted", "PostReplied"]


async def _consume() -> None:
    conn = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with conn:
        channel = await conn.channel()
        await channel.set_qos(prefetch_count=20)
        exchange = await channel.declare_exchange("oris.events", aio_pika.ExchangeType.TOPIC, durable=True)
        dlx = await channel.declare_exchange("oris.events.dlx", aio_pika.ExchangeType.FANOUT, durable=True)
        await (await channel.declare_queue("dead-letters", durable=True)).bind(dlx)
        queue = await channel.declare_queue(QUEUE, durable=True, arguments={"x-dead-letter-exchange": "oris.events.dlx"})
        for key in KEYS:
            await queue.bind(exchange, key)
        async with queue.iterator() as messages:
            async for message in messages:
                try:
                    async with message.process(requeue=False):  # lỗi -> từ chối, sang dead-letters
                        async with SessionLocal() as db:
                            await handle(Event(**json.loads(message.body)), db)
                except Exception:  # noqa: BLE001
                    log.exception("Xử lý sự kiện lỗi, chuyển vào dead-letters")


async def run_forever() -> None:
    while True:  # RabbitMQ chưa lên hoặc mất kết nối thì thử lại
        try:
            await _consume()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            log.exception("Mất kết nối RabbitMQ, thử lại sau 5 giây")
        await asyncio.sleep(5)
