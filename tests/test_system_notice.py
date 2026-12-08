"""Thông báo SYSTEM qua RabbitMQ: admin xóa bài / duyệt / bỏ qua báo cáo -> Post phát `SystemNotice`,
Notification lưu và người nhận thấy trong danh sách thông báo (cần stack chạy với MOCK_OTP=1234)."""
import asyncio
import os
import uuid

import httpx
import pytest

GW = os.getenv("GATEWAY_URL", "http://localhost:8080")
ADMIN = {"email": "admin@example.com", "password": "Admin@1234"}


async def _user(c, tag):
    n = uuid.uuid4().hex[:10]
    email = f"sys{tag}.{n}@example.com"
    r = await c.post("/api/auth/auth/register", json={
        "email": email, "username": f"sys{tag}_{n}", "display_name": f"SYS {tag}", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 200, r.text  # cần MOCK_OTP=1234
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _system_messages(c, h, expected: str, timeout=10) -> list[str]:
    """Chờ tới khi có thông báo SYSTEM chứa `expected` (sự kiện đi qua RabbitMQ nên đến sau vài trăm ms)."""
    msgs = []
    for _ in range(int(timeout / 0.5)):
        items = (await c.get("/api/notification/notifications", headers=h)).json()["items"]
        msgs = [n["message"] for n in items if n["kind"] == "SYSTEM"]
        if any(expected in m for m in msgs):
            return msgs
        await asyncio.sleep(0.5)
    return msgs


@pytest.fixture
async def gw():
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            r = await c.post("/api/auth/auth/login", json=ADMIN)
        except httpx.HTTPError:
            pytest.skip("Gateway chưa chạy (docker compose up -d)")
        yield c, {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _reported_post(c):
    author, reporter = await _user(c, "a"), await _user(c, "r")
    post = (await c.post("/api/post/posts", json={"content": "Bài bị báo cáo"}, headers=author)).json()
    r = await c.post(f"/api/post/posts/{post['id']}/report", json={"reason": "SPAM"}, headers=reporter)
    assert r.status_code == 201, r.text
    return author, reporter, r.json()["case_id"]


async def test_admin_delete_notifies_author(gw):
    c, admin = gw
    author = await _user(c, "d")
    post = (await c.post("/api/post/posts", json={"content": "Bài sẽ bị admin xóa"}, headers=author)).json()
    r = await c.request("DELETE", f"/api/post/admin/posts/{post['id']}", json={"reason": "SPAM"}, headers=admin)
    assert r.status_code == 200, r.text
    msgs = await _system_messages(c, author, "Bài viết của bạn đã bị xóa")
    assert len([m for m in msgs if "Bài viết của bạn đã bị xóa" in m]) == 1, msgs  # đúng một thông báo, không trùng


async def test_approve_report_notifies_author_and_reporter(gw):
    c, admin = gw
    author, reporter, case_id = await _reported_post(c)
    r = await c.post(f"/api/post/admin/reports/{case_id}/approve", json={"reason": "SPAM"}, headers=admin)
    assert r.status_code == 200, r.text
    assert any("Bài viết của bạn đã bị xóa" in m for m in await _system_messages(c, author, "Bài viết của bạn đã bị xóa"))
    assert any("đã được xử lý" in m for m in await _system_messages(c, reporter, "đã được xử lý"))


async def test_dismiss_report_notifies_reporter(gw):
    c, admin = gw
    author, reporter, case_id = await _reported_post(c)
    r = await c.post(f"/api/post/admin/reports/{case_id}/dismiss", json={}, headers=admin)
    assert r.status_code == 200, r.text
    assert any("không vi phạm" in m for m in await _system_messages(c, reporter, "không vi phạm"))
    assert await _system_messages(c, author, "xóa", timeout=1) == []  # tác giả không bị báo gì
