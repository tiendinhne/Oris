"""Tải ảnh / video từ máy lên (multipart) qua Gateway, rồi đăng bài dùng file đó."""
import base64
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64


async def _auth(c):
    n = uuid.uuid4().hex[:10]
    email = f"up.{n}@example.com"
    await c.post("/api/auth/auth/register", json={
        "email": email, "username": f"up_{n}", "display_name": "Up", "password": "Demo1234"})
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})  # cần MOCK_OTP=1234
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=60) as c:
        try:
            await c.get("/gateway-health")
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c


async def test_upload_requires_login(gw):
    r = await gw.post("/api/post/media", files={"file": ("a.png", PNG, "image/png")})
    assert r.status_code == 401


async def test_upload_image_then_serve_and_post(gw):
    h = await _auth(gw)
    r = await gw.post("/api/post/media", headers=h, files={"file": ("a.png", PNG, "image/png")})
    assert r.status_code == 201, r.text
    media = r.json()
    assert media["type"] == "IMAGE" and media["url"].startswith("/api/post/media/") and media["url"].endswith(".png")

    got = await gw.get(media["url"])  # công khai: thẻ <img> không gửi được token
    assert got.status_code == 200 and got.content == PNG
    assert got.headers["content-type"] == "image/png"
    assert got.headers["x-content-type-options"] == "nosniff"

    post = await gw.post("/api/post/posts", headers=h, json={"content": "Ảnh từ máy", "media": [media]})
    assert post.status_code == 201, post.text
    assert post.json()["media"] == [media]


async def test_upload_video_detected_by_content(gw):
    h = await _auth(gw)
    r = await gw.post("/api/post/media", headers=h, files={"file": ("tên-bất-kỳ.bin", MP4, "application/octet-stream")})
    assert r.status_code == 201, r.text
    assert r.json()["type"] == "VIDEO" and r.json()["url"].endswith(".mp4")


async def test_upload_rejects_non_media_even_with_image_extension(gw):
    h = await _auth(gw)
    r = await gw.post("/api/post/media", headers=h, files={"file": ("fake.png", b"<script>alert(1)</script>", "image/png")})
    assert r.status_code == 415
    assert r.json()["detail"]["code"] == "UNSUPPORTED_MEDIA"


async def test_upload_rejects_too_large_image(gw):
    h = await _auth(gw)
    big = PNG + b"\x00" * (5 * 1024 * 1024)  # vượt 5 MB của ảnh
    r = await gw.post("/api/post/media", headers=h, files={"file": ("big.png", big, "image/png")})
    assert r.status_code == 413
    assert r.json()["detail"]["code"] == "MEDIA_TOO_LARGE"


async def test_media_path_traversal_and_unknown_names_are_404(gw):
    for name in ("..%2F..%2Fetc%2Fpasswd", "x.png", "0" * 32 + ".exe", "0" * 32 + ".png"):
        assert (await gw.get(f"/api/post/media/{name}")).status_code == 404, name


async def test_post_still_rejects_dangerous_media_links(gw):
    h = await _auth(gw)
    for url in ("javascript:alert(1)", "/api/post/media/../../etc/passwd", "data:image/png;base64,AAAA"):
        r = await gw.post("/api/post/posts", headers=h, json={"media": [{"type": "IMAGE", "url": url}]})
        assert r.status_code == 422, url
