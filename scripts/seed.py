"""Nạp dữ liệu mẫu qua API Gateway (cần stack đang chạy, MOCK_OTP=1234): python scripts/seed.py
Chạy lại được: người dùng đã có thì đăng nhập, bài mới được thêm tiếp. Mật khẩu mọi tài khoản mẫu: Demo1234."""
import os
import random
import sys
import time

import httpx

sys.stdout.reconfigure(encoding="utf-8")
GW = os.getenv("GATEWAY_URL", "http://localhost:8080")
PW = "Demo1234"
USERS = [("mai", "Nguyễn Thị Mai", "Thích cà phê và sách cũ ☕"), ("minh", "Trần Quang Minh", "Dev, mê chạy bộ buổi sáng"),
         ("lan", "Lê Ngọc Lan", "Ảnh phố và những chuyến đi"), ("hung", "Phạm Văn Hùng", "Bóng đá, bóng đá và bóng đá"),
         ("thu", "Võ Anh Thu", "Nấu ăn cuối tuần"), ("khoa", "Đặng Đăng Khoa", "Sinh viên CNTT, đang học microservices")]
def img(name, n=1):  # ảnh ngẫu nhiên nhưng cố định theo tên (picsum.photos, cần Internet khi xem)
    return [{"type": "IMAGE", "url": f"https://picsum.photos/seed/{name}{i}/600/800"} for i in range(n)]


VIDEOS = ["https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
          "https://www.w3schools.com/html/mov_bbb.mp4"]
vid = lambda i: [{"type": "VIDEO", "url": VIDEOS[i]}]  # noqa: E731
# (nội dung, media)
POSTS = [
    ("Buổi sáng uống cà phê muối ở Sài Gòn thật dễ chịu #caphe #saigon", img("caphe")),
    ("Vừa đọc xong 'Nhà giả kim', mỗi lần đọc lại thấy một ý mới #docsach", img("sach", 2)),
    ("Sáng nay chạy 5km quanh hồ, trời mát lắm #chaybo #suckhoe", vid(0)),
    ("Cuối tuần này ai đi chợ Bến Thành ăn ốc không? #saigon #amthuc", img("benthanh", 2)),
    ("Học xong bài RabbitMQ, event-driven hay hơn mình nghĩ #microservices #hoclaptrinh", []),
    ("Thử làm bánh flan lần đầu, hơi cháy nhưng vẫn ngon #nauan #amthuc", img("flan", 3)),
    ("Trận tối qua hay quá, không ngủ nổi #bongda", vid(1)),
    ("Chụp được góc phố nhỏ ở Đà Lạt lúc sương sớm #dalat #dulich", img("dalat", 4)),
    ("Docker Compose chạy một lệnh là lên cả hệ thống, thích thật #microservices #docker", []),
    ("Mưa Sài Gòn chiều nay, ngồi quán cà phê nghe nhạc #caphe #saigon", img("mua")),
    ("Mẹo nhỏ: viết test concurrency sớm đỡ khổ về sau #hoclaptrinh #testing", []),
    ("Kế hoạch cuối tuần: đọc sách và nấu một nồi phở #docsach #nauan", img("pho", 2)),
]
REPLIES = ["Đồng ý luôn!", "Cho mình xin địa chỉ với", "Hay quá bạn ơi", "Mình cũng thế 😄", "Cảm ơn bạn đã chia sẻ"]
random.seed(7)
c = httpx.Client(base_url=GW, timeout=30)


def call(method, path, token=None, **kw):
    time.sleep(0.07)  # Gateway giới hạn 20 request/giây
    r = c.request(method, path, headers={"Authorization": f"Bearer {token}"} if token else None, **kw)
    return r


def user_token(username, name, bio):
    email = f"{username}@example.com"
    r = call("POST", "/api/auth/auth/register", json={"email": email, "username": username, "display_name": name, "password": PW})
    if r.status_code == 201:
        t = call("POST", "/api/auth/auth/verify-email", json={"email": email, "code": "1234"}).json()["access_token"]
        call("PATCH", "/api/auth/users/me", t, json={"bio": bio})
        return t
    return call("POST", "/api/auth/auth/login", json={"email": email, "password": PW}).json()["access_token"]


tokens = {u: user_token(u, n, b) for u, n, b in USERS}
names = list(tokens)

# Mỗi người theo dõi 3-4 người khác
for u in names:
    for v in random.sample([x for x in names if x != u], random.randint(3, 4)):
        call("POST", f"/api/auth/users/{v}/follow", tokens[u])

# Bài viết: chia đều cho mọi người
posts = []
for i, (text, media) in enumerate(POSTS):
    author = names[i % len(names)]
    r = call("POST", "/api/post/posts", tokens[author], json={"content": text, "media": media})
    if r.status_code == 201:
        posts.append((r.json()["id"], author))

# Thích, đăng lại, trả lời
for pid, author in posts:
    others = [u for u in names if u != author]
    for u in random.sample(others, random.randint(1, 4)):
        call("POST", f"/api/post/posts/{pid}/like", tokens[u])
    for u in random.sample(others, random.randint(0, 2)):
        call("POST", f"/api/post/posts/{pid}/repost", tokens[u])
    for u in random.sample(others, random.randint(0, 2)):
        call("POST", f"/api/post/posts/{pid}/replies", tokens[u], json={"content": random.choice(REPLIES)})

# Một báo cáo để trang quản trị có dữ liệu
if posts:
    pid, author = posts[-1]
    reporter = next(u for u in names if u != author)
    call("POST", f"/api/post/posts/{pid}/report", tokens[reporter], json={"reason": "SPAM"})

print(f"Xong: {len(names)} người dùng, {len(posts)} bài mới. Đăng nhập bằng <username>@example.com / {PW}, ví dụ mai@example.com")
