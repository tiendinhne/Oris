"""Thông báo hệ thống và sự kiện nghiệp vụ đều phát lên RabbitMQ (xem event_bus.py)."""
import asyncio
import logging
import uuid

from app import event_bus
from app.config import settings

log = logging.getLogger("uvicorn.error")


def system_notification(user_id: uuid.UUID, message: str) -> None:
    """Thông báo SYSTEM cho một người: Notification Service nhận `SystemNotice`, lưu lại và đẩy qua SSE."""
    publish_event("SystemNotice", user_id=str(user_id), message=message)


_tasks: set = set()  # giữ tham chiếu để tác vụ nền không bị thu hồi giữa chừng


def publish_event(name: str, **payload) -> None:
    """Phát sự kiện lên RabbitMQ (không chờ kết quả). Notification, Feed, Search tự nhận qua queue của mình."""
    log.info("[EVENT %s] %s", name, payload)
    # event_id: consumer ghi lại id đã xử lý, RabbitMQ giao lại cùng sự kiện thì bỏ qua (idempotent consumer)
    body = {"name": name, "event_id": str(uuid.uuid4()), **{k: v for k, v in payload.items() if v is not None}}
    task = asyncio.create_task(event_bus.publish(name, body))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
