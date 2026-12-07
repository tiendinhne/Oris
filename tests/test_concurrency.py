"""Test concurrency chạy trên stack đang chạy: `docker compose up -d` rồi
`pip install pytest httpx` và `pytest tests -v`.

Tình huống 1: hai admin cùng xóa MỘT bài -> chỉ một bên thành công (200), bên kia 404; chỉ tính 1 vi phạm.
Tình huống 2: admin xóa đồng thời 3 bài của cùng một người -> đếm đủ 3 vi phạm và tự khóa đúng 1 lần.
"""
import asyncio
import os
import uuid

import httpx
import pytest

AUTH = os.getenv("AUTH_URL", "http://localhost:8001")
POST = os.getenv("POST_URL", "http://localhost:8002")
ADMIN = {"email": "admin@example.com", "password": "Admin@1234"}


async def _token(c: httpx.AsyncClient, creds: dict) -> str:
    r = await c.post(f"{AUTH}/auth/login", json=creds)
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


async def _new_user(c: httpx.AsyncClient) -> tuple[str, str]:
    n = uuid.uuid4().hex[:10]
    email = f"conc.{n}@example.com"
    r = await c.post(f"{AUTH}/auth/register", json={
        "email": email, "username": f"conc_{n}", "display_name": "Conc", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await c.post(f"{AUTH}/auth/verify-email", json={"email": email, "code": "1234"})  # MOCK_OTP
    assert r.status_code == 200, r.text
    return r.json()["access_token"], email


async def _post(c, token: str, text: str) -> str:
    r = await c.post(f"{POST}/posts", json={"content": text}, headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _delete(c, admin: str, post_id: str):
    return c.request("DELETE", f"{POST}/admin/posts/{post_id}", json={"reason": "SPAM"},
                     headers={"Authorization": f"Bearer {admin}"})


@pytest.fixture
async def ctx():
    async with httpx.AsyncClient(timeout=30) as c:
        try:
            admin = await _token(c, ADMIN)
        except httpx.HTTPError:
            pytest.skip("Stack chưa chạy (docker compose up -d)")
        yield c, admin


async def test_two_admins_delete_same_post(ctx):
    c, admin = ctx
    user, _ = await _new_user(c)
    pid = await _post(c, user, "Bài sẽ bị xóa đồng thời")
    rs = await asyncio.gather(*[_delete(c, admin, pid) for _ in range(5)])
    codes = sorted(r.status_code for r in rs)
    assert codes == [200, 404, 404, 404, 404], codes
    ok = next(r for r in rs if r.status_code == 200)
    assert ok.json()["author_violations_90d"] == 1  # không bị tính trùng


async def test_three_deletes_autoban_exactly_once(ctx):
    c, admin = ctx
    user, email = await _new_user(c)
    pids = [await _post(c, user, f"Vi phạm {i}") for i in range(3)]
    rs = await asyncio.gather(*[_delete(c, admin, p) for p in pids])
    assert all(r.status_code == 200 for r in rs), [r.text for r in rs]
    assert sorted(r.json()["author_violations_90d"] for r in rs) == [1, 2, 3]  # đếm tuần tự, không sót
    assert sum(r.json()["author_auto_banned"] for r in rs) == 1  # đúng một lần tự khóa
    login = await c.post(f"{AUTH}/auth/login", json={"email": email, "password": "Demo1234"})
    assert login.status_code != 200  # tài khoản đã bị khóa
