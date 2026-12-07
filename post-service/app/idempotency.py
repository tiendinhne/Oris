"""Idempotency-Key cho các API ghi (đăng bài, trả lời, báo cáo, admin xóa / duyệt).

Client tạo một key ngẫu nhiên cho mỗi thao tác và gửi lại đúng key đó khi thử lại (mất mạng, bấm hai lần, hết thời gian chờ):
- lần đầu: chạy bình thường, lưu mã trạng thái + nội dung trả về;
- gửi lại cùng key, cùng nội dung: trả lại kết quả đã lưu, kèm header `Idempotent-Replayed: true`, không tạo thêm gì;
- gửi lại khi lần đầu còn đang chạy: 409 IDEMPOTENCY_IN_PROGRESS (client đợi rồi thử lại);
- cùng key nhưng khác nội dung: 422 IDEMPOTENCY_KEY_REUSED;
- lần đầu lỗi: xóa key, client thử lại được.
Key tách riêng theo người gửi và giữ 24 giờ. Không gửi header thì API chạy như cũ.

Giới hạn: key được nhận trong một transaction riêng, trước thao tác chính. Nếu service chết đúng lúc đã commit thao tác chính
nhưng chưa kịp lưu kết quả, sau STALE_AFTER key được nhận lại và thao tác có thể chạy lần hai.
"""
import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any, Awaitable, Callable

from fastapi import Header, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy import delete, update
from sqlalchemy.dialects.postgresql import insert

from app.database import SessionLocal
from app.errors import api_error
from app.models import IdempotencyKey

KEY_TTL = timedelta(hours=24)
STALE_AFTER = timedelta(minutes=1)  # request đầu "đang chạy" quá lâu coi như đã chết

Key = Annotated[str | None, Header(
    alias="Idempotency-Key", min_length=1, max_length=100,
    description="Chuỗi ngẫu nhiên (nên dùng UUID) cho mỗi thao tác; gửi lại cùng key khi thử lại để không tạo trùng")]


async def fingerprint(request: Request) -> str:
    """Băm method + đường dẫn + body (JSON đã sắp xếp khóa) để nhận ra cùng key mà khác nội dung."""
    raw = await request.body()
    try:
        body = json.dumps(json.loads(raw), sort_keys=True, separators=(",", ":")) if raw else ""
    except ValueError:
        body = raw.decode(errors="replace")
    return hashlib.sha256(f"{request.method} {request.url.path} {body}".encode()).hexdigest()


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def _claim(user_id: uuid.UUID, key: str, request_hash: str) -> JSONResponse | None:
    """Nhận key cho request này. Trả về JSONResponse nếu đã có kết quả cũ để trả lại."""
    now = _now()
    async with SessionLocal() as s:
        await s.execute(delete(IdempotencyKey).where(IdempotencyKey.created_at < now - KEY_TTL))  # dọn key hết hạn
        res = await s.execute(insert(IdempotencyKey).values(
            user_id=user_id, key=key, request_hash=request_hash, created_at=now).on_conflict_do_nothing())
        if not res.rowcount:
            # Đã có người giữ key. Khóa dòng để hai request cùng nhận lại một key "chết" không chạy song song.
            row = await s.get(IdempotencyKey, (user_id, key), with_for_update=True, populate_existing=True)
            if row is None:  # vừa bị xóa vì request đầu lỗi
                raise api_error(409, "IDEMPOTENCY_IN_PROGRESS", "Yêu cầu trước với key này vừa kết thúc, hãy thử lại")
            if row.request_hash != request_hash:
                raise api_error(422, "IDEMPOTENCY_KEY_REUSED",
                                "Idempotency-Key này đã dùng cho một yêu cầu khác, hãy tạo key mới")
            if row.response_body is not None:
                return JSONResponse(status_code=row.status_code, content=row.response_body,
                                    headers={"Idempotent-Replayed": "true"})
            if row.created_at > now - STALE_AFTER:
                raise api_error(409, "IDEMPOTENCY_IN_PROGRESS", "Yêu cầu với key này đang được xử lý, hãy thử lại sau")
            row.created_at = now  # request đầu đã chết giữa chừng: nhận lại key
        await s.commit()
    return None


async def run(key: str | None, user_id: uuid.UUID, request: Request, status_code: int,
              handler: Callable[[], Awaitable[Any]]) -> Any:
    """Chạy `handler` đúng một lần cho mỗi (user_id, key)."""
    if key is None:
        return await handler()
    replay = await _claim(user_id, key, await fingerprint(request))
    if replay is not None:
        return replay
    where = (IdempotencyKey.user_id == user_id, IdempotencyKey.key == key)
    try:
        result = await handler()
    except BaseException:
        async with SessionLocal() as s:  # lỗi thì không lưu, để client thử lại với cùng key
            await s.execute(delete(IdempotencyKey).where(*where))
            await s.commit()
        raise
    async with SessionLocal() as s:
        await s.execute(update(IdempotencyKey).where(*where)
                        .values(status_code=status_code, response_body=jsonable_encoder(result)))
        await s.commit()
    return result
