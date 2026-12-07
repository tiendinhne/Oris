"""Idempotency trên stack đang chạy (`docker compose up -d`, MOCK_OTP=1234).

1. API ghi của Post nhận header Idempotency-Key: gửi lại / gửi đồng thời cùng key chỉ tạo một bài.
2. Post -> Auth `moderation-events` gọi lặp không tính vi phạm hai lần.
3. Consumer của Notification / Feed / Search bỏ qua sự kiện có event_id đã xử lý (RabbitMQ giao lại).
"""
import asyncio
import os
import pathlib
import uuid

import httpx
import pytest

AUTH = os.getenv("AUTH_URL", "http://localhost:8001")
POST = os.getenv("POST_URL", "http://localhost:8002")
NOTIFICATION = os.getenv("NOTIFICATION_URL", "http://localhost:8003")
FEED = os.getenv("FEED_URL", "http://localhost:8004")
SEARCH = os.getenv("SEARCH_URL", "http://localhost:8005")
ADMIN = {"email": "admin@example.com", "password": "Admin@1234"}


def _internal_key() -> str:
    """Lấy INTERNAL_API_KEY từ biến môi trường, không có thì đọc file .env ở thư mục gốc."""
    if key := os.getenv("INTERNAL_API_KEY"):
        return key
    env = pathlib.Path(__file__).resolve().parent.parent / ".env"
    for line in env.read_text(encoding="utf-8").splitlines() if env.exists() else []:
        if line.startswith("INTERNAL_API_KEY="):
            return line.split("=", 1)[1].strip()
    pytest.skip("Thiếu INTERNAL_API_KEY")


@pytest.fixture
async def ctx():
    async with httpx.AsyncClient(timeout=30) as c:
        try:
            r = await c.post(f"{AUTH}/auth/login", json=ADMIN)
        except httpx.HTTPError:
            pytest.skip("Stack chưa chạy (docker compose up -d)")
        assert r.status_code == 200, r.text
        yield c, {"Authorization": f"Bearer {r.json()['access_token']}"}


