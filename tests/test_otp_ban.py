"""Test OTP, khóa đăng nhập, khóa/mở khóa tài khoản. Chạy trên stack đang chạy (xem test_concurrency.py).
Giả định MOCK_OTP=1234 như docker-compose mặc định."""
import uuid

from test_concurrency import AUTH, ctx, _new_user  # noqa: F401  (ctx là fixture)


def _h(token):
    return {"Authorization": f"Bearer {token}"}


async def _register(c):
    n = uuid.uuid4().hex[:10]
    email = f"otp.{n}@example.com"
    r = await c.post(f"{AUTH}/auth/register", json={
        "email": email, "username": f"otp_{n}", "display_name": "Otp", "password": "Demo1234"})
    assert r.status_code == 201, r.text
    return email


async def _user_id(c, token):
    return (await c.get(f"{AUTH}/auth/me", headers=_h(token))).json()["id"]


# ---------- OTP ----------

async def test_unverified_cannot_login(ctx):
    c, _ = ctx
    email = await _register(c)
    r = await c.post(f"{AUTH}/auth/login", json={"email": email, "password": "Demo1234"})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "EMAIL_NOT_VERIFIED"


async def test_otp_correct_logs_in_and_cannot_be_reused(ctx):
    c, _ = ctx
    email = await _register(c)
    r = await c.post(f"{AUTH}/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 200 and r.json()["access_token"]
    r = await c.post(f"{AUTH}/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 400  # tài khoản đã ACTIVE, mã đã dùng


async def test_otp_wrong_code_rejected(ctx):
    c, _ = ctx
    email = await _register(c)
    r = await c.post(f"{AUTH}/auth/verify-email", json={"email": email, "code": "0000"})
    assert r.status_code == 400 and r.json()["detail"]["code"] == "INVALID_OTP"


async def test_otp_burned_after_5_wrong_tries(ctx):
    c, _ = ctx
    email = await _register(c)
    for _ in range(5):
        await c.post(f"{AUTH}/auth/verify-email", json={"email": email, "code": "0000"})
    r = await c.post(f"{AUTH}/auth/verify-email", json={"email": email, "code": "1234"})
    assert r.status_code == 400  # mã đúng cũng bị hủy, phải gửi lại


async def test_resend_otp_rate_limited(ctx):
    c, _ = ctx
    email = await _register(c)
    r = await c.post(f"{AUTH}/auth/resend-otp", json={"email": email})
    assert r.status_code == 429 and r.json()["detail"]["code"] == "OTP_TOO_SOON"  # vừa đăng ký xong


# ---------- Khóa đăng nhập sau 5 lần sai ----------

async def test_login_locked_after_5_failures(ctx):
    c, _ = ctx
    _, email = await _new_user(c)
    bad = {"email": email, "password": "Sai12345"}
    for _ in range(5):
        r = await c.post(f"{AUTH}/auth/login", json=bad)
        assert r.status_code == 401
    r = await c.post(f"{AUTH}/auth/login", json={"email": email, "password": "Demo1234"})
    assert r.status_code == 429 and r.json()["detail"]["code"] == "LOGIN_LOCKED"  # đúng mật khẩu vẫn bị khóa


# ---------- Khóa / mở khóa tài khoản ----------

async def test_ban_then_unban(ctx):
    c, admin = ctx
    token, email = await _new_user(c)
    uid = await _user_id(c, token)
    r = await c.post(f"{AUTH}/admin/users/{uid}/ban", headers=_h(admin),
                     json={"type": "TEMPORARY", "duration_days": 7, "reason": "Test"})
    assert r.status_code == 200 and r.json()["status"] == "BANNED"

    login = await c.post(f"{AUTH}/auth/login", json={"email": email, "password": "Demo1234"})
    assert login.status_code == 403 and login.json()["detail"]["code"] == "ACCOUNT_BANNED"
    assert login.json()["detail"]["reason"] == "Test"

    r = await c.post(f"{AUTH}/admin/users/{uid}/ban", headers=_h(admin),
                     json={"type": "PERMANENT", "reason": "Lần 2"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "ALREADY_BANNED"

    r = await c.post(f"{AUTH}/admin/users/{uid}/unban", headers=_h(admin), json={"reason": "Nhầm"})
    assert r.status_code == 200 and r.json()["status"] == "ACTIVE"
    assert (await c.post(f"{AUTH}/auth/login", json={"email": email, "password": "Demo1234"})).status_code == 200

    r = await c.post(f"{AUTH}/admin/users/{uid}/unban", headers=_h(admin), json={"reason": "Lại"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "NOT_BANNED"


async def test_ban_revokes_existing_session(ctx):
    c, admin = ctx
    token, email = await _new_user(c)
    login = (await c.post(f"{AUTH}/auth/login", json={"email": email, "password": "Demo1234"})).json()
    uid = await _user_id(c, token)
    await c.post(f"{AUTH}/admin/users/{uid}/ban", headers=_h(admin), json={"type": "PERMANENT", "reason": "Test"})
    r = await c.post(f"{AUTH}/auth/refresh", json={"refresh_token": login["refresh_token"]})
    assert r.status_code == 401  # BR-AD1-04: phiên cũ bị thu hồi


async def test_cannot_ban_admin_and_normal_user_forbidden(ctx):
    c, admin = ctx
    admin_id = await _user_id(c, admin)
    r = await c.post(f"{AUTH}/admin/users/{admin_id}/ban", headers=_h(admin), json={"type": "PERMANENT", "reason": "x"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "CANNOT_BAN_ADMIN"

    token, _ = await _new_user(c)
    r = await c.post(f"{AUTH}/admin/users/{admin_id}/ban", headers=_h(token), json={"type": "PERMANENT", "reason": "x"})
    assert r.status_code == 403
