"""Demo trực tiếp hai tình huống concurrency, in kết quả dễ đọc (cần stack đang chạy):

    python scripts/demo_concurrency.py            # chạy cả hai tình huống
    python scripts/demo_concurrency.py 1          # chỉ tình huống 1 (hoặc 2)

Tình huống 1: nhiều admin bấm "Xóa" cùng MỘT bài cùng lúc -> chỉ một yêu cầu thành công, vi phạm chỉ tính 1 lần.
Tình huống 2: admin xóa đồng thời 3 bài của cùng một người -> đếm đủ 1, 2, 3 vi phạm và tự khóa 7 ngày đúng 1 lần.

Mọi yêu cầu đi qua API Gateway. Sau khi gửi, script hỏi lại Auth Service (database khác) để chứng minh hai bên không lệch.
Không cần MOCK_OTP: tài khoản demo dùng email @example.com nên mã OTP luôn nằm trong log của auth-service.
"""
import asyncio
import os
import re
import shutil
import subprocess
import sys
import uuid

import httpx

sys.stdout.reconfigure(encoding="utf-8")
GW = os.getenv("GATEWAY_URL", "http://localhost:8080")
ADMIN = {"email": os.getenv("ADMIN_EMAIL", "admin@example.com"), "password": os.getenv("ADMIN_PASSWORD", "Admin@1234")}
PW = "Demo1234"
GREEN, RED, BOLD, DIM, END = "\033[32m", "\033[31m", "\033[1m", "\033[2m", "\033[0m"


def title(text):
    print(f"\n{BOLD}{'=' * 70}\n{text}\n{'=' * 70}{END}")


def verdict(ok: bool, text: str) -> bool:
    print(f"  {GREEN + '✔ ĐÚNG' if ok else RED + '✘ SAI'}{END}  {text}")
    return ok


DOCKER = shutil.which("docker") or next(
    (p for p in [r"C:\Program Files\Docker\Docker\resources\bin\docker.exe"] if os.path.exists(p)), None)


