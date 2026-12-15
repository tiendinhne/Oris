"""Khóa / vô hiệu hóa tài khoản phải chặn ngay access token đang dùng ở cả 5 service, không đợi token hết hạn
(cần stack chạy với MOCK_OTP=1234). Auth phát `SessionsRevoked` qua RabbitMQ, mỗi service nhớ và từ chối token cũ."""
import asyncio
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")
ADMIN = {"email": "admin@example.com", "password": "Admin@1234"}
PW = "Demo1234"
# một API cần đăng nhập ở mỗi service
PROBES = {
    "auth": ("GET", "/api/auth/auth/me"),
    "post": ("GET", "/api/post/posts/bookmarks"),
    "feed": ("GET", "/api/feed/feed"),
    "notification": ("GET", "/api/notification/notifications"),
    "search": ("GET", "/api/search/trending/hashtags"),
}


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            r = await c.post("/api/auth/auth/login", json=ADMIN)
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c, {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _user(c):
    n = uuid.uuid4().hex[:10]
    email = f"rev.{n}@example.com"
    r = await c.post("/api/auth/auth/register", json={
        "email": email, "username": f"rev_{n}", "display_name": "Revoke", "password": PW})
    assert r.status_code == 201, r.text
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 200, r.text  # cần MOCK_OTP=1234
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    me = (await c.get("/api/auth/auth/me", headers=h)).json()
    return email, me["id"], h


async def _statuses(c, h) -> dict[str, int]:
    return {name: (await c.request(m, p, headers=h)).status_code for name, (m, p) in PROBES.items()}


async def _wait_all_401(c, h, timeout=5) -> dict[str, int]:
    """Sự kiện đi qua RabbitMQ nên tới các service sau vài trăm ms."""
    got = {}
    for _ in range(int(timeout / 0.25)):
        got = await _statuses(c, h)
        if all(s == 401 for s in got.values()):
            break
        await asyncio.sleep(0.25)
    return got


async def test_ban_blocks_live_token_everywhere(gw):
    c, admin = gw
    email, uid, h = await _user(c)
    assert all(s == 200 for s in (await _statuses(c, h)).values())

    r = await c.post(f"/api/auth/admin/users/{uid}/ban", headers=admin,
                     json={"type": "TEMPORARY", "duration_days": 1, "reason": "Kiểm thử thu hồi phiên"})
    assert r.status_code == 200, r.text
    assert await _wait_all_401(c, h) == {name: 401 for name in PROBES}
    r = await c.get("/api/auth/auth/me", headers=h)
    assert r.json()["detail"]["code"] == "SESSION_REVOKED"

    # mở khóa rồi đăng nhập lại: token mới dùng bình thường
    r = await c.post(f"/api/auth/admin/users/{uid}/unban", headers=admin, json={"reason": "Xong kiểm thử"})
    assert r.status_code == 200, r.text
    r = await c.post("/api/auth/auth/login", json={"email": email, "password": PW})
    assert r.status_code == 200, r.text
    fresh = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert all(s == 200 for s in (await _statuses(c, fresh)).values())


async def test_deactivate_blocks_live_token(gw):
    c, _ = gw
    _, _, h = await _user(c)
    r = await c.request("DELETE", "/api/auth/users/me", headers=h, json={"password": PW})
    assert r.status_code in (200, 204), r.text
    assert await _wait_all_401(c, h) == {name: 401 for name in PROBES}
