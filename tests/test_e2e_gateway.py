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


async def _signup(gw, prefix):
    """Đăng ký + xác thực email bằng OTP giả; auth-service chưa bật MOCK_OTP thì bỏ qua test thay vì báo lỗi khó hiểu."""
    n = uuid.uuid4().hex[:10]
    email = f"{prefix}.{n}@example.com"
    r = await gw.post("/api/auth/auth/register", json={
        "email": email, "username": f"{prefix}_{n}", "display_name": prefix, "password": "Demo1234"})
    assert r.status_code == 201, r.text
    r = await gw.post("/api/auth/auth/verify-email", json={"email": email, "code": "1234"})
    if r.status_code != 200:
        pytest.skip("Cần MOCK_OTP=1234: docker compose -f docker-compose.yml -f docker-compose.test.yml up -d auth-service")
    return n, {"Authorization": f"Bearer {r.json()['access_token']}"}


async def test_user_journey_through_gateway(gw):
    n, h = await _signup(gw, "e2e")

    r = await gw.post("/api/post/posts", json={"content": f"Bài E2E {n} #e2e"}, headers=h)
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    r = await gw.get(f"/api/post/posts/{pid}", headers=h)
    assert r.status_code == 200 and r.json()["content"].startswith("Bài E2E")

    r = await gw.get("/api/feed/feed", headers=h)  # Feed gọi ngược Post, đi qua nhiều service
    assert r.status_code == 200, r.text


async def test_bookmark_save_list_unsave(gw):
    n, h = await _signup(gw, "bm")
    pid = (await gw.post("/api/post/posts", json={"content": f"Lưu {n}"}, headers=h)).json()["id"]

    r = await gw.post(f"/api/post/posts/{pid}/bookmark", headers=h)
    assert r.status_code == 200 and r.json()["bookmarked_by_me"] is True
    await gw.post(f"/api/post/posts/{pid}/bookmark", headers=h)  # lưu lại lần nữa vẫn ổn
    items = (await gw.get("/api/post/posts/bookmarks", headers=h)).json()["items"]
    assert [i["id"] for i in items] == [pid]

    pid2 = (await gw.post("/api/post/posts", json={"content": f"Lưu sau {n}"}, headers=h)).json()["id"]
    await gw.post(f"/api/post/posts/{pid2}/bookmark", headers=h)
    await gw.post(f"/api/post/posts/{pid}/bookmark", headers=h)  # lưu lại bài cũ không đổi thứ tự: bài lưu sau cùng vẫn trên đầu
    items = (await gw.get("/api/post/posts/bookmarks", headers=h)).json()["items"]
    assert [i["id"] for i in items] == [pid2, pid]  # bài lưu sau lên trước dù đăng sau bài kia
    await gw.delete(f"/api/post/posts/{pid2}/bookmark", headers=h)

    r = await gw.delete(f"/api/post/posts/{pid}/bookmark", headers=h)
    assert r.json()["bookmarked_by_me"] is False
    assert (await gw.get("/api/post/posts/bookmarks", headers=h)).json()["items"] == []


async def test_pin_post_goes_first_on_profile(gw):
    n, h = await _signup(gw, "pin")
    old = (await gw.post("/api/post/posts", json={"content": f"Cũ {n}"}, headers=h)).json()["id"]
    new = (await gw.post("/api/post/posts", json={"content": f"Mới {n}"}, headers=h)).json()["id"]
    ids = lambda r: [i["id"] for i in r.json()["items"]]  # noqa: E731

    assert (await gw.post(f"/api/post/posts/{old}/pin", headers=h)).json()["pinned"] is True
    r = await gw.get(f"/api/post/posts/by-user/pin_{n}", headers=h)
    assert ids(r) == [old, new]  # bài ghim lên đầu dù đăng trước
    await gw.post(f"/api/post/posts/{new}/pin", headers=h)  # ghim bài khác thì gỡ ghim bài cũ
    assert ids(await gw.get(f"/api/post/posts/by-user/pin_{n}", headers=h)) == [new, old]
    assert (await gw.delete(f"/api/post/posts/{new}/pin", headers=h)).json()["pinned"] is False
    assert ids(await gw.get(f"/api/post/posts/by-user/pin_{n}", headers=h)) == [new, old]

    _, other = await _signup(gw, "pin2")  # người khác không ghim được bài của mình
    assert (await gw.post(f"/api/post/posts/{new}/pin", headers=other)).status_code == 403
    reply = (await gw.post(f"/api/post/posts/{new}/replies", json={"content": "r"}, headers=h)).json()["id"]
    assert (await gw.post(f"/api/post/posts/{reply}/pin", headers=h)).status_code == 403  # chỉ ghim bài gốc