async def _new_user(c: httpx.AsyncClient) -> tuple[dict, str, str]:
    """Trả về (header Authorization, username, user_id)."""
    n = uuid.uuid4().hex[:10]
    email, username = f"idem.{n}@example.com", f"idem_{n}"
    r = await c.post(f"{AUTH}/auth/register", json={
        "email": email, "username": username, "display_name": "Idem", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await c.post(f"{AUTH}/auth/verify-email", json={"email": email, "code": "1234"})  # MOCK_OTP
    assert r.status_code == 200, r.text
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    me = (await c.get(f"{AUTH}/auth/me", headers=h)).json()
    return h, username, me["id"]


async def _post_count(c: httpx.AsyncClient, h: dict, username: str) -> int:
    r = await c.get(f"{POST}/posts/by-user/{username}", headers=h)
    assert r.status_code == 200, r.text
    return len(r.json()["items"])


# ---------- 1. Idempotency-Key ở API ghi ----------

async def test_retry_with_same_key_returns_first_result(ctx):
    c, _ = ctx
    h, username, _ = await _new_user(c)
    key = {"Idempotency-Key": str(uuid.uuid4())}
    first = await c.post(f"{POST}/posts", json={"content": "Bài gửi lại"}, headers=h | key)
    again = await c.post(f"{POST}/posts", json={"content": "Bài gửi lại"}, headers=h | key)
    assert first.status_code == again.status_code == 201, again.text
    assert again.json()["id"] == first.json()["id"]
    assert again.headers.get("Idempotent-Replayed") == "true"
    assert "Idempotent-Replayed" not in first.headers
    assert await _post_count(c, h, username) == 1


async def test_concurrent_requests_with_same_key_create_one_post(ctx):
    c, _ = ctx
    h, username, _ = await _new_user(c)
    key = {"Idempotency-Key": str(uuid.uuid4())}
    rs = await asyncio.gather(*[c.post(f"{POST}/posts", json={"content": "Bấm năm lần"}, headers=h | key)
                                for _ in range(5)])
    assert {r.status_code for r in rs} <= {201, 409}, [r.text for r in rs]
    assert all(r.json()["detail"]["code"] == "IDEMPOTENCY_IN_PROGRESS" for r in rs if r.status_code == 409)
    assert len({r.json()["id"] for r in rs if r.status_code == 201}) == 1
    assert await _post_count(c, h, username) == 1


async def test_same_key_with_different_body_is_rejected(ctx):
    c, _ = ctx
    h, _, _ = await _new_user(c)
    key = {"Idempotency-Key": str(uuid.uuid4())}
    assert (await c.post(f"{POST}/posts", json={"content": "Nội dung A"}, headers=h | key)).status_code == 201
    r = await c.post(f"{POST}/posts", json={"content": "Nội dung B"}, headers=h | key)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "IDEMPOTENCY_KEY_REUSED", r.text


async def test_keys_are_scoped_per_user(ctx):
    c, _ = ctx
    (h1, u1, _), (h2, u2, _) = await _new_user(c), await _new_user(c)
    key = {"Idempotency-Key": str(uuid.uuid4())}
    a = await c.post(f"{POST}/posts", json={"content": "Cùng key"}, headers=h1 | key)
    b = await c.post(f"{POST}/posts", json={"content": "Cùng key"}, headers=h2 | key)
    assert a.status_code == b.status_code == 201 and a.json()["id"] != b.json()["id"]


async def test_without_key_behaves_as_before(ctx):
    c, _ = ctx
    h, username, _ = await _new_user(c)
    for _ in range(2):
        assert (await c.post(f"{POST}/posts", json={"content": "Không key"}, headers=h)).status_code == 201
    assert await _post_count(c, h, username) == 2


async def test_admin_delete_retry_returns_first_result_not_404(ctx):
    c, admin = ctx
    h, _, _ = await _new_user(c)
    pid = (await c.post(f"{POST}/posts", json={"content": "Sẽ bị xóa"}, headers=h)).json()["id"]
    key = {"Idempotency-Key": str(uuid.uuid4())}

    def delete():
        return c.request("DELETE", f"{POST}/admin/posts/{pid}", json={"reason": "SPAM"}, headers=admin | key)

    first, again = await delete(), await delete()
    assert first.status_code == again.status_code == 200, again.text
    assert again.json() == first.json() and first.json()["author_violations_90d"] == 1
    assert again.headers.get("Idempotent-Replayed") == "true"


# ---------- 2. Post -> Auth moderation-events ----------

async def test_moderation_event_retry_counts_violation_once(ctx):
    """Giả lập Post gọi lại sau lỗi mạng: Auth đã ghi lần đầu nên lần sau chỉ trả lại kết quả cũ."""
    c, admin = ctx
    _, _, author_id = await _new_user(c)
    pid = str(uuid.uuid4())
    event = {"action": "DELETE_POST", "target_type": "POST", "target_id": pid, "reason": "SPAM",
             "author_id": author_id, "post_id": pid}
    rs = [await c.post(f"{AUTH}/admin/moderation-events", json=event, headers=admin) for _ in range(3)]
    assert all(r.status_code == 200 for r in rs), [r.text for r in rs]
    assert [r.json()["violations_90d"] for r in rs] == [1, 1, 1]
    user = (await c.get(f"{AUTH}/admin/users/{author_id}", headers=admin)).json()
    assert user["violations_90d"] == 1
    logs = (await c.get(f"{AUTH}/admin/audit-logs", params={"action": "DELETE_POST"}, headers=admin)).json()["items"]
    assert sum(1 for x in logs if x["target_id"] == pid) == 1


# ---------- 3. Consumer bỏ qua sự kiện trùng ----------

@pytest.mark.parametrize("url,body", [
    (f"{SEARCH}/internal/events", {"name": "PostLiked"}),
    (f"{FEED}/internal/events", {"name": "PostLiked"}),
    (f"{NOTIFICATION}/internal/events", {"type": "LIKE", "actor_name": "Idem"}),
])
async def test_consumer_skips_redelivered_event(ctx, url, body):
    c, _ = ctx
    h = {"X-Internal-Key": _internal_key()}
    event = body | {"event_id": str(uuid.uuid4()), "post_id": str(uuid.uuid4()),
                    "actor_id": str(uuid.uuid4()), "recipient_id": str(uuid.uuid4())}
    first = await c.post(url, json=event, headers=h)
    again = await c.post(url, json=event, headers=h)
    assert first.status_code == again.status_code == 200, again.text
    assert first.json()["status"] != "duplicate"
    assert again.json()["status"] == "duplicate"
