"""API chỉ dành cho service khác gọi (Gateway chặn /internal/ từ bên ngoài): xác thực bằng header X-Internal-Key."""
import secrets
import uuid

from fastapi import APIRouter, Depends, Header
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.errors import api_error
from app.models import Follow

router = APIRouter(prefix="/internal", tags=["internal"])


def require_internal(x_internal_key: str = Header(default="")) -> None:
    expected = settings.internal_api_key
    if not expected or not secrets.compare_digest(x_internal_key, expected):
        raise api_error(403, "FORBIDDEN", "Chỉ service nội bộ được gọi API này")


@router.get("/follows/check", summary="[Nội bộ] A có đang theo dõi B không (Notification dùng cho phạm vi thông báo)",
            dependencies=[Depends(require_internal)])
async def follow_check(follower_id: uuid.UUID, following_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    found = await db.scalar(select(Follow.follower_id).where(
        Follow.follower_id == follower_id, Follow.following_id == following_id))
    return {"follows": found is not None}
