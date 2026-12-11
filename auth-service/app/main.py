import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import engine, get_db
from app import request_log, revocation
from app.errors import validation_error_handler
from app.routers import account, admin, auth, internal, users


@asynccontextmanager
async def lifespan(app: FastAPI):
    revoker = asyncio.create_task(revocation.run_forever())
    yield
    revoker.cancel()
    await engine.dispose()


TAGS = [
    {"name": "auth", "description": "Đăng nhập, làm mới token, đăng xuất, thông tin tài khoản hiện tại"},
    {"name": "account", "description": "Đăng ký, xác minh email bằng OTP, quên / đặt lại mật khẩu"},
    {"name": "users", "description": "Hồ sơ cá nhân, theo dõi, chặn người dùng"},
    {"name": "admin", "description": "Quản trị viên: quản lý người dùng, khóa / mở khóa, nhật ký kiểm duyệt"},
    {"name": "system", "description": "Kiểm tra trạng thái service"},
]

app = FastAPI(title="Auth & User Service", openapi_tags=TAGS, lifespan=lifespan)
app.add_exception_handler(RequestValidationError, validation_error_handler)
request_log.install(app, settings.service_name)
app.include_router(auth.router)
app.include_router(account.router)
app.include_router(users.router)
app.include_router(admin.router)
app.include_router(internal.router)


@app.get("/health", summary="Kiểm tra trạng thái service", tags=["system"])
async def health(db: AsyncSession = Depends(get_db)):
    """Kiểm tra service chạy và kết nối được auth_db."""
    await db.execute(text("SELECT 1"))
    return {"service": settings.service_name, "database": "ok"}