async def test_follow_suggestions(gw):
    na, a = await _signup(gw, "sa")
    nb, b = await _signup(gw, "sb")
    nc, c = await _signup(gw, "sc")
    await gw.post(f"/api/auth/users/sb_{nb}/follow", headers=a)  # A theo dõi B
    await gw.post(f"/api/auth/users/sc_{nc}/follow", headers=b)  # B theo dõi C -> C là bạn của bạn A

    r = await gw.get("/api/auth/users/me/suggestions", params={"limit": 20}, headers=a)
    assert r.status_code == 200, r.text
    got = {u["username"]: u for u in r.json()}
    assert f"sa_{na}" not in got and f"sb_{nb}" not in got  # không gợi ý mình và người đã theo dõi
    assert got[f"sc_{nc}"]["mutual_count"] == 1
    assert got[f"sc_{nc}"]["followed_by"] == f"sb_{nb}"
    top = (await gw.get("/api/auth/users/me/suggestions", params={"limit": 1}, headers=a)).json()
    assert top[0]["username"] == f"sc_{nc}"  # nhiều người chung đứng đầu

    await gw.post(f"/api/auth/users/sc_{nc}/block", headers=a)  # chặn thì không gợi ý nữa
    got = {u["username"] for u in (await gw.get("/api/auth/users/me/suggestions", params={"limit": 20}, headers=a)).json()}
    assert f"sc_{nc}" not in got


async def test_avatar_upload_set_and_clear(gw):
    n, h = await _signup(gw, "av")
    png = b"\x89PNG\r\n\x1a\n" + bytes(32)
    up = await gw.post("/api/post/media", files={"file": ("a.png", png, "image/png")}, headers=h)
    assert up.status_code == 201, up.text
    url = up.json()["url"]

    assert (await gw.patch("/api/auth/users/me", json={"avatar_url": "javascript:alert(1)"}, headers=h)).status_code == 422
    r = await gw.patch("/api/auth/users/me", json={"avatar_url": url}, headers=h)
    assert r.status_code == 200 and r.json()["avatar_url"] == url
    assert (await gw.get("/api/auth/auth/me", headers=h)).json()["avatar_url"] == url
    pid = (await gw.post("/api/post/posts", json={"content": f"Ảnh {n}"}, headers=h)).json()["id"]
    assert (await gw.get(f"/api/post/posts/{pid}", headers=h)).json()["author"]["avatar_url"] == url  # bài viết mang theo ảnh

    r = await gw.patch("/api/auth/users/me", json={"avatar_url": ""}, headers=h)  # chuỗi rỗng = xóa ảnh
    assert r.json()["avatar_url"] is None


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
    n, h = await _signup(gw, "mq")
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
    _, h = await _signup(gw, "media")
    bad = await gw.post("/api/post/posts", headers=h, json={"media": [{"type": "IMAGE", "url": "javascript:alert(1)"}]})
    assert bad.status_code == 422
    ok = await gw.post("/api/post/posts", headers=h, json={
        "content": "Có ảnh", "visibility": "PRIVATE", "reply_permission": "OFF",
        "media": [{"type": "IMAGE", "url": "https://example.com/a.jpg"}]})
    assert ok.status_code == 201, ok.text
    body = ok.json()
    assert body["media"] == [{"type": "IMAGE", "url": "https://example.com/a.jpg"}]
    assert body["visibility"] == "PRIVATE" and body["reply_permission"] == "OFF"


async def test_quote_post(gw):
    na, a = await _signup(gw, "qa")
    nb, b = await _signup(gw, "qb")
    pid = (await gw.post("/api/post/posts", json={"content": f"Bai goc {na}"}, headers=a)).json()["id"]

    r = await gw.post("/api/post/posts", json={"content": "Y kien cua B", "quote_of": pid}, headers=b)
    assert r.status_code == 201, r.text
    q = r.json()
    assert q["quote"]["id"] == pid and q["quote"]["author"]["username"] == f"qa_{na}" and q["quote"]["content"].startswith("Bai goc")
    assert (await gw.get(f"/api/post/posts/{q['id']}", headers=a)).json()["quote"]["id"] == pid  # xem lại vẫn có khung trích dẫn

    # Trích dẫn không có nội dung thì dùng Đăng lại; không trích được bài không tồn tại
    assert (await gw.post("/api/post/posts", json={"quote_of": pid}, headers=b)).status_code == 422
    nope = "00000000-0000-0000-0000-000000000000"
    assert (await gw.post("/api/post/posts", json={"content": "x", "quote_of": nope}, headers=b)).status_code == 404

    await gw.delete(f"/api/post/posts/{pid}", headers=a)  # bài gốc bị xóa -> khung trích dẫn báo không khả dụng
    got = (await gw.get(f"/api/post/posts/{q['id']}", headers=b)).json()["quote"]
    assert got["unavailable"] is True and got["content"] is None


