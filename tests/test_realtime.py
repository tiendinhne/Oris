"""Thông báo thời gian thực qua SSE (Gateway -> Notification): B mở luồng, A thích bài của B, B nhận ngay sự kiện."""
import asyncio
import json
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")


async def _user(c, tag):
    n = uuid.uuid4().hex[:10]
    email = f"rt{tag}.{n}@example.com"
    r = await c.post("/api/auth/auth/register", json={
        "email": email, "username": f"rt{tag}_{n}", "display_name": f"RT {tag}", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 200, r.text  # cần MOCK_OTP=1234
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _read_event(resp, timeout=10):
    """Đọc luồng SSE tới khi gặp event: notification, trả dữ liệu của nó."""
    event = None
    async def loop():
        nonlocal event
        async for line in resp.aiter_lines():
            if line.startswith("event:"):
                event = line[6:].strip()
            elif line.startswith("data:") and event == "notification":
                return json.loads(line[5:])
    return await asyncio.wait_for(loop(), timeout)


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            await c.get("/gateway-health")
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c


async def test_stream_requires_login(gw):
    assert (await gw.get("/api/notification/notifications/stream")).status_code == 401


async def test_like_is_pushed_to_open_stream(gw):
    a, b = await _user(gw, "a"), await _user(gw, "b")
    post = (await gw.post("/api/post/posts", json={"content": "Bài để thử real-time"}, headers=b)).json()
    async with gw.stream("GET", "/api/notification/notifications/stream", headers=b,
                         timeout=httpx.Timeout(30, read=15)) as resp:
        assert resp.status_code == 200
        assert resp.headers["content-type"].startswith("text/event-stream")
        # luồng đã mở rồi mới thích, để chắc chắn sự kiện đi qua kết nối đang giữ
        await asyncio.sleep(0.5)
        assert (await gw.post(f"/api/post/posts/{post['id']}/like", headers=a)).status_code in (200, 201, 204)
        data = await _read_event(resp)
    assert data["kind"] == "LIKE"
    assert "đã thích bài viết của bạn" in data["message"]
    assert data["unread"] == 1
    assert data["post_id"] == post["id"]
