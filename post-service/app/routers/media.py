"""Tải ảnh / video từ máy lên. File lưu trong thư mục `upload_dir` (volume Docker `uploads`) và được phục vụ lại qua GET /media/{tên}."""
import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, UploadFile
from fastapi.responses import FileResponse

from app.config import settings
from app.errors import api_error
from app.security import CurrentUser, get_current_user

router = APIRouter(tags=["media"])

IMAGE_MAX = 5 * 1024 * 1024
VIDEO_MAX = 50 * 1024 * 1024
NAME_RE = re.compile(r"^[0-9a-f]{32}\.(jpg|png|gif|webp|mp4|webm)$")
MIME = {"jpg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp", "mp4": "video/mp4", "webm": "video/webm"}
VIDEO_KINDS = ("mp4", "webm")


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


@router.post("/media", status_code=201, summary="Tải ảnh / video lên (multipart, trường `file`)")
async def upload_media(file: UploadFile, me: CurrentUser = Depends(get_current_user)):
    """Trả `{type, url}` để đưa vào `media[]` khi đăng bài. Ảnh tối đa 5 MB, video tối đa 50 MB."""
    head = await file.read(16)
    kind = sniff(head)
    if kind is None:
        raise api_error(415, "UNSUPPORTED_MEDIA", "Chỉ nhận ảnh JPEG, PNG, GIF, WebP hoặc video MP4, WebM")
    limit = VIDEO_MAX if kind in VIDEO_KINDS else IMAGE_MAX
    name = f"{uuid.uuid4().hex}.{kind}"
    dest = Path(settings.upload_dir) / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    size = len(head)
    try:
        # ponytail: ghi đồng bộ từng khối 1 MB, đủ cho file nhỏ; tải nhiều / file lớn thì chuyển sang aiofiles hoặc object storage
        with open(dest, "wb") as out:
            out.write(head)
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise api_error(413, "MEDIA_TOO_LARGE", f"File quá lớn (tối đa {limit // (1024 * 1024)} MB cho loại này)")
                out.write(chunk)
    except BaseException:
        dest.unlink(missing_ok=True)  # không để lại file dở dang
        raise
    # ponytail: file tải lên mà không được đăng bài thì vẫn nằm lại trong volume; dọn định kỳ khi cần
    return {"type": "VIDEO" if kind in VIDEO_KINDS else "IMAGE", "url": f"/api/post/media/{name}"}


@router.get("/media/{name}", summary="Xem file đã tải lên (công khai, tên là UUID khó đoán)")
async def get_media(name: str):
    path = Path(settings.upload_dir) / name
    if not NAME_RE.fullmatch(name) or not path.is_file():  # NAME_RE chặn luôn ../ và tên lạ
        raise api_error(404, "MEDIA_NOT_FOUND", "Không tìm thấy file")
    return FileResponse(path, media_type=MIME[name.rsplit(".", 1)[1]],
                        headers={"Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})
