"""Email (SMTP hoặc log), thông báo hệ thống và sự kiện nghiệp vụ phát lên RabbitMQ (xem event_bus.py)."""
import asyncio
import logging
import smtplib
import uuid
from datetime import datetime
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid, parseaddr

import httpx

from app import event_bus, revocation
from app.config import settings
from app.email_templates import Email

log = logging.getLogger("uvicorn.error")
BREVO_URL = "https://api.brevo.com/v3/smtp/email"
_tasks: set = set()  # giữ tham chiếu để tác vụ nền không bị thu hồi giữa chừng


def system_notification(user_id: uuid.UUID, message: str) -> None:
    """Thông báo SYSTEM cho một người: Notification Service nhận `SystemNotice`, lưu lại và đẩy qua SSE."""
    publish_event("SystemNotice", user_id=str(user_id), message=message)


def _smtp_send(to: str, to_name: str | None, mail: Email) -> None:
    sender = settings.smtp_from or settings.smtp_user
    msg = EmailMessage()
    msg["From"], msg["Subject"] = sender, mail.subject
    msg["To"] = formataddr((to_name, to)) if to_name else to
    # Header thư giao dịch chuẩn: thiếu Date / Message-ID dễ bị chấm điểm spam cao hơn
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain=parseaddr(sender)[1].rsplit("@", 1)[-1] or None)
    msg["Auto-Submitted"] = "auto-generated"  # RFC 3834: thư tự động, máy chủ không gửi trả lời tự động
    msg["X-Auto-Response-Suppress"] = "All"  # tương tự cho Outlook / Exchange
    msg.set_content(mail.text)  # phần chữ trơn + phần HTML cùng nội dung (multipart/alternative)
    msg.add_alternative(mail.html, subtype="html")
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as s:
            s.starttls()
            s.login(settings.smtp_user, settings.smtp_password.replace(" ", ""))  # Google hiện mật khẩu ứng dụng kèm dấu cách
            s.send_message(msg)
    except (OSError, smtplib.SMTPException):
        log.exception("Không gửi được email tới %s", to)  # mail hỏng không làm hỏng đăng ký / đặt lại mật khẩu


async def _brevo_send(to: str, to_name: str | None, mail: Email) -> None:
    name, email = parseaddr(settings.smtp_from)
    sender = {"email": email, **({"name": name} if name else {})}
    recipient = {"email": to, **({"name": to_name} if to_name else {})}
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            # Brevo: mỗi request chọn một loại nội dung; gửi HTML, Brevo tự kèm bản chữ trơn và header chuẩn
            r = await c.post(BREVO_URL, headers={"api-key": settings.brevo_api_key},
                             json={"sender": sender, "to": [recipient], "subject": mail.subject,
                                   "htmlContent": mail.html})
        r.raise_for_status()
    except httpx.HTTPError as e:
        detail = e.response.text if isinstance(e, httpx.HTTPStatusError) else repr(e)
        log.error("Không gửi được email tới %s qua Brevo: %s", to, detail)  # mail hỏng không làm hỏng đăng ký


async def _webhook_send(to: str, to_name: str | None, mail: Email) -> None:
    """Gửi qua Web App Google Apps Script (deploy/apps-script/Code.gs): script dùng Gmail của chủ tài khoản để gửi.

    Script cũ (chưa triển khai lại) bỏ qua trường `html` và gửi bản chữ trơn `body`, nên vẫn chạy được.
    """
    payload = {"secret": settings.email_webhook_secret, "to": to, "subject": mail.subject, "body": mail.text,
               "html": mail.html, "name": parseaddr(settings.smtp_from)[0] or "Oris"}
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


def send_email(to: str, mail: Email, to_name: str | None = None) -> None:
    """Có cấu hình gửi mail thì gửi thật (chạy nền, không chặn request); không thì chỉ ghi log để lấy mã khi phát triển.

    Nội dung thư lấy từ app/email_templates.py. Thứ tự ưu tiên: EMAIL_WEBHOOK_URL (Apps Script), BREVO_API_KEY, rồi SMTP_HOST.
    """
    # example.com/.org/.net là tên miền dành riêng (RFC 2606), dùng cho test và dữ liệu mẫu: gửi thật chỉ tạo thư bị trả về
    reserved = to.rsplit("@", 1)[-1].lower() in ("example.com", "example.org", "example.net")
    if reserved or not (settings.email_webhook_url or settings.brevo_api_key or settings.smtp_host):
        log.info("[EMAIL -> %s] %s | %s", to, mail.subject, mail.summary)
        return
    if settings.email_webhook_url or settings.brevo_api_key:
        via, send = ("Apps Script", _webhook_send) if settings.email_webhook_url else ("Brevo", _brevo_send)
        log.info("[EMAIL -> %s] %s (đã gửi qua %s)", to, mail.subject, via)
        task = asyncio.create_task(send(to, to_name, mail))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)
        return
    log.info("[EMAIL -> %s] %s (đã gửi qua SMTP)", to, mail.subject)
    asyncio.get_running_loop().run_in_executor(None, _smtp_send, to, to_name, mail)


def revoke_sessions(user_id, at: datetime) -> None:
    """Chặn ngay mọi access token đã phát cho người này (khóa, vô hiệu hóa tài khoản), xem app/revocation.py.
    Refresh token thu hồi trong DB riêng; sự kiện này lo phần access token ở cả 5 service."""
    revocation.revoke(str(user_id), at.timestamp())  # bản Auth này chặn luôn, không chờ sự kiện quay về
    publish_event("SessionsRevoked", user_id=str(user_id), at=at.timestamp())


def publish_event(name: str, **payload) -> None:
    """Phát sự kiện lên RabbitMQ (không chờ kết quả). Notification, Feed, Search tự nhận qua queue của mình."""
    log.info("[EVENT %s] %s", name, payload)
    # event_id: consumer ghi lại id đã xử lý, RabbitMQ giao lại cùng sự kiện thì bỏ qua (idempotent consumer)
    body = {"name": name, "event_id": str(uuid.uuid4()), **{k: v for k, v in payload.items() if v is not None}}
    task = asyncio.create_task(event_bus.publish(name, body))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
