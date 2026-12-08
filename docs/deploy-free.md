# Deploy miễn phí (không cần thẻ): Vercel + Render + Neon + CloudAMQP + Google Apps Script

Bản deploy từ nhánh `staging/free`. Cả 5 nền tảng đều có gói miễn phí, chỉ cần đăng ký tài khoản (đăng nhập bằng GitHub/Google).

```
Trình duyệt ──> Vercel (user-web, admin-web)
                  │  /api/*  (vercel.json)
                  ▼
                Render: oris-gateway (nginx)
                  │  /api/<service>/*  ->  https://oris-<service>.onrender.com
                  ▼
                Render: oris-auth, oris-post, oris-search, oris-notification, oris-feed
                  │                         │                      │
                  ▼                         ▼                      ▼
                Neon (5 database)     CloudAMQP (RabbitMQ)     Apps Script (email OTP qua Gmail)
```

| Thành phần | Chạy ở đâu | Ghi chú |
|---|---|---|
| user-web, admin-web | Vercel | File tĩnh từ `vite build`. `vercel.json` chuyển `/api/*` sang gateway |
| API Gateway | Render | Cùng template nginx với bản local (`gateway/default.conf.template`) |
| 5 service | Render, chạy từ Dockerfile | Khai báo trong `render.yaml` |
| PostgreSQL | Neon | Render free chỉ có một Postgres nhỏ và có hạn dùng |
| RabbitMQ | CloudAMQP, gói Little Lemur | |
| Email OTP | Google Apps Script, gửi bằng Gmail của bạn | Render free chặn cổng SMTP 25/465/587 |
| Ảnh / video | Bảng `media_files` trong `post_db` | Render free không giữ file trên đĩa (`MEDIA_STORAGE=db`) |

## Bước 0: đẩy nhánh lên GitHub

Render và Vercel lấy code từ GitHub:

```bash
git push -u origin staging/free
```

## Bước 1: Neon (PostgreSQL)

1. Tạo project ở https://neon.tech, chọn region **AWS Asia Pacific (Singapore)**, cùng region với Render nên truy vấn nhanh hơn.
2. Vào **Databases → New database**, tạo đủ 5 database: `auth_db`, `post_db`, `notification_db`, `feed_db`, `search_db`.
   Có thể dùng chung role mặc định (`neondb_owner`).
3. Bấm **Connect**, **tắt "Connection pooling"**, rồi chép chuỗi kết nối. Host không được có `-pooler`, vì pooler của Neon
   (PgBouncer) làm hỏng prepared statement của asyncpg. Chuỗi có dạng:
   ```
   postgresql://neondb_owner:MATKHAU@ep-xxx-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
4. Từ chuỗi đó, tạo 5 chuỗi cho 5 service. Đổi tên database ở cuối đường dẫn và **sửa phần sau dấu `?`**:

   | Service | DATABASE_URL |
   |---|---|
   | auth (Python) | `postgresql+asyncpg://neondb_owner:MATKHAU@ep-xxx-123456.ap-southeast-1.aws.neon.tech/auth_db?ssl=require` |
   | post (Python) | `postgresql+asyncpg://...neon.tech/post_db?ssl=require` |
   | search (Python) | `postgresql+asyncpg://...neon.tech/search_db?ssl=require` |
   | notification (Node) | `postgresql://...neon.tech/notification_db?sslmode=verify-full` |
   | feed (Node) | `postgresql://...neon.tech/feed_db?sslmode=verify-full` |

   Service Python dùng `+asyncpg` và `ssl=require`. asyncpg không hiểu `sslmode` hay `channel_binding`, để nguyên sẽ báo lỗi.
   Bảng được tạo tự động khi service khởi động lần đầu, giống khi chạy local.

## Bước 2: CloudAMQP (RabbitMQ)

1. Đăng ký ở https://www.cloudamqp.com, tạo instance gói **Little Lemur (Free)**. Chọn region gần Singapore nếu có.
2. Mở instance, chép **AMQP URL** (dạng `amqps://user:pass@xxx.rmq.cloudamqp.com/user`). Cả 5 service dùng chung chuỗi này.

## Bước 3: Email OTP qua Google Apps Script

Render free chặn cổng SMTP, nên auth-service gửi thư qua một **Web App Google Apps Script**. Script nhận yêu cầu qua HTTPS
rồi gửi bằng **chính Gmail của bạn**. Không cần thẻ, số điện thoại hay tên miền riêng. Code của script nằm ở
[`deploy/apps-script/Code.gs`](../deploy/apps-script/Code.gs).

1. **Tạo khóa bí mật.** Đây là một chuỗi ngẫu nhiên dài, để chỉ auth-service gọi được script. Tạo trên máy bằng PowerShell:
   ```powershell
   -join ((1..40) | ForEach-Object { [char[]]'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' | Get-Random })
   ```
   Ghi chuỗi này vào `.env.render` (file đã được gitignore), ví dụ `EMAIL_WEBHOOK_SECRET=...`.
