"""API chỉ dành cho service khác gọi (Gateway chặn /internal/ từ bên ngoài): xác thực bằng header X-Internal-Key."""
import secrets
import uuid

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.errors import api_error
from app.models import Follow, User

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


class AvatarCheck(BaseModel):
    urls: list[str] = Field(max_length=500)


@router.post("/avatars/in-use", summary="[Nội bộ] Trong các URL ảnh này, cái nào đang là ảnh đại diện của ai đó (Post dùng để dọn ảnh mồ côi)",
             dependencies=[Depends(require_internal)])
async def avatars_in_use(body: AvatarCheck, db: AsyncSession = Depends(get_db)):
    used = await db.scalars(select(User.avatar_url).where(User.avatar_url.in_(body.urls)))
    return {"in_use": list(used)}
