import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import engine, get_db
from app import media_cleanup, request_log, revocation
from app.errors import validation_error_handler
from app.routers import admin, media, posts


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(media_cleanup.run_forever()) if settings.media_cleanup_interval_minutes > 0 else None
    revoker = asyncio.create_task(revocation.run_forever())
    yield
    revoker.cancel()
    if task:
        task.cancel()
    await engine.dispose()


TAGS = [
    {"name": "posts", "description": "Bài viết, trả lời, thích, đăng lại, báo cáo"},
    {"name": "admin", "description": "Quản trị viên: kiểm duyệt bài viết và xử lý báo cáo"},
    {"name": "system", "description": "Kiểm tra trạng thái service"},
]

app = FastAPI(title="Post & Interaction Service", openapi_tags=TAGS, lifespan=lifespan)
app.add_exception_handler(RequestValidationError, validation_error_handler)
request_log.install(app, settings.service_name)
app.include_router(posts.router)
app.include_router(media.router)
app.include_router(admin.router)


@app.get("/health", summary="Kiểm tra trạng thái service", tags=["system"])
async def health(db: AsyncSession = Depends(get_db)):
    """Kiểm tra service chạy và kết nối được post_db."""
    await db.execute(text("SELECT 1"))
    return {"service": settings.service_name, "database": "ok"}
