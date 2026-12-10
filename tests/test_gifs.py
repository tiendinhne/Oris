"""Bình luận chỉ có GIF, không cần chữ: GIF chọn từ GIPHY (SDK chạy ở trình duyệt) được gửi như media loại IMAGE.

Cần stack chạy với MOCK_OTP=1234.
"""
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")
GIF = "https://media.giphy.com/media/3o7aD2saalBwwftBIY/giphy.gif"


async def _user(c):
    n = uuid.uuid4().hex[:10]
    email = f"gif.{n}@example.com"
    r = await c.post("/api/auth/auth/register", json={
        "email": email, "username": f"gif_{n}", "display_name": "GIF", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 200, r.text  # cần MOCK_OTP=1234
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            await c.get("/gateway-health")
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c


async def test_reply_with_only_gif(gw):
    author, replier = await _user(gw), await _user(gw)
    post = (await gw.post("/api/post/posts", json={"content": "Bài để bình luận GIF"}, headers=author)).json()
    r = await gw.post(f"/api/post/posts/{post['id']}/replies", json={"media": [{"type": "IMAGE", "url": GIF}]},
                      headers=replier)
    assert r.status_code == 201, r.text
    assert r.json()["content"] is None
    assert [m["url"] for m in r.json()["media"]] == [GIF]
    replies = (await gw.get(f"/api/post/posts/{post['id']}/replies", headers=author)).json()["items"]
    assert replies[0]["media"][0]["url"] == GIF
