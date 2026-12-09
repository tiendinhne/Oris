"""Dọn ảnh mồ côi: file không bài viết / ảnh đại diện nào dùng thì bị xóa, file đang dùng thì giữ nguyên.

Chạy bộ dọn bên trong container post-service với thời gian ân hạn 0 phút (cần Docker; không có thì bỏ qua).
Cần MOCK_OTP=1234: docker compose -f docker-compose.yml -f docker-compose.test.yml up -d auth-service
"""
import shutil
import subprocess

import pytest

from test_e2e_gateway import _signup, gw  # noqa: F401  (gw là fixture)

PNG = bytes([0x89]) + b"PNG" + bytes([13, 10, 26, 10]) + bytes(32)  # chu ky PNG hop le


async def _upload(gw, h):
    r = await gw.post("/api/post/media", files={"file": ("a.png", PNG, "image/png")}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


async def test_sweep_deletes_only_orphans(gw):
    if not shutil.which("docker"):
        pytest.skip("Cần Docker để chạy bộ dọn trong container post-service")
    _, h = await _signup(gw, "gc")
    orphan, in_post, avatar = await _upload(gw, h), await _upload(gw, h), await _upload(gw, h)
    assert (await gw.post("/api/post/posts", json={"content": "có ảnh", "media": [in_post]}, headers=h)).status_code == 201
    assert (await gw.patch("/api/auth/users/me", json={"avatar_url": avatar["url"]}, headers=h)).status_code == 200

    run = subprocess.run(["docker", "compose", "exec", "-T", "post-service", "python", "-m", "app.media_cleanup", "--grace-minutes", "0"],
                         capture_output=True, text=True, timeout=120)
    assert run.returncode == 0, run.stderr
    assert (await gw.get(orphan["url"])).status_code == 404       # không ai dùng -> bị xóa
    assert (await gw.get(in_post["url"])).status_code == 200      # có trong bài viết -> giữ
    assert (await gw.get(avatar["url"])).status_code == 200       # đang là ảnh đại diện -> giữ

    await gw.patch("/api/auth/users/me", json={"avatar_url": ""}, headers=h)  # bỏ ảnh đại diện -> lần dọn sau xóa
    subprocess.run(["docker", "compose", "exec", "-T", "post-service", "python", "-m", "app.media_cleanup", "--grace-minutes", "0"],
                   capture_output=True, text=True, timeout=120, check=True)
    assert (await gw.get(avatar["url"])).status_code == 404
    assert (await gw.get(in_post["url"])).status_code == 200
