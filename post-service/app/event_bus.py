"""Phát sự kiện lên RabbitMQ (exchange `oris.events`, kiểu topic, routing key = tên sự kiện).

Producer không cần biết ai nhận: Notification, Feed, Search tự khai báo queue riêng và bind theo tên sự kiện.
Broker chết thì chỉ ghi cảnh báo, thao tác chính (đăng bài, khóa tài khoản...) vẫn thành công.
"""
import asyncio
import json
import logging

import aio_pika

from app.config import settings

EXCHANGE = "oris.events"
log = logging.getLogger("uvicorn.error")
_exchange: aio_pika.abc.AbstractExchange | None = None
_lock = asyncio.Lock()


async def _get_exchange() -> aio_pika.abc.AbstractExchange:
    global _exchange
    async with _lock:
        if _exchange is None:  # connect_robust tự nối lại khi mất kết nối
            conn = await aio_pika.connect_robust(settings.rabbitmq_url, timeout=3)
            channel = await conn.channel()
            _exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
    return _exchange


async def publish(name: str, body: dict) -> None:
    try:
        exchange = await _get_exchange()
        await exchange.publish(
            aio_pika.Message(json.dumps(body, default=str).encode(), content_type="application/json",
                             message_id=body.get("event_id"),
                             delivery_mode=aio_pika.DeliveryMode.PERSISTENT),  # sống sót khi broker khởi động lại
            routing_key=name)
    except Exception:  # noqa: BLE001  sự kiện hỏng không làm hỏng thao tác chính
        log.warning("Không phát được sự kiện %s lên RabbitMQ: %s", name, body)
