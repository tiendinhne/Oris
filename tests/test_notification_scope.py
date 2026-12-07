"""Phạm vi thông báo "chỉ từ người tôi theo dõi": Notification hỏi Auth rồi mới tạo thông báo."""
import asyncio
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")


async def _user(c, tag):
    n = uuid.uuid4().hex[:10]
    email = f"sc{tag}.{n}@example.com"
    username = f"sc{tag}_{n}"
    r = await c.post("/api/auth/auth/register", json={
        "email": email, "username": username, "display_name": f"SC {tag}", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 200, r.text  # cần MOCK_OTP=1234
    return username, {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _unread(c, h):
    return (await c.get("/api/notification/notifications/unread-count", headers=h)).json()["count"]


async def _wait_unread(c, h, expected, timeout=10):
    for _ in range(int(timeout / 0.5)):
        if await _unread(c, h) == expected:
            return True
        await asyncio.sleep(0.5)
    return False


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            await c.get("/gateway-health")
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c


async def test_scope_following_only_notifies_people_i_follow(gw):
    _, a = await _user(gw, "a")           # người nhận
    b_name, b = await _user(gw, "b")      # người thích bài của A
    post = (await gw.post("/api/post/posts", json={"content": "Bài thử phạm vi thông báo"}, headers=a)).json()
    r = await gw.put("/api/notification/notifications/settings/LIKE", json={"scope": "FOLLOWING"}, headers=a)
    assert r.status_code == 200 and r.json()["scope"] == "FOLLOWING"

    # A chưa theo dõi B: lượt thích của B không tạo thông báo
    assert (await gw.post(f"/api/post/posts/{post['id']}/like", headers=b)).status_code in (200, 201, 204)
    await asyncio.sleep(2.5)
    assert await _unread(gw, a) == 0

    # A theo dõi B, B thích lại: lần này có thông báo
    assert (await gw.post(f"/api/auth/users/{b_name}/follow", headers=a)).status_code in (200, 201, 204)
    assert (await gw.delete(f"/api/post/posts/{post['id']}/like", headers=b)).status_code in (200, 204)
    assert (await gw.post(f"/api/post/posts/{post['id']}/like", headers=b)).status_code in (200, 201, 204)
    assert await _wait_unread(gw, a, 1), "đã theo dõi B mà vẫn không nhận thông báo"


async def test_scope_everyone_still_notifies_strangers(gw):
    _, a = await _user(gw, "a")
    _, b = await _user(gw, "b")
    post = (await gw.post("/api/post/posts", json={"content": "Bài thử phạm vi mặc định"}, headers=a)).json()
    assert (await gw.post(f"/api/post/posts/{post['id']}/like", headers=b)).status_code in (200, 201, 204)
    assert await _wait_unread(gw, a, 1)


async def test_internal_follow_check_is_not_public(gw):
    assert (await gw.get("/api/auth/internal/follows/check", params={
        "follower_id": str(uuid.uuid4()), "following_id": str(uuid.uuid4())})).status_code == 404
