"""Email (SMTP hoặc log), thông báo hệ thống và sự kiện nghiệp vụ phát lên RabbitMQ (xem event_bus.py)."""
import asyncio
import logging
import smtplib
import uuid
from email.message import EmailMessage
from email.utils import parseaddr

import httpx

from app import event_bus
from app.config import settings

log = logging.getLogger("uvicorn.error")
BREVO_URL = "https://api.brevo.com/v3/smtp/email"
_tasks: set = set()  # giữ tham chiếu để tác vụ nền không bị thu hồi giữa chừng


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


async def _brevo_send(to: str, subject: str, body: str) -> None:
    name, email = parseaddr(settings.smtp_from)
    sender = {"email": email, **({"name": name} if name else {})}
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post(BREVO_URL, headers={"api-key": settings.brevo_api_key},
                             json={"sender": sender, "to": [{"email": to}], "subject": subject, "textContent": body})
        r.raise_for_status()
    except httpx.HTTPError as e:
        detail = e.response.text if isinstance(e, httpx.HTTPStatusError) else repr(e)
        log.error("Không gửi được email tới %s qua Brevo: %s", to, detail)  # mail hỏng không làm hỏng đăng ký


async def _webhook_send(to: str, subject: str, body: str) -> None:
    """Gửi qua Web App Google Apps Script (deploy/apps-script/Code.gs): script dùng Gmail của chủ tài khoản để gửi."""
    payload = {"secret": settings.email_webhook_secret, "to": to, "subject": subject, "body": body,
               "name": parseaddr(settings.smtp_from)[0] or "Oris"}
    try:
        # Apps Script trả 302 sang script.googleusercontent.com, nơi có kết quả: phải đi theo chuyển hướng
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as c:
            r = await c.post(settings.email_webhook_url, json=payload)
        r.raise_for_status()
        result = r.json()
    except (httpx.HTTPError, ValueError) as e:
        log.error("Không gửi được email tới %s qua Apps Script: %r", to, e)
        return
    if not result.get("ok"):  # Apps Script luôn trả 200, lỗi nằm trong trường "error"
        log.error("Không gửi được email tới %s qua Apps Script: %s", to, result.get("error"))


def send_email(to: str, subject: str, body: str) -> None:
    """Có cấu hình gửi mail thì gửi thật (chạy nền, không chặn request); không thì chỉ ghi log để lấy mã khi phát triển.

    Thứ tự ưu tiên: EMAIL_WEBHOOK_URL (Apps Script), BREVO_API_KEY, rồi SMTP_HOST.
    """
    # example.com/.org/.net là tên miền dành riêng (RFC 2606), dùng cho test và dữ liệu mẫu: gửi thật chỉ tạo thư bị trả về
    reserved = to.rsplit("@", 1)[-1].lower() in ("example.com", "example.org", "example.net")
    if reserved or not (settings.email_webhook_url or settings.brevo_api_key or settings.smtp_host):
        log.info("[EMAIL -> %s] %s | %s", to, subject, body)
        return
    if settings.email_webhook_url or settings.brevo_api_key:
        via, send = ("Apps Script", _webhook_send) if settings.email_webhook_url else ("Brevo", _brevo_send)
        log.info("[EMAIL -> %s] %s (đã gửi qua %s)", to, subject, via)
        task = asyncio.create_task(send(to, subject, body))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)
        return
    log.info("[EMAIL -> %s] %s (đã gửi qua SMTP)", to, subject)
    asyncio.get_running_loop().run_in_executor(None, _smtp_send, to, subject, body)


def publish_event(name: str, **payload) -> None:
    """Phát sự kiện lên RabbitMQ (không chờ kết quả). Notification, Feed, Search tự nhận qua queue của mình."""
    log.info("[EVENT %s] %s", name, payload)
    # event_id: consumer ghi lại id đã xử lý, RabbitMQ giao lại cùng sự kiện thì bỏ qua (idempotent consumer)
    body = {"name": name, "event_id": str(uuid.uuid4()), **{k: v for k, v in payload.items() if v is not None}}
    task = asyncio.create_task(event_bus.publish(name, body))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