2. **Tạo project.** Mở https://script.google.com bằng tài khoản Gmail muốn dùng để gửi thư, chọn **New project**.
   Bấm vào tên "Untitled project" ở góc trên và đổi thành `Oris mail`.
3. **Dán code.** Xóa hết nội dung trong `Code.gs`, dán toàn bộ nội dung file `deploy/apps-script/Code.gs`, rồi bấm **Save** (Ctrl+S).
4. **Đặt khóa bí mật.** Bấm **Project Settings** (bánh răng bên trái), kéo xuống **Script properties** và chọn
   **Add script property**. Đặt **Property** là `WEBHOOK_SECRET`, **Value** là chuỗi ở bước 1, rồi **Save script properties**.
5. **Cấp quyền và gửi thử.** Quay lại **Editor** (biểu tượng `< >`). Ở thanh trên, chọn hàm `testSend` rồi bấm **Run**.
   - Google hỏi quyền: chọn **Review permissions** rồi chọn tài khoản của bạn.
   - Gặp màn hình "Google hasn't verified this app": bấm **Advanced**, chọn **Go to Oris mail (unsafe)**, rồi **Allow**.
     Cảnh báo này xuất hiện vì script do chính bạn viết và chưa qua kiểm duyệt của Google. Quyền xin là quyền gửi thư dưới tên bạn.
   - Kiểm tra hộp thư: phải có thư "Oris – thử gửi mail".
6. **Triển khai Web App.** Bấm **Deploy → New deployment**, chọn biểu tượng bánh răng cạnh "Select type" rồi chọn **Web app**:
   - **Execute as**: **Me**, để thư gửi từ Gmail của bạn.
   - **Who has access**: **Anyone**. auth-service gọi mà không đăng nhập Google; khóa bí mật mới là thứ bảo vệ script.
   - Bấm **Deploy**, rồi chép **Web app URL** (dạng `https://script.google.com/macros/s/.../exec`).
7. **Kiểm tra.** Mở Web app URL trong trình duyệt, phải thấy `{"ok":true,"service":"oris-mail","remaining":...}`.
   `remaining` là số thư còn gửi được trong ngày. Gmail cá nhân có giới hạn số người nhận mỗi ngày, khoảng 100.

Sửa code script về sau thì vào **Deploy → Manage deployments**, bấm bút chì, chọn **Version: New version**, rồi **Deploy**.
URL giữ nguyên. Nếu bấm **New deployment** thì sẽ ra URL mới.

Muốn thử ở máy local: thêm `EMAIL_WEBHOOK_URL` và `EMAIL_WEBHOOK_SECRET` vào `.env`, chạy `docker compose up -d auth-service`,
rồi đăng ký bằng email thật trên http://localhost:5174.

Nếu có tài khoản Brevo thì dùng `BREVO_API_KEY` và `SMTP_FROM` thay cho hai biến trên (xem `.env.example`).

## Bước 4: Render (gateway + 5 service)

1. Ở https://dashboard.render.com chọn **New → Blueprint**, kết nối repo GitHub, chọn nhánh **`staging/free`**.
   Render đọc `render.yaml` và liệt kê 6 service.
2. Điền các biến Render hỏi:

   | Biến | Service | Giá trị |
   |---|---|---|
   | `DATABASE_URL` | từng service | chuỗi tương ứng ở Bước 1 |
   | `RABBITMQ_URL` | 5 service | AMQP URL ở Bước 2 |
   | `EMAIL_WEBHOOK_URL` | oris-auth | Web app URL ở Bước 3 |
   | `EMAIL_WEBHOOK_SECRET` | oris-auth | khóa bí mật ở Bước 3 |
   | `WEB_BASE_URL` | oris-auth | để tạm `https://example.com`, sửa sau Bước 5 |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | oris-auth | tài khoản admin được tạo lần đầu. Đừng dùng `Admin@1234` |

   `JWT_SECRET` và `INTERNAL_API_KEY` được Render tự sinh trong nhóm biến `oris-shared`, dùng chung cho mọi service.
3. Bấm **Apply** và chờ build. Lần đầu mất khoảng 5–10 phút mỗi service.
4. **Kiểm tra URL.** Mỗi service có URL `https://<tên>.onrender.com`. Nếu tên đã có người dùng, Render thêm hậu tố
   (ví dụ `oris-auth-x7k2.onrender.com`). Khi đó sửa:
   - `render.yaml`: các biến `*_UPSTREAM` (gateway), `AUTH_SERVICE_URL`, `POST_SERVICE_URL`, `AUTH_URL`;
   - `user-web/vercel.json`, `admin-web/vercel.json`: địa chỉ gateway;

   rồi commit, push. Render tự đồng bộ biến từ Blueprint.
