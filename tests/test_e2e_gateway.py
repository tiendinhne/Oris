"""E2E qua API Gateway (:8080): đăng ký -> OTP -> đăng bài -> đọc bài -> bảng tin, và các luật của Gateway."""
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
