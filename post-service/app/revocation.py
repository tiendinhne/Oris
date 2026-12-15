"""Thu hồi ngay access token của người bị khóa hoặc tự vô hiệu hóa tài khoản.

Access token là JWT tự kiểm được: service chỉ xem chữ ký, không hỏi Auth mỗi request. Nhờ vậy nhanh,
nhưng token đã phát vẫn dùng được tới khi hết hạn (15 phút) dù refresh token đã bị thu hồi.
Để chặn ngay, Auth phát sự kiện `SessionsRevoked {user_id, at}`. Mỗi bản chạy của service nghe qua một queue
tạm của riêng nó (exclusive, tự xóa khi ngắt) nên chạy nhiều bản thì bản nào cũng nhận được, rồi nhớ trong RAM:
token của người đó có `iat` không sau `at` bị từ chối. Đăng nhập lại (sau khi mở khóa) có `iat` mới nên dùng bình thường.
Mục nhớ tự bỏ sau thời gian sống tối đa của access token.
Giới hạn: service khởi động lại trong 15 phút sau khi khóa thì quên mục nhớ, token cũ dùng được tới khi hết hạn.
"""
import asyncio
import json
import logging
import time

import aio_pika

from app.config import settings

log = logging.getLogger("uvicorn.error")
EVENT = "SessionsRevoked"
KEEP_SECONDS = 2 * 60 * 60  # dài hơn thời gian sống của access token
_revoked: dict[str, float] = {}  # user_id -> thời điểm thu hồi (epoch giây)


def revoke(user_id: str, at: float) -> None:
    now = time.time()
    for uid in [u for u, t in _revoked.items() if t < now - KEEP_SECONDS]:
        del _revoked[uid]
    _revoked[str(user_id)] = max(at, _revoked.get(str(user_id), 0))


def is_revoked(user_id: str, issued_at: float) -> bool:
    at = _revoked.get(str(user_id))
    return at is not None and issued_at <= at


async def _listen() -> None:
    conn = await aio_pika.connect_robust(settings.rabbitmq_url)
    async with conn:
        channel = await conn.channel()
        exchange = await channel.declare_exchange("oris.events", aio_pika.ExchangeType.TOPIC, durable=True)
        queue = await channel.declare_queue(exclusive=True, auto_delete=True)  # tên ngẫu nhiên, riêng bản này
        await queue.bind(exchange, EVENT)
        async with queue.iterator() as messages:
            async for message in messages:
                async with message.process():
                    body = json.loads(message.body)
                    revoke(body["user_id"], float(body["at"]))


async def run_forever() -> None:
    while True:  # RabbitMQ chưa lên hoặc mất kết nối thì thử lại
        try:
            await _listen()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            log.exception("Không nghe được %s từ RabbitMQ, thử lại sau 5 giây", EVENT)
        await asyncio.sleep(5)
