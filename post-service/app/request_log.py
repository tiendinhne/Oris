"""Log mỗi request kèm X-Request-ID (do Gateway gắn); gọi sang service khác thì chuyển tiếp cùng ID."""
import contextvars
import logging
import time
import uuid

from fastapi import FastAPI, Request

log = logging.getLogger("uvicorn.error")
request_id: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")


def install(app: FastAPI, service: str) -> None:
    @app.middleware("http")
    async def _log(request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex
        request_id.set(rid)
        start = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        log.info("[%s] rid=%s %s %s -> %s %.0fms", service, rid, request.method, request.url.path,
                 response.status_code, (time.perf_counter() - start) * 1000)
        return response
