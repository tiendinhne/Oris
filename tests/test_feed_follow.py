"""Bảng tin Theo dõi: theo dõi ai thì thấy MỌI bài của họ, kể cả bài đăng trước lúc theo dõi, xếp theo thời gian đăng.

Cần stack chạy với MOCK_OTP=1234.
"""
import asyncio
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")


async def _user(c, tag):
    n = uuid.uuid4().hex[:10]
    email = f"ff{tag}.{n}@example.com"
    username = f"ff{tag}_{n}"
    r = await c.post("/api/auth/auth/register", json={
        "email": email, "username": username, "display_name": f"FF {tag}", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 200, r.text  # cần MOCK_OTP=1234
    return username, {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _post(c, h, text):
    r = await c.post("/api/post/posts", json={"content": text}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def _feed(c, h, expect_len, timeout=10):
    """Bảng tin cập nhật qua RabbitMQ nên chờ tới khi đủ số bài mong đợi."""
    ids = []
    for _ in range(int(timeout / 0.5)):
        ids = [i["post"]["id"] for i in (await c.get("/api/feed/feed", headers=h)).json()["items"]]
        if len(ids) >= expect_len:
            return ids
        await asyncio.sleep(0.5)
    return ids


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            await c.get("/gateway-health")
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c


async def test_follow_shows_all_older_posts_in_time_order(gw):
    a_name, a = await _user(gw, "a")
    _, b = await _user(gw, "b")
    old = [await _post(gw, a, f"Bài cũ {i}") for i in range(3)]   # A đăng trước khi B theo dõi
    mine = await _post(gw, b, "Bài của chính B")
    r = await gw.post(f"/api/auth/users/{a_name}/follow", headers=b)
    assert r.status_code in (200, 201, 204), r.text
    new = await _post(gw, a, "Bài mới sau khi theo dõi")

    ids = await _feed(gw, b, 5)
    assert ids == [new, mine, *reversed(old)], ids  # đủ cả bài cũ, mới nhất trước


async def test_unfollow_removes_their_posts(gw):
    a_name, a = await _user(gw, "c")
    _, b = await _user(gw, "d")
    await _post(gw, a, "Bài cũ")
    await gw.post(f"/api/auth/users/{a_name}/follow", headers=b)
    assert len(await _feed(gw, b, 1)) == 1
    await gw.delete(f"/api/auth/users/{a_name}/follow", headers=b)
    for _ in range(20):
        if not await _feed(gw, b, 0, timeout=0.5):
            break
        await asyncio.sleep(0.5)
    assert await _feed(gw, b, 0, timeout=0.5) == []
