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
# Ảnh minh họa khớp nội dung bài (Wikimedia Commons, giấy phép mở; cần Internet khi xem)
CAPHE = [
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c1/Vietnamese_Iced_Coffee_Ba_Chi_Canteen.jpg/500px-Vietnamese_Iced_Coffee_Ba_Chi_Canteen.jpg",
]
SACH = [
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a4/Reading_Books_by_a_teenage_girl.jpg/500px-Reading_Books_by_a_teenage_girl.jpg",
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Jean_Baptiste_Camille_Corot_-_Interrupted_Reading_-_1922.410_-_Art_Institute_of_Chicago.jpg/500px-Jean_Baptiste_Camille_Corot_-_Interrupted_Reading_-_1922.410_-_Art_Institute_of_Chicago.jpg",
]
BENTHANH = [
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/30/Ben_Thanh_Market%2C_Saigon_%2816099297403%29.jpg/500px-Ben_Thanh_Market%2C_Saigon_%2816099297403%29.jpg",
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/BEN_THANH_MARKET_SAIGON_VIETNAM_JAN_2012_%286966716295%29.jpg/500px-BEN_THANH_MARKET_SAIGON_VIETNAM_JAN_2012_%286966716295%29.jpg",
]
FLAN = [
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Homemade_Flan.jpg/500px-Homemade_Flan.jpg",
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Flan-04926.jpg/500px-Flan-04926.jpg",
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c2/Cr%C3%A8me_Caramel_%28Caramel_Custard%29.jpg/500px-Cr%C3%A8me_Caramel_%28Caramel_Custard%29.jpg",
]
QUAN = [
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/MagazinePerksbackPatioLightRainJuly08.jpg/500px-MagazinePerksbackPatioLightRainJuly08.jpg",
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/118_Piotrkowska_St._-_Surindustrialle_1.jpg/500px-118_Piotrkowska_St._-_Surindustrialle_1.jpg",
]
MUA = [
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/25/Wells-next-the-Sea%2C_view_through_a_rainy_window_-_geograph.org.uk_-_1605323.jpg/500px-Wells-next-the-Sea%2C_view_through_a_rainy_window_-_geograph.org.uk_-_1605323.jpg",
]
PHO = [
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Pho_Vietnamese_noodle_soup_in_Ho_Chi_Minh_City%2C_Vietnam.jpg/500px-Pho_Vietnamese_noodle_soup_in_Ho_Chi_Minh_City%2C_Vietnam.jpg",
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2b/Vietnamese_noodle_soup_with_3_Mushrooms_-_Pho%2C_Brighton_2026-08-14.jpg/500px-Vietnamese_noodle_soup_with_3_Mushrooms_-_Pho%2C_Brighton_2026-08-14.jpg",
]
VIDEOS = ["https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",  # hoa
          "https://www.w3schools.com/html/mov_bbb.mp4"]  # phim hoạt hình Big Buck Bunny


def img(urls):
    return [{"type": "IMAGE", "url": x} for x in urls]


def vid(i):
    return [{"type": "VIDEO", "url": VIDEOS[i]}]


# (nội dung, media) — ảnh/video phải khớp với nội dung
POSTS = [
    ("Buổi sáng uống cà phê phin ở Sài Gòn thật dễ chịu #caphe #saigon", img(CAPHE)),
    ("Vừa đọc xong 'Nhà giả kim', mỗi lần đọc lại thấy một ý mới #docsach", img(SACH)),
    ("Hoa nở rộ trong vườn sáng nay, quay vội một đoạn cho vui #hoa #thiennhien", vid(0)),
    ("Cuối tuần này ai đi dạo chợ Bến Thành không? #saigon #dulich", img(BENTHANH)),
    ("Học xong bài RabbitMQ, event-driven hay hơn mình nghĩ #microservices #hoclaptrinh", []),
    ("Thử làm bánh flan lần đầu, hơi cháy nhưng vẫn ngon #nauan #amthuc", img(FLAN)),
    ("Xem lại phim hoạt hình Big Buck Bunny, vẫn buồn cười như xưa #phim #hoathinh", vid(1)),
    ("Góc quán cà phê nhỏ trong con hẻm, cây xanh và tường cũ rất có hồn #caphe #dulich", img(QUAN)),
    ("Docker Compose chạy một lệnh là lên cả hệ thống, thích thật #microservices #docker", []),
    ("Mưa chiều nay, nhìn qua ô cửa sổ thấy trời xám xịt #mua #caphe", img(MUA)),
    ("Mẹo nhỏ: viết test concurrency sớm đỡ khổ về sau #hoclaptrinh #testing", []),
    ("Kế hoạch cuối tuần: đọc sách và nấu một nồi phở #docsach #nauan", img(PHO)),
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