5. Thử: mở `https://oris-gateway.onrender.com/gateway-health`, rồi `/api/auth/health`, `/api/post/health`,
   `/api/search/health`, `/api/notification/health`, `/api/feed/health`. Lần đầu có thể chờ tới 1 phút vì service đang thức dậy.

## Bước 5: Vercel (user-web, admin-web)

Làm hai lần, mỗi lần một project:

1. Ở https://vercel.com chọn **Add New → Project**, import repo GitHub.
2. **Root Directory**: `user-web` (lần thứ hai: `admin-web`). Vercel tự nhận Vite (build `vite build`, output `dist`).
3. Ở **Settings → Git → Production Branch**, đặt `staging/free`. Nếu không, Vercel chỉ coi nhánh mặc định là production
   và bản build từ `staging/free` chỉ là bản Preview.
4. Deploy. Sau khi có địa chỉ user-web (ví dụ `https://oris-user-web.vercel.app`), quay lại Render, đặt `WEB_BASE_URL` của
   oris-auth bằng địa chỉ đó để link đặt lại mật khẩu trong email bấm được.

Không cần cấu hình CORS: trình duyệt chỉ gọi `/api/...` trên chính tên miền Vercel, Vercel chuyển tiếp sang gateway.

## Hạn chế của gói free (đọc trước khi demo)

- **Service ngủ sau 15 phút không có request** và mất khoảng 30–60 giây để thức dậy. Trước buổi demo, mở 6 địa chỉ health
  ở Bước 4 để đánh thức tất cả. Khi service đang ngủ, gateway chờ tối đa 90 giây, các service gọi nhau chờ tối đa
  60 giây (`UPSTREAM_TIMEOUT`).
- **Sự kiện vẫn không mất khi service đang ngủ.** Sự kiện nằm chờ trong queue của CloudAMQP và được xử lý khi
  Feed / Search / Notification thức dậy. Vì vậy bảng tin hoặc kết quả tìm kiếm có thể chậm cập nhật vài chục giây sau lần
  đầu mở. Little Lemur giữ tối đa 10.000 message trong queue và 1 triệu message mỗi tháng.
- **Ảnh tối đa 5 MB, video tối đa 10 MB** (`VIDEO_MAX_MB`), vì Neon free chỉ có 0.5 GB cho toàn bộ dữ liệu.
  File tải lên mà không đăng bài vẫn nằm trong bảng `media_files`.
- **Mỗi service chỉ có 0.1 CPU và 512 MB RAM**, nên lần gọi đầu chậm hơn khi chạy local.
- **Giới hạn tần suất của gateway** lấy IP người dùng từ `X-Forwarded-For` (`REAL_IP_FROM=0.0.0.0/0`). Người dùng có thể
  tự gửi header này để lách giới hạn. Chấp nhận được cho bản demo.
- **Chưa kiểm tra trên bản thật:** giới hạn kích thước body và thời gian chờ khi Vercel chuyển request sang Render.
  Hai điều này ảnh hưởng tới upload video và luồng thông báo SSE (client tự nối lại khi luồng bị cắt).
  Cần thử sau khi deploy.

## Thay đổi code so với bản chạy local

Bản local (`docker compose up`) vẫn chạy như cũ. Các thay đổi đều bật bằng biến môi trường:

| Biến | Mặc định (local) | Render | Tác dụng |
|---|---|---|---|
| `PORT` | 8000 / 3000 / 80 | Render tự đặt | Cổng service lắng nghe |
| `MEDIA_STORAGE` | `disk` | `db` | Lưu ảnh/video vào volume hay vào bảng `media_files` |
| `VIDEO_MAX_MB` | 50 | 10 | Giới hạn video |
| `EMAIL_WEBHOOK_URL`, `EMAIL_WEBHOOK_SECRET` | trống | Web App Apps Script | Gửi mail bằng Gmail qua Apps Script (ưu tiên cao nhất) |
| `BREVO_API_KEY` | trống | không dùng | Gửi mail qua HTTP API của Brevo thay vì SMTP |
| `UPSTREAM_TIMEOUT` | 5 (Python), 3 (Notification) | 60 | Thời gian chờ khi gọi service khác (giây) |
| `*_UPSTREAM`, `REAL_IP_FROM` | trong `gateway/Dockerfile` | trong `render.yaml` | Gateway trỏ tới đâu, tin `X-Forwarded-For` từ đâu |

Dockerfile của Notification và Feed giờ biên dịch sẵn và chạy `node dist/main`. `docker-compose.yml` ghi đè bằng
`npm run start:dev` nên khi chạy local vẫn tự biên dịch lại khi sửa code.
