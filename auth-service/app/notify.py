"""Email (SMTP hoặc log), thông báo hệ thống và sự kiện nghiệp vụ phát lên RabbitMQ (xem event_bus.py)."""
import asyncio
import logging
import smtplib
import uuid
from email.message import EmailMessage

from app import event_bus
from app.config import settings

log = logging.getLogger("uvicorn.error")


def system_notification(user_id: uuid.UUID, message: str) -> None:
    """Thông báo SYSTEM cho một người: Notification Service nhận `SystemNotice`, lưu lại và đẩy qua SSE."""
    publish_event("SystemNotice", user_id=str(user_id), message=message)


def _smtp_send(to: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.smtp_from or settings.smtp_user, to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as s:
            s.starttls()
            s.login(settings.smtp_user, settings.smtp_password.replace(" ", ""))  # Google hiện mật khẩu ứng dụng kèm dấu cách
            s.send_message(msg)
    except (OSError, smtplib.SMTPException):
        log.exception("Không gửi được email tới %s", to)  # mail hỏng không làm hỏng đăng ký / đặt lại mật khẩu


def send_email(to: str, subject: str, body: str) -> None:
    """Có cấu hình SMTP thì gửi thật (chạy nền, không chặn request); không thì chỉ ghi log để lấy mã khi phát triển."""
    # example.com/.org/.net là tên miền dành riêng (RFC 2606), dùng cho test và dữ liệu mẫu: gửi thật chỉ tạo thư bị trả về
    if not settings.smtp_host or to.rsplit("@", 1)[-1].lower() in ("example.com", "example.org", "example.net"):
        log.info("[EMAIL -> %s] %s | %s", to, subject, body)
        return
    log.info("[EMAIL -> %s] %s (đã gửi qua SMTP)", to, subject)
    asyncio.get_running_loop().run_in_executor(None, _smtp_send, to, subject, body)


_tasks: set = set()  # giữ tham chiếu để tác vụ nền không bị thu hồi giữa chừng


def publish_event(name: str, **payload) -> None:
    """Phát sự kiện lên RabbitMQ (không chờ kết quả). Notification, Feed, Search tự nhận qua queue của mình."""
    log.info("[EVENT %s] %s", name, payload)
    # event_id: consumer ghi lại id đã xử lý, RabbitMQ giao lại cùng sự kiện thì bỏ qua (idempotent consumer)
    body = {"name": name, "event_id": str(uuid.uuid4()), **{k: v for k, v in payload.items() if v is not None}}
    task = asyncio.create_task(event_bus.publish(name, body))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
