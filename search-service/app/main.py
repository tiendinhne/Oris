import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import engine, get_db
from app import consumer as consumer_mod, request_log, revocation
from app.errors import validation_error_handler
from app.routers import events, search


@asynccontextmanager
async def lifespan(app: FastAPI):
    consumer = asyncio.create_task(consumer_mod.run_forever())
    revoker = asyncio.create_task(revocation.run_forever())
    yield
    consumer.cancel()
    revoker.cancel()
    await engine.dispose()


TAGS = [
    {"name": "search", "description": "Tìm kiếm người dùng, bài viết và hashtag thịnh hành"},
    {"name": "internal", "description": "Chỉ service nội bộ gọi (cần header X-Internal-Key)"},
    {"name": "system", "description": "Kiểm tra trạng thái service"},
]

app = FastAPI(title="Search & Trending Service", openapi_tags=TAGS, lifespan=lifespan)
app.add_exception_handler(RequestValidationError, validation_error_handler)
request_log.install(app, settings.service_name)
app.include_router(search.router)
app.include_router(events.router)


@app.get("/health", summary="Kiểm tra trạng thái service", tags=["system"])
async def health(db: AsyncSession = Depends(get_db)):
    """Kiểm tra service chạy và kết nối được search_db."""
    await db.execute(text("SELECT 1"))
    return {"service": settings.service_name, "database": "ok"}
