"""Dọn ảnh / video tải lên nhưng không còn ai dùng (ảnh đại diện bị thay, file tải lên rồi không đăng, bài đăng bị hủy...).

Một file là "mồ côi" khi quá thời gian ân hạn (mặc định 24 giờ, đủ để người dùng đang soạn bài) và
không nằm trong post_media (kể cả bài đã xóa mềm) và không là ảnh đại diện của ai (hỏi Auth Service).
Hỏi Auth lỗi thì bỏ qua cả đợt, không xóa gì: thà giữ thừa còn hơn xóa nhầm ảnh đại diện.

Chạy tay:  python -m app.media_cleanup [--grace-minutes N]
"""
import argparse
import asyncio
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
from sqlalchemy import delete, select

from app.config import settings
from app.database import SessionLocal
from app.models import MediaFile, PostMedia
from app.routers.media import NAME_RE

log = logging.getLogger(settings.service_name)
URL_PREFIX = "/api/post/media/"
BATCH = 200


async def _avatars_in_use(urls: list[str]) -> set[str]:
    async with httpx.AsyncClient(base_url=settings.auth_service_url, timeout=settings.upstream_timeout) as client:
        resp = await client.post("/internal/avatars/in-use", json={"urls": urls}, headers={"X-Internal-Key": settings.internal_api_key})
    resp.raise_for_status()
    return set(resp.json()["in_use"])


async def _candidates(db, cutoff: datetime) -> list[str]:
    if settings.media_storage == "db":
        return list(await db.scalars(select(MediaFile.name).where(MediaFile.created_at < cutoff)))
    folder = Path(settings.upload_dir)
    if not folder.is_dir():
        return []
    return [p.name for p in folder.iterdir() if NAME_RE.fullmatch(p.name) and p.stat().st_mtime < cutoff.timestamp()]


async def sweep(grace: timedelta | None = None) -> int:
    """Xóa file mồ côi; trả về số file đã xóa."""
    grace = grace if grace is not None else timedelta(hours=settings.media_orphan_grace_hours)
    cutoff = datetime.now(timezone.utc) - grace
    deleted = 0
    async with SessionLocal() as db:
        names = await _candidates(db, cutoff)
        for i in range(0, len(names), BATCH):
            by_url = {URL_PREFIX + n: n for n in names[i:i + BATCH]}
            used = set(await db.scalars(select(PostMedia.url).where(PostMedia.url.in_(by_url))))
            used |= await _avatars_in_use(list(by_url))  # lỗi thì ném ra, chưa xóa gì ở batch này
            orphans = [n for u, n in by_url.items() if u not in used]
            if settings.media_storage == "db":
                if orphans:
                    await db.execute(delete(MediaFile).where(MediaFile.name.in_(orphans)))
                    await db.commit()
            else:
                for n in orphans:
                    (Path(settings.upload_dir) / n).unlink(missing_ok=True)
            deleted += len(orphans)
    return deleted


async def run_forever() -> None:
    while True:
        try:
            n = await sweep()
            if n:
                log.info("media_cleanup: đã xóa %d file mồ côi", n)
        except Exception as exc:  # noqa: BLE001 - lần sau thử lại; không để vòng dọn chết vì một lỗi
            log.warning("media_cleanup: bỏ qua đợt này (%s)", exc)
        await asyncio.sleep(settings.media_cleanup_interval_minutes * 60)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--grace-minutes", type=int, default=None, help="mặc định theo MEDIA_ORPHAN_GRACE_HOURS")
    a = ap.parse_args()
    print(asyncio.run(sweep(timedelta(minutes=a.grace_minutes) if a.grace_minutes is not None else None)))
