"""Tải ảnh / video từ máy lên và phục vụ lại qua GET /media/{tên}.

MEDIA_STORAGE=disk (mặc định): file nằm trong thư mục `upload_dir` (volume Docker `uploads`).
MEDIA_STORAGE=db: file nằm trong bảng media_files, dùng khi nơi chạy không giữ được ổ đĩa (Render free).
"""
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.errors import api_error
from app.models import MediaFile
from app.security import CurrentUser, get_current_user

router = APIRouter(tags=["media"])

IMAGE_MAX = 5 * 1024 * 1024
VIDEO_MAX = settings.video_max_mb * 1024 * 1024
NAME_RE = re.compile(r"^[0-9a-f]{32}\.(jpg|png|gif|webp|mp4|webm)$")
MIME = {"jpg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp", "mp4": "video/mp4", "webm": "video/webm"}
VIDEO_KINDS = ("mp4", "webm")
SERVE_HEADERS = {"Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"}


def sniff(head: bytes) -> str | None:
    """Đoán loại file theo chữ ký đầu file (không tin đuôi tên hay Content-Type do người dùng gửi)."""
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    if head[4:8] == b"ftyp":
        return "mp4"
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "webm"
    return None


async def _chunks(file: UploadFile, head: bytes, limit: int):
    """Trả lần lượt từng khối 1 MB (khối đầu là `head`), báo 413 ngay khi vượt giới hạn."""
    size = len(head)
    yield head
    while chunk := await file.read(1024 * 1024):
        size += len(chunk)
        if size > limit:
            raise api_error(413, "MEDIA_TOO_LARGE", f"File quá lớn (tối đa {limit // (1024 * 1024)} MB cho loại này)")
        yield chunk


@router.post("/media", status_code=201, summary="Tải ảnh / video lên (multipart, trường `file`)")
async def upload_media(file: UploadFile, me: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Trả `{type, url}` để đưa vào `media[]` khi đăng bài. Ảnh tối đa 5 MB, video tối đa VIDEO_MAX_MB (mặc định 50 MB)."""
    head = await file.read(16)
    kind = sniff(head)
    if kind is None:
        raise api_error(415, "UNSUPPORTED_MEDIA", "Chỉ nhận ảnh JPEG, PNG, GIF, WebP hoặc video MP4, WebM")
    limit = VIDEO_MAX if kind in VIDEO_KINDS else IMAGE_MAX
    name = f"{uuid.uuid4().hex}.{kind}"
    if settings.media_storage == "db":
        data = bytearray()
        async for chunk in _chunks(file, head, limit):
            data += chunk
        db.add(MediaFile(name=name, owner_id=me.id, size=len(data), data=bytes(data)))
        await db.commit()
    else:
        dest = Path(settings.upload_dir) / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        try:
            # ponytail: ghi đồng bộ từng khối 1 MB, đủ cho file nhỏ; tải nhiều / file lớn thì chuyển sang aiofiles hoặc object storage
            with open(dest, "wb") as out:
                async for chunk in _chunks(file, head, limit):
                    out.write(chunk)
        except BaseException:
            dest.unlink(missing_ok=True)  # không để lại file dở dang
            raise
    # ponytail: file tải lên mà không được đăng bài thì vẫn nằm lại (volume hoặc bảng media_files); dọn định kỳ khi cần
    return {"type": "VIDEO" if kind in VIDEO_KINDS else "IMAGE", "url": f"/api/post/media/{name}"}


@router.get("/media/{name}", summary="Xem file đã tải lên (công khai, tên là UUID khó đoán)")
async def get_media(name: str, db: AsyncSession = Depends(get_db)):
    if not NAME_RE.fullmatch(name):  # chặn luôn ../ và tên lạ
        raise api_error(404, "MEDIA_NOT_FOUND", "Không tìm thấy file")
    media_type = MIME[name.rsplit(".", 1)[1]]
    if settings.media_storage == "db":
        row = await db.get(MediaFile, name)
        if row is None:
            raise api_error(404, "MEDIA_NOT_FOUND", "Không tìm thấy file")
        return Response(row.data, media_type=media_type, headers=SERVE_HEADERS)
    path = Path(settings.upload_dir) / name
    if not path.is_file():
        raise api_error(404, "MEDIA_NOT_FOUND", "Không tìm thấy file")
    return FileResponse(path, media_type=media_type, headers=SERVE_HEADERS)