async def test_poll_vote_once(gw):
    n, h = await _signup(gw, "pl")
    _, other = await _signup(gw, "pl2")
    r = await gw.post("/api/post/posts", json={"content": f"Chon di {n}", "poll": {"options": ["Cafe", "Tra"], "duration_hours": 2}}, headers=h)
    assert r.status_code == 201, r.text
    post = r.json()
    poll = post["poll"]
    assert [o["text"] for o in poll["options"]] == ["Cafe", "Tra"] and poll["total_votes"] == 0 and poll["my_vote"] is None and not poll["closed"]

    cafe, tra = poll["options"][0]["id"], poll["options"][1]["id"]
    r = await gw.post(f"/api/post/posts/{post['id']}/vote", json={"option_id": cafe}, headers=other)
    assert r.status_code == 200 and r.json()["poll"]["my_vote"] == cafe and r.json()["poll"]["total_votes"] == 1
    r = await gw.post(f"/api/post/posts/{post['id']}/vote", json={"option_id": tra}, headers=other)
    assert r.status_code == 409  # mỗi người một lần, không đổi được
    await gw.post(f"/api/post/posts/{post['id']}/vote", json={"option_id": tra}, headers=h)
    got = (await gw.get(f"/api/post/posts/{post['id']}", headers=h)).json()["poll"]
    assert [o["votes"] for o in got["options"]] == [1, 1] and got["my_vote"] == tra

    bad = {"content": "x", "poll": {"options": ["Chi mot"]}}
    assert (await gw.post("/api/post/posts", json=bad, headers=h)).status_code == 422          # cần 2-4 lựa chọn
    dup = {"content": "x", "poll": {"options": ["A", "a"]}}
    assert (await gw.post("/api/post/posts", json=dup, headers=h)).status_code == 422          # không trùng nhau
    withmedia = {"content": "x", "poll": {"options": ["A", "B"]}, "media": [{"type": "IMAGE", "url": "https://example.com/a.jpg"}]}
    assert (await gw.post("/api/post/posts", json=withmedia, headers=h)).status_code == 422    # không kèm ảnh


async def test_sessions_list_and_revoke(gw):
    n, h = await _signup(gw, "ss")
    creds = {"email": f"ss.{n}@example.com", "password": "Demo1234"}
    phone = (await gw.post("/api/auth/auth/login", json=creds, headers={"User-Agent": "Mozilla/5.0 (iPhone) Safari"})).json()
    laptop = (await gw.post("/api/auth/auth/login", json=creds, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/120"})).json()
    ha = {"Authorization": "Bearer " + laptop["access_token"]}

    r = await gw.post("/api/auth/users/me/sessions", json={"refresh_token": laptop["refresh_token"]}, headers=ha)
    assert r.status_code == 200, r.text
    sessions = r.json()
    assert len(sessions) >= 3  # lần xác minh email + hai lần đăng nhập
    assert sum(s["current"] for s in sessions) == 1
    cur = next(s for s in sessions if s["current"])
    assert "Windows" in cur["user_agent"] and cur["ip"]
    iphone = next(s for s in sessions if s["user_agent"] and "iPhone" in s["user_agent"])

    assert (await gw.delete(f"/api/auth/users/me/sessions/{iphone['id']}", headers=ha)).status_code == 204
    assert (await gw.post("/api/auth/auth/refresh", json={"refresh_token": phone["refresh_token"]})).status_code == 401  # thiết bị bị đăng xuất
    assert (await gw.delete(f"/api/auth/users/me/sessions/{iphone['id']}", headers=ha)).status_code == 404

    assert (await gw.post("/api/auth/users/me/sessions/revoke-others", json={"refresh_token": laptop["refresh_token"]}, headers=ha)).status_code == 204
    left = (await gw.post("/api/auth/users/me/sessions", json={"refresh_token": laptop["refresh_token"]}, headers=ha)).json()
    assert len(left) == 1 and left[0]["current"] is True
    assert (await gw.post("/api/auth/auth/refresh", json={"refresh_token": laptop["refresh_token"]})).status_code == 200  # thiết bị này vẫn dùng được
