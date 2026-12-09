# Oris – mạng xã hội theo kiến trúc Microservices

Gồm PostgreSQL (mỗi service một database), RabbitMQ, API Gateway nginx (8080), 5 service (Auth 8001, Post 8002,
Notification 8003, Feed 8004, Search 8005) và hai giao diện React: quản trị (5173), người dùng (5174).

**Mở trang quản trị:** http://localhost:5173 → đăng nhập `admin@example.com` / `Admin@1234` (admin tự được tạo khi Auth khởi động).
**Mở trang người dùng:** http://localhost:5174.

**Demo hai tình huống concurrency:** `python scripts/demo_concurrency.py` (xem [mục Kiểm tra](#kiểm-tra)).

Sơ đồ kiến trúc: [docs/architecture.md](docs/architecture.md). Sự kiện đi qua RabbitMQ (giao diện quản lý http://localhost:15672, `oris` / `oris_mq_pass`). API Gateway: `http://localhost:8080/api/<auth|post|feed|notification|search>/...`; theo dõi một request: `docker compose logs | grep rid=<X-Request-ID>`.

## Chạy

```bash
cp .env.example .env          # rồi đổi mật khẩu trong .env
docker compose up --build
```

Sau khi pull mà service Node báo `Cannot find module ...` (thêm thư viện mới, ví dụ `amqplib`): Compose đang dùng lại volume
`node_modules` cũ, chạy `docker compose up -d --build -V` để tạo lại.

Deploy miễn phí lên Internet (Vercel + Render + Neon + CloudAMQP + Google Apps Script, không cần thẻ): [`docs/deploy-free.md`](docs/deploy-free.md).

## Dữ liệu và tài khoản admin

Bảng được tạo tự động khi service khởi động (`alembic upgrade head`). Database bắt đầu **trống**; chỉ có một tài khoản admin
`admin@example.com` / `Admin@1234`, tự tạo khi Auth khởi động (chạy lại không tạo trùng).
Đổi bằng biến `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` trong `docker-compose.yml`.

Người dùng thường tự đăng ký qua `POST /auth/register`. Mã OTP xác minh email là **6 số ngẫu nhiên gửi qua email**
(cần cấu hình `SMTP_*` trong `.env`; chạy pytest/seed thì đặt `MOCK_OTP=1234`). Liên kết đặt lại mật khẩu vẫn nằm trong log khi chưa cấu hình SMTP:
`docker compose logs auth-service` (tìm dòng `[EMAIL -> ...]`).
Dữ liệu nằm trong volume `pgdata`, chỉ mất khi chạy `docker compose down -v`.

## Đăng nhập và phân quyền admin

| API | Service | Mô tả |
|---|---|---|
| `POST /auth/login` | Auth | Đăng nhập bằng email + mật khẩu, trả access token (15 phút) và refresh token (7 ngày) |
| `POST /auth/refresh` | Auth | Đổi refresh token lấy access token mới |
| `POST /auth/logout` | Auth | Thu hồi phiên của thiết bị hiện tại |
| `GET /auth/me` | Auth | Thông tin người đang đăng nhập |
| `GET /admin/ping` | Auth, Post | Kiểm tra quyền admin |

Thử trên Swagger:
1. Mở http://localhost:8001/docs → `POST /auth/login` → *Try it out* với `admin@example.com` / `Admin@1234`.
2. Chép `access_token`, bấm nút **Authorize** ở góc trên, dán token vào.
3. Gọi `GET /admin/ping`. Dán cùng token vào http://localhost:8002/docs để thử bên Post.

Các tình huống nên thử khi demo: đăng ký một người dùng rồi gọi `/admin/ping` (403), khóa người đó bằng tài khoản admin và đăng nhập lại (trả lý do và thời hạn), sai mật khẩu 5 lần (tạm khóa 15 phút).

Lỗi luôn có dạng `{"detail": {"code": "...", "message": "..."}}`, frontend dựa vào `code` để xử lý.

`JWT_SECRET` phải giống nhau ở mọi service và nên dài từ 32 ký tự trở lên.

## API quản trị

Tất cả cần token admin. Lỗi luôn có dạng `{"detail": {"code", "message"}}`; lỗi dữ liệu (422) có thêm `fields`.

**Auth Service (cổng 8001)** – trang Quản lý người dùng và Nhật ký thao tác

| API | Mô tả | Rule |
|---|---|---|
| `GET /admin/users?status=&q=&cursor=` | Danh sách, lọc trạng thái, tìm email/username, kèm số vi phạm 90 ngày và lần khóa hiện tại | BR-AD1-02 |
| `GET /admin/users/{id}` | Chi tiết một tài khoản | |
| `POST /admin/users/{id}/ban` | `{"type": "TEMPORARY", "duration_days": 7, "reason": "..."}` hoặc `{"type": "PERMANENT", "reason": "..."}` | BR-AD1-03, 04 |
| `POST /admin/users/{id}/unban` | `{"reason": "..."}` | BR-AD1-05 |
| `GET /admin/audit-logs?action=&days=&cursor=` | Nhật ký thao tác, chỉ xem | BR-GEN-09 |
| `POST /admin/users/lookup` | Nội bộ: Post đổi id ↔ username | |
| `POST /admin/moderation-events` | Nội bộ: Post báo thao tác để ghi nhật ký và tính vi phạm | BR-AD2-03, 04 |

**Post Service (cổng 8002)** – trang Quản lý bài viết và Báo cáo vi phạm

| API | Mô tả | Rule |
|---|---|---|
| `GET /admin/posts?q=&type=&days=&reported_only=&cursor=` | Mọi bài và trả lời chưa xóa, kể cả Riêng tư. `q` bắt đầu bằng `@` thì tìm theo username tác giả | BR-AD2-01 |
| `GET /admin/posts/{id}` | Chi tiết bài | |
| `DELETE /admin/posts/{id}` | `{"reason": "SPAM"}` – xóa không khôi phục, tính 1 vi phạm, đủ 3 lần thì tự khóa 7 ngày | BR-AD2-02 → 04 |
| `GET /admin/reports?status=PENDING&offset=` | Nhóm báo cáo, đang chờ xếp theo số báo cáo giảm dần | BR-AD3-01 |
| `GET /admin/reports/{case_id}` | Chi tiết: lý do kèm số lượng, mô tả "Khác", số vi phạm của tác giả | BR-AD3-02 |
| `POST /admin/reports/{case_id}/approve` | `{"reason": "SPAM"}` – xóa nội dung như trên | BR-AD3-03 |
| `POST /admin/reports/{case_id}/dismiss` | `{"reason": "..."}` (không bắt buộc) | BR-AD3-04 |

**Cách hai service phối hợp:** khi admin xóa bài hoặc duyệt báo cáo, Post Service cập nhật `post_db`,
rồi gọi `POST /admin/moderation-events` bên Auth (chuyển tiếp token của admin) **trước khi commit**.
Auth lỗi hoặc không chạy thì toàn bộ thay đổi bên Post bị hủy, trả lỗi 502, dữ liệu hai bên không lệch nhau.
Sau khi commit, Post phát sự kiện lên RabbitMQ (`app/notify.py` → `publish_event`) để Feed và Search cập nhật,
và phát `SystemNotice` để Notification tạo thông báo SYSTEM: tác giả nhận "Bài viết của bạn đã bị xóa. Lý do: ...",
người báo cáo nhận kết quả xử lý (duyệt hoặc bỏ qua). Khi tài khoản bị khóa, Auth gửi email kèm thời hạn và lý do,
đồng thời tạo thông báo SYSTEM để người dùng thấy lại sau khi được mở khóa. Test: [`tests/test_system_notice.py`](tests/test_system_notice.py).

**Kịch bản demo gợi ý:** một người dùng có 3 bài bị admin xóa trong 90 ngày → lần xóa thứ 3 API trả `author_auto_banned: true`
→ trang người dùng thấy họ bị khóa 7 ngày → nhật ký có đủ `DELETE_POST` và `BAN_USER`.

## API người dùng

Cần access token (trừ đăng ký, đăng nhập, xác minh, quên mật khẩu). Xem chi tiết và thử tại `/docs` của Auth (8001), Post (8002), Notification (8003), Feed (8004), Search (8005).

| Service | API |
|---|---|
| Auth 8001 | `POST /auth/register`, `verify-email`, `resend-otp`, `forgot-password`, `reset-password` · `GET /auth/me` · `GET /users/{username}`, `PATCH /users/me`, `POST /users/me/password`, `DELETE /users/me` (tắt tài khoản) · `POST/DELETE /users/{username}/follow`, `/block` · `GET /users/{username}/followers`, `/following`, `/users/me/blocks` |
| Post 8002 | `POST /posts`, `GET/PATCH/DELETE /posts/{id}` · `POST/GET /posts/{id}/replies` · `POST/DELETE /posts/{id}/like`, `/repost` · `GET /posts/{id}/likes` · `POST /posts/{id}/report` · `GET /posts/by-user/{username}`, `/hashtags/{name}/posts` |
| Notification 8003 | `GET /notifications`, `/unread-count`, `/settings`, `/stream` (SSE, thông báo thời gian thực) · `POST /notifications/read-all`, `/{id}/read` · `PUT /notifications/settings/{type}` |
| Feed 8004 | `GET /feed`, `/feed/explore` · `POST/DELETE /feed/hide/{postId}`, `/feed/mute/{userId}` |
| Search 8005 | `GET /search/users`, `/search/posts`, `/trending/hashtags` |

**Các service phối hợp bằng sự kiện:** Auth và Post phát sự kiện lên RabbitMQ (exchange `oris.events`, `app/notify.py` → `publish_event`);
Notification, Feed, Search mỗi service một queue bền, bind theo tên sự kiện. Broker lỗi thì chỉ ghi cảnh báo, không làm hỏng thao tác chính. Feed và Search lấy nội dung bài từ Post qua `POST /posts/batch`.

**Giao diện người dùng** (`user-web/`, http://localhost:5174): đăng ký, xác minh email, đăng nhập, bảng tin Theo dõi / Khám phá, đăng bài, chi tiết bài, trả lời, thích, đăng lại,
hồ sơ (xem, sửa hồ sơ, theo dõi, danh sách người theo dõi / đang theo dõi), tìm kiếm (tab Bài viết / Người dùng, gõ `#tag` thì mở trang hashtag),
trang hashtag, hashtag thịnh hành, thông báo (Tất cả / Chưa đọc, đánh dấu đã đọc), cài đặt thông báo, cài đặt tài khoản
(danh sách chặn, đổi mật khẩu, xóa tài khoản), quên / đặt lại mật khẩu, chặn / bỏ chặn người dùng (từ hồ sơ hoặc menu bài viết),
sửa bài viết (nội dung trong 15 phút, quyền xem và trả lời), xem người đã thích, ẩn bài / ẩn mọi bài của một người khỏi bảng tin (có hoàn tác),
soạn bài đầy đủ (chọn ảnh / video từ máy hoặc dán liên kết, ai xem được, tắt trả lời; file lưu trong volume Docker `uploads`), xóa và báo cáo bài viết, thông báo thời gian thực (SSE),
cài đặt thông báo theo phạm vi (mọi người / chỉ người tôi theo dõi).
Chưa làm vì backend chưa hỗ trợ: lọc / sắp xếp kết quả tìm bài theo thời gian, lọc thông báo theo loại, tab "Phổ biến nhất" ở trang hashtag.

**Chống gửi trùng (idempotency):** đăng bài, trả lời, báo cáo, admin xóa / duyệt nhận header `Idempotency-Key`; gửi lại cùng key trả kết quả cũ
(header `Idempotent-Replayed: true`) thay vì tạo trùng. Giao diện tự gửi key và giữ nguyên key khi thử lại. Consumer bỏ qua sự kiện RabbitMQ có `event_id`
đã xử lý. Chi tiết: [`docs/api_endpoint.md`](docs/api_endpoint.md) mục 1.6, test: [`tests/test_idempotency.py`](tests/test_idempotency.py).

Danh sách đầy đủ các API: [`docs/api_endpoint.md`](docs/api_endpoint.md); kịch bản test từng API trên Thunder Client: [`docs/api_demo.md`](docs/api_demo.md).

## Giao diện quản trị

React + Vite, thư mục `admin-web/`. Gồm trang Đăng nhập, Người dùng, Bài viết, Báo cáo vi phạm, Nhật ký thao tác
và các hộp thoại Khóa, Mở khóa, Xóa bài – bám theo bản thiết kế.

- Trình duyệt chỉ gọi `/api/auth/...` và `/api/post/...`; Vite chuyển tiếp sang từng service (`vite.config.js`),
  nên không cần cấu hình CORS. Trong Docker Compose biến `GATEWAY_URL` đã đặt, nên mọi request đi qua API Gateway;
  chạy riêng không có biến này thì Vite gọi thẳng từng service.
- Token lưu ở `localStorage`; access token hết hạn thì tự gọi `/auth/refresh` rồi thử lại (`src/api.js`).
- Tài khoản không phải admin đăng nhập sẽ bị từ chối ngay ở màn hình đăng nhập.

Chạy riêng giao diện không cần Docker (backend vẫn chạy ở 8001, 8002):

```bash
cd admin-web
npm install
npm run dev        # mở http://localhost:5173
```

```
admin-web/src/
  api.js            # gọi API, tự làm mới token, gom lỗi
  auth.jsx          # đăng nhập / đăng xuất, chỉ cho admin
  labels.js         # nhãn tiếng Việt cho enum, định dạng ngày giờ Việt Nam
  components/       # Layout (thanh bên), Modal, Badge, Toast, useCursorList (phân trang "Xem thêm")
  pages/            # Users, Posts, Reports, AuditLogs, Login
  dialogs/          # BanDialog, UnbanDialog, DeletePostDialog
  styles.css
```

## Model và cơ sở dữ liệu cho toàn hệ thống

Đủ model cho cả 5 service theo ERD: 5 database, 35 bảng. Chi tiết từng bảng ở `docs/database.md`, sơ đồ ERD ở `docs/erd/`.

| Service | Cổng | Database | Ghi chú |
|---|---|---|---|
| auth-service | 8001 | auth_db | Alembic |
| post-service | 8002 | post_db | Alembic |
| notification-service (NestJS) | 8003 | notification_db | migration TypeORM |
| feed-service (NestJS) | 8004 | feed_db | bảng tin, khám phá, ẩn bài (`synchronize: true`) |
| search-service (FastAPI) | 8005 | search_db | tìm bài / người, hashtag thịnh hành, Alembic |

`.env` cần thêm `NOTIFICATION_DB_PASSWORD`, `FEED_DB_PASSWORD`, `SEARCH_DB_PASSWORD`, `INTERNAL_API_KEY` (xem `.env.example`).
Script tạo database chỉ chạy lần đầu, nên sau khi cập nhật phải chạy `docker compose down -v` rồi `docker compose up --build`.

## Đổi model thì làm gì

Sửa `app/models.py`, rồi sinh migration mới và áp dụng:

```bash
docker compose exec auth-service alembic revision --autogenerate -m "mo ta thay doi"
docker compose exec auth-service alembic upgrade head
```

Mở file migration vừa sinh trong `migrations/versions/` để kiểm tra trước khi áp dụng.

## Kiểm tra

- http://localhost:8001/health → `{"service":"auth-service","database":"ok"}`
- http://localhost:8002/health → `{"service":"post-service","database":"ok"}`
- Tài liệu API tự sinh (Swagger): http://localhost:8001/docs đến http://localhost:8005/docs

Chứng minh mỗi service chỉ vào được database của mình:

```bash
docker compose exec postgres psql -U auth_user -d post_db
# → FATAL: permission denied for database "post_db"
```

### Demo hai tình huống concurrency

```bash
pip install httpx
python scripts/demo_concurrency.py        # cả hai tình huống; thêm 1 hoặc 2 để chạy riêng
```

| Tình huống | Gửi đồng thời | Kết quả đúng |
|---|---|---|
| 1. Nhiều admin cùng xóa MỘT bài | 5 yêu cầu `DELETE /admin/posts/{id}` cho cùng một bài | 1 yêu cầu 200, 4 yêu cầu 404; tác giả chỉ bị tính 1 vi phạm; nhật ký có 1 dòng `DELETE_POST` |
| 2. Xóa cùng lúc 3 bài của một người | 3 yêu cầu, mỗi bài một yêu cầu | Số vi phạm trả về là 1, 2, 3 (không sót); tự khóa 7 ngày đúng 1 lần; tài khoản không đăng nhập được |

Script đi qua API Gateway, tự tạo người dùng mới (email `@example.com`, mã OTP lấy từ log auth-service nên không cần
`MOCK_OTP`), rồi hỏi lại Auth Service để chứng minh `auth_db` và `post_db` không lệch nhau. Mỗi kiểm tra in `✔ ĐÚNG` / `✘ SAI`,
sai thì thoát với mã 1. Cơ chế: Post khóa dòng bài (`SELECT … FOR UPDATE`), Auth khóa dòng tác giả khi đếm vi phạm và có
unique index theo `(action, target)` (xem [docs/architecture.md](docs/architecture.md) mục 2 và 7).

### Test tự động

| Lệnh | Nội dung |
|---|---|
| `pytest -v` (stack đang chạy với `MOCK_OTP=1234`) | Test tích hợp / E2E trong `tests/`: concurrency, idempotency, OTP và khóa tài khoản, upload media, phạm vi thông báo, SSE, đi qua Gateway và RabbitMQ |
| `npm test` trong `user-web/`, `admin-web/` | Test giao diện (Vitest) |

CI (`.github/workflows/ci.yml`) chạy cả hai mỗi lần push: dựng stack bằng Docker Compose rồi chạy pytest qua Gateway.

## Lưu ý

- Script `db/init/01-create-databases.sh` chỉ chạy **lần đầu**, khi volume còn trống.
  Đổi mật khẩu trong `.env` hoặc sửa script thì phải xóa volume rồi chạy lại:
  `docker compose down -v && docker compose up --build`
- Thư mục của mỗi service được gắn vào container, sửa code là service tự nạp lại.

## Cấu trúc

```
docker-compose.yml
.env.example
db/init/01-create-databases.sh   # tạo 5 database, mỗi database một tài khoản riêng
gateway/nginx.conf               # API Gateway: định tuyến /api/<service>, X-Request-ID, giới hạn tần suất, chặn /internal
auth-service/                    # Python FastAPI
  app/config.py     # đọc biến môi trường
  app/database.py   # kết nối DB, lớp Base cho model, dependency get_db
  app/main.py       # app FastAPI + /health
  app/models.py     # model SQLAlchemy theo ERD
  app/schemas.py    # dữ liệu vào / ra của API
  app/create_admin.py  # tạo tài khoản admin lần đầu
  app/security.py   # đọc JWT, get_current_user, require_admin
  app/errors.py     # định dạng lỗi chung
  app/request_log.py   # ghi log kèm rid=<X-Request-ID>
  app/routers/      # auth.py, account.py (đăng ký, OTP, mật khẩu), users.py, admin.py, internal.py
  app/services/     # moderation.py – khóa, mở khóa, vi phạm, tự khóa
  app/event_bus.py  # phát sự kiện lên RabbitMQ
  app/notify.py     # gửi email (SMTP hoặc log), publish_event
  migrations/       # Alembic: lịch sử thay đổi bảng
post-service/       # giống auth-service, thêm clients/auth_client.py (gọi sang Auth), idempotency.py, routers/media.py
search-service/     # Python FastAPI, consumer.py nhận sự kiện từ RabbitMQ
notification-service/, feed-service/   # NestJS + TypeORM, consumer RabbitMQ; Notification có SSE (stream.hub.ts)
admin-web/, user-web/                  # React + Vite
scripts/seed.py               # nạp dữ liệu mẫu
scripts/demo_concurrency.py   # demo hai tình huống concurrency
tests/                        # test tích hợp / E2E (pytest)
docs/                         # kiến trúc, API, database, ERD
```
