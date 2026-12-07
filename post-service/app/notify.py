"""Thông báo hệ thống tạm ghi log; sự kiện nghiệp vụ phát lên RabbitMQ (xem event_bus.py)."""
import asyncio
import logging
import uuid

from app import event_bus
from app.config import settings

log = logging.getLogger("uvicorn.error")


def system_notification(user_id: uuid.UUID, message: str) -> None:
    log.info("[SYSTEM -> %s] %s", user_id, message)


_tasks: set = set()  # giữ tham chiếu để tác vụ nền không bị thu hồi giữa chừng


def publish_event(name: str, **payload) -> None:
    """Phát sự kiện lên RabbitMQ (không chờ kết quả). Notification, Feed, Search tự nhận qua queue của mình."""
    log.info("[EVENT %s] %s", name, payload)
    body = {"name": name, **{k: v for k, v in payload.items() if v is not None}}
    task = asyncio.create_task(event_bus.publish(name, body))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