async def otp_from_logs(email: str) -> str:
    """Lấy mã OTP mới nhất gửi tới email này từ log của auth-service; không có docker thì hỏi người chạy."""
    if not DOCKER:
        return input(f"  Nhập mã OTP của {email} (docker compose logs auth-service | grep {email}): ").strip()
    for _ in range(10):
        out = subprocess.run([DOCKER, "compose", "logs", "--since", "2m", "auth-service"],
                             capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
        codes = re.findall(rf"\[EMAIL -> {re.escape(email)}\].*?Mã của bạn là (\d+)", out)
        if codes:
            return codes[-1]
        await asyncio.sleep(0.5)  # log có thể chưa ghi xong
    sys.exit(f"Không tìm thấy mã OTP của {email} trong log auth-service (docker compose logs auth-service)")


async def login(c, creds) -> str:
    r = await c.post("/api/auth/auth/login", json=creds)
    if r.status_code != 200:
        sys.exit(f"Đăng nhập {creds['email']} thất bại: {r.status_code} {r.text}")
    return r.json()["access_token"]


async def new_user(c) -> tuple[str, str, str]:
    n = uuid.uuid4().hex[:8]
    email, username = f"demo.{n}@example.com", f"demo_{n}"
    r = await c.post("/api/auth/auth/register", json={
        "email": email, "username": username, "display_name": f"Demo {n}", "password": PW})
    if r.status_code != 201:
        sys.exit(f"Đăng ký thất bại: {r.status_code} {r.text}")
    r = await c.post("/api/auth/auth/verify-email", json={"email": email, "code": await otp_from_logs(email)})
    if r.status_code != 200:
        sys.exit(f"Xác minh OTP thất bại: {r.status_code} {r.text}")
    return username, email, r.json()["access_token"]


async def new_post(c, token, text) -> str:
    r = await c.post("/api/post/posts", json={"content": text}, headers={"Authorization": f"Bearer {token}"})
    if r.status_code != 201:
        sys.exit(f"Đăng bài thất bại: {r.status_code} {r.text}")
    return r.json()["id"]


def admin_delete(c, admin, post_id):
    return c.request("DELETE", f"/api/post/admin/posts/{post_id}", json={"reason": "SPAM"},
                     headers={"Authorization": f"Bearer {admin}"})


async def auth_view(c, admin, email) -> dict:
    """Trạng thái người dùng theo Auth Service (auth_db): số vi phạm 90 ngày, lần khóa hiện tại."""
    r = await c.get("/api/auth/admin/users", params={"q": email}, headers={"Authorization": f"Bearer {admin}"})
    return next(u for u in r.json()["items"] if u["email"] == email)


async def audit_count(c, admin, action, target_ids) -> int:
    r = await c.get("/api/auth/admin/audit-logs", params={"action": action, "days": 1},
                    headers={"Authorization": f"Bearer {admin}"})
    return sum(1 for x in r.json()["items"] if x["target_id"] in target_ids)


def show(i, r):
    body = r.json()
    if r.status_code == 200:
        extra = f"vi phạm 90 ngày = {body['author_violations_90d']}, tự khóa = {body['author_auto_banned']}"
    else:
        extra = body.get("detail", {}).get("code", r.text)
    print(f"  Yêu cầu {i}: {GREEN if r.status_code == 200 else DIM}{r.status_code}{END}  {extra}")


async def scenario_1(c, admin) -> bool:
    title("Tình huống 1: 5 admin cùng bấm Xóa MỘT bài trong cùng một thời điểm")
    username, email, token = await new_user(c)
    pid = await new_post(c, token, "Bài này sẽ bị 5 admin xóa cùng lúc")
    print(f"  Người dùng @{username} đăng bài {pid[:8]}…, gửi 5 yêu cầu DELETE song song\n")

    rs = await asyncio.gather(*[admin_delete(c, admin, pid) for _ in range(5)])
    for i, r in enumerate(rs, 1):
        show(i, r)

    print(f"\n  {DIM}Kiểm tra lại từ Auth Service (auth_db), không tin kết quả của Post Service:{END}")
    user = await auth_view(c, admin, email)
    logs = await audit_count(c, admin, "DELETE_POST", {pid})
    print(f"  violations_90d = {user['violations_90d']}, nhật ký DELETE_POST cho bài này = {logs} dòng\n")
    codes = sorted(r.status_code for r in rs)
    return all([
        verdict(codes == [200, 404, 404, 404, 404], f"chỉ 1 yêu cầu thành công, 4 yêu cầu còn lại nhận 404 ({codes})"),
        verdict(user["violations_90d"] == 1, "tác giả chỉ bị tính 1 vi phạm"),
        verdict(logs == 1, "nhật ký thao tác chỉ có 1 dòng DELETE_POST"),
    ])


async def scenario_2(c, admin) -> bool:
    title("Tình huống 2: admin xóa ĐỒNG THỜI 3 bài của cùng một người (ngưỡng tự khóa là 3 vi phạm)")
    username, email, token = await new_user(c)
    pids = [await new_post(c, token, f"Bài vi phạm số {i}") for i in (1, 2, 3)]
    print(f"  Người dùng @{username} có 3 bài, gửi 3 yêu cầu DELETE song song (mỗi bài một yêu cầu)\n")

    rs = await asyncio.gather(*[admin_delete(c, admin, p) for p in pids])
    for i, r in enumerate(rs, 1):
        show(i, r)

    print(f"\n  {DIM}Kiểm tra lại từ Auth Service (auth_db):{END}")
    user = await auth_view(c, admin, email)
    bans = await audit_count(c, admin, "BAN_USER", {user["id"]})
    ban = user["active_ban"]
    print(f"  violations_90d = {user['violations_90d']}, trạng thái = {user['status']}, "
          f"khóa đến = {ban['ends_at'] if ban else '—'}, nhật ký BAN_USER = {bans} dòng")
    login = await c.post("/api/auth/auth/login", json={"email": email, "password": PW})
    print(f"  Người dùng thử đăng nhập lại: {login.status_code} {login.json().get('detail', {}).get('code', '')}\n")

    ok200 = all(r.status_code == 200 for r in rs)
    counts = sorted(r.json()["author_violations_90d"] for r in rs) if ok200 else []
    autobans = sum(r.json()["author_auto_banned"] for r in rs) if ok200 else -1
    return all([
        verdict(ok200, "cả 3 yêu cầu đều thành công (3 bài khác nhau)"),
        verdict(counts == [1, 2, 3], f"số vi phạm được đếm tuần tự 1, 2, 3, không sót ({counts})"),
        verdict(autobans == 1 and bans == 1, f"tự khóa đúng 1 lần (API: {autobans}, nhật ký: {bans})"),
        verdict(user["violations_90d"] == 3 and ban is not None, "Auth ghi nhận 3 vi phạm và lần khóa 7 ngày"),
        verdict(login.status_code != 200, "tài khoản không đăng nhập được nữa"),
    ])


async def main():
    which = sys.argv[1:] or ["1", "2"]
    async with httpx.AsyncClient(base_url=GW, timeout=30) as c:
        try:
            admin = await login(c, ADMIN)
        except httpx.HTTPError:
            sys.exit(f"Không kết nối được Gateway {GW}. Chạy `docker compose up -d` trước.")
        results = []
        if "1" in which:
            results.append(await scenario_1(c, admin))
        if "2" in which:
            results.append(await scenario_2(c, admin))
    title(f"{GREEN}TẤT CẢ ĐÚNG{END}" if all(results) else f"{RED}CÓ KIỂM TRA SAI{END}")
    print("  Cơ chế: Post khóa dòng bài bằng SELECT … FOR UPDATE; Auth khóa dòng người dùng khi đếm vi phạm,")
    print("  nên các yêu cầu cùng lúc được xếp hàng. Xem docs/architecture.md mục 2 và 7.")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    asyncio.run(main())
