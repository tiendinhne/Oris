# Oris

Mạng xã hội dạng bài viết ngắn (giống Threads / X) xây dựng theo kiến trúc **microservices** – đồ án môn Kiến trúc hướng dịch vụ (SOA).

Người dùng đăng bài, trả lời, thích, đăng lại, theo dõi nhau, tìm theo hashtag và nhận thông báo thời gian thực.
Quản trị viên kiểm duyệt bài viết, xử lý báo cáo vi phạm và khóa tài khoản.

![Kiến trúc](docs/images/architecture-overview.png)

## Tính năng

- **Tài khoản:** đăng ký, xác minh email bằng OTP, đăng nhập JWT (access + refresh token), quên mật khẩu, quản lý phiên đăng nhập
- **Bài viết:** ảnh / video, GIF, emoji, nhắc tên `@`, hashtag, bình chọn, trích dẫn, giới hạn người xem / người trả lời, sửa trong 15 phút
- **Tương tác:** trả lời, thích, đăng lại, lưu bài, theo dõi, chặn, báo cáo
- **Bảng tin:** Theo dõi / Khám phá, ẩn bài hoặc ẩn người
- **Tìm kiếm:** bài viết, người dùng, hashtag thịnh hành
- **Thông báo:** thời gian thực qua SSE, cài đặt theo loại và phạm vi
- **Quản trị:** quản lý người dùng, bài viết, báo cáo vi phạm, nhật ký thao tác; đủ 3 vi phạm trong 90 ngày thì tự khóa 7 ngày

## Kiến trúc

| Service | Stack | Cổng | Database |
|---|---|---|---|
| `auth-service` | FastAPI | 8001 | `auth_db` |
| `post-service` | FastAPI | 8002 | `post_db` |
| `notification-service` | NestJS | 8003 | `notification_db` |
| `feed-service` | NestJS | 8004 | `feed_db` |
| `search-service` | FastAPI | 8005 | `search_db` |
| `gateway` | nginx | 8080 | – |
| `user-web` / `admin-web` | React + Vite | 5174 / 5173 | – |

- Mỗi service một database PostgreSQL riêng, tài khoản DB của service này không đọc được database của service khác.
- Trình duyệt chỉ gọi qua API Gateway: `http://localhost:8080/api/<auth|post|feed|notification|search>/...`.
- Các service giao tiếp bằng REST (đồng bộ) và sự kiện RabbitMQ qua exchange `oris.events` (bất đồng bộ).
- Có xử lý concurrency (`SELECT … FOR UPDATE`), idempotency (header `Idempotency-Key`) và truy vết request bằng `X-Request-ID`.

**Tech stack:** Python (FastAPI, SQLAlchemy, Alembic) · TypeScript (NestJS, TypeORM) · React 18 · PostgreSQL 16 · RabbitMQ · nginx · Docker Compose

## Bắt đầu nhanh

Yêu cầu: **Docker** và **Docker Compose**.

```bash
git clone https://github.com/tiendinhne/Oris.git && cd Oris
cp .env.example .env        # đổi các mật khẩu trong .env
docker compose up --build
```

Khi các container đã chạy:

| | |
|---|---|
| Trang người dùng | http://localhost:5174 |
| Trang quản trị | http://localhost:5173 – `admin@example.com` / `Admin@1234` |
| API Gateway | http://localhost:8080 |
| Swagger | http://localhost:8001/docs … http://localhost:8005/docs |
| RabbitMQ | http://localhost:15672 – `oris` / `oris_mq_pass` |

Nạp dữ liệu mẫu (stack phải chạy với `MOCK_OTP=1234` trong `.env`, mật khẩu tài khoản mẫu là `Demo1234`):

```bash
pip install httpx
python scripts/seed.py
```

## Cấu hình

Xem đầy đủ trong [`.env.example`](.env.example). Các biến chính:

| Biến | Ý nghĩa |
|---|---|
| `*_DB_PASSWORD` | Mật khẩu DB của từng service |
| `JWT_SECRET` | Khóa ký JWT, dùng chung cho mọi service, tối thiểu 32 ký tự |
| `INTERNAL_API_KEY` | Khóa cho lời gọi nội bộ giữa các service |
| `SMTP_*` / `BREVO_API_KEY` / `EMAIL_WEBHOOK_URL` | Gửi email OTP. Không cấu hình thì mã chỉ có trong log: `docker compose logs auth-service` |
| `MOCK_OTP` | Để trống khi chạy thật; đặt `1234` khi chạy test / seed |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Tài khoản admin tạo tự động khi khởi động |
| `VITE_GIPHY_API_KEY` | (Tùy chọn) bật chọn GIF |

## Kiểm thử

```bash
pip install -r tests/requirements.txt
pytest -v                          # test tích hợp / E2E, stack đang chạy với MOCK_OTP=1234

cd user-web && npm test            # test giao diện (Vitest), tương tự cho admin-web
```

CI (GitHub Actions) chạy cả hai mỗi lần push.

## Lưu ý

- Script tạo database (`db/init/`) chỉ chạy **lần đầu**. Đổi mật khẩu DB trong `.env` thì phải tạo lại volume:
  `docker compose down -v && docker compose up --build`. Lệnh này **xóa toàn bộ dữ liệu**.
- Service Node báo `Cannot find module ...` sau khi pull: chạy `docker compose up -d --build -V`.
- Mã nguồn được mount vào container, sửa code là service tự nạp lại.
- Đổi model Python thì sinh migration mới:
  ```bash
  docker compose exec auth-service alembic revision --autogenerate -m "mo ta"
  docker compose exec auth-service alembic upgrade head
  ```
- Theo dõi một request qua nhiều service: `docker compose logs | grep rid=<X-Request-ID>`.
- Lỗi API luôn có dạng `{"detail": {"code": "...", "message": "..."}}`.

## Cấu trúc thư mục

```
├── auth-service/           # tài khoản, xác thực, theo dõi / chặn, khóa tài khoản
├── post-service/           # bài viết, tương tác, media, báo cáo, kiểm duyệt
├── notification-service/   # thông báo, SSE
├── feed-service/           # bảng tin
├── search-service/         # tìm kiếm, hashtag thịnh hành
├── gateway/                # API Gateway nginx
├── user-web/               # giao diện người dùng
├── admin-web/              # giao diện quản trị
├── db/init/                # tạo database và tài khoản DB
├── tests/                  # pytest tích hợp / E2E
├── scripts/seed.py         # dữ liệu mẫu
├── deploy/, render.yaml    # cấu hình triển khai (Render, Vercel)
└── docs/                   # API, database, ERD, sơ đồ
```

## Tài liệu

- [Danh sách API](docs/api_endpoint.md)
- [Thiết kế cơ sở dữ liệu](docs/database.md) và [ERD](docs/erd/)
- [Sơ đồ kiến trúc và luồng nghiệp vụ](docs/images/)
