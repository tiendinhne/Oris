"""E2E qua API Gateway (:8080): đăng ký -> OTP -> đăng bài -> đọc bài -> bảng tin, và các luật của Gateway."""
import asyncio
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            await c.get("/gateway-health")
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c


async def test_user_journey_through_gateway(gw):
    n = uuid.uuid4().hex[:10]
    email = f"e2e.{n}@example.com"
    r = await gw.post("/api/auth/auth/register", json={
        "email": email, "username": f"e2e_{n}", "display_name": "E2E", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await gw.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})  # MOCK_OTP
    assert r.status_code == 200, r.text
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    r = await gw.post("/api/post/posts", json={"content": f"Bài E2E {n} #e2e"}, headers=h)
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    r = await gw.get(f"/api/post/posts/{pid}", headers=h)
    assert r.status_code == 200 and r.json()["content"].startswith("Bài E2E")

    r = await gw.get("/api/feed/feed", headers=h)  # Feed gọi ngược Post, đi qua nhiều service
    assert r.status_code == 200, r.text


async def test_gateway_adds_and_keeps_request_id(gw):
    r = await gw.get("/api/auth/health")
    assert r.status_code == 200 and r.headers["x-request-id"]
    r = await gw.get("/api/auth/health", headers={"X-Request-ID": "abc123"})
    assert r.headers["x-request-id"] == "abc123"


async def test_gateway_blocks_internal_routes(gw):
    for svc in ("post", "feed", "search", "notification"):
        r = await gw.post(f"/api/{svc}/internal/events", json={})
        assert r.status_code == 404, svc


async def test_gateway_rate_limit(gw):
    codes = [r.status_code for r in [await gw.get("/api/auth/health") for _ in range(100)]]
    assert 429 in codes  # vượt 20 r/s + burst 40
    await asyncio.sleep(3)  # chờ bộ giới hạn hồi lại, nếu không test sau (cùng IP) bị 429 lây


async def test_event_flows_through_rabbitmq_to_search(gw):
    """Post phát PostCreated lên RabbitMQ; Search nhận bất đồng bộ và chỉ mục bài. Poll tối đa ~30 giây (runner CI chậm)."""
    n = uuid.uuid4().hex[:10]
    email = f"mq.{n}@example.com"
    await gw.post("/api/auth/auth/register", json={
        "email": email, "username": f"mq_{n}", "display_name": "MQ", "password": "Demo1234"})
    token = (await gw.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})).json()["access_token"]
    h = {"Authorization": f"Bearer {token}"}
    word = f"zqx{n}"
    r = await gw.post("/api/post/posts", json={"content": f"Thử RabbitMQ {word}"}, headers=h)
    assert r.status_code == 201, r.text
    for _ in range(60):
        r = await gw.get("/api/search/search/posts", params={"q": word}, headers=h)
        if r.status_code == 200 and r.json()["items"]:
            return
        await asyncio.sleep(0.5)
    pytest.fail("Search không nhận được sự kiện PostCreated qua RabbitMQ")


async def test_post_media_only_accepts_http_links(gw):
    n = uuid.uuid4().hex[:10]
    email = f"media.{n}@example.com"
    await gw.post("/api/auth/auth/register", json={
        "email": email, "username": f"media_{n}", "display_name": "Media", "password": "Demo1234"})
    token = (await gw.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})).json()["access_token"]
    h = {"Authorization": f"Bearer {token}"}
    bad = await gw.post("/api/post/posts", headers=h, json={"media": [{"type": "IMAGE", "url": "javascript:alert(1)"}]})
    assert bad.status_code == 422
    ok = await gw.post("/api/post/posts", headers=h, json={
        "content": "Có ảnh", "visibility": "PRIVATE", "reply_permission": "OFF",
        "media": [{"type": "IMAGE", "url": "https://example.com/a.jpg"}]})
    assert ok.status_code == 201, ok.text
    body = ok.json()
    assert body["media"] == [{"type": "IMAGE", "url": "https://example.com/a.jpg"}]
    assert body["visibility"] == "PRIVATE" and body["reply_permission"] == "OFF"
