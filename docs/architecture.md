# Sơ đồ kiến trúc Microservices – Oris

## 1. Tổng quan

![Sơ đồ kiến trúc tổng quan](images/architecture-overview.png)

Nét liền đậm: gọi đồng bộ, lỗi thì hủy thao tác. Nét đứt: sự kiện bất đồng bộ qua RabbitMQ; broker chết thì chỉ ghi cảnh báo, không làm hỏng thao tác chính.

## 2. Luồng xóa bài vi phạm (transaction + concurrency)

![Luồng xóa bài viết](images/delete-post-sequence.png)

## 3. Đăng ký, OTP và đăng nhập

![Đăng ký và xác minh OTP](images/register-otp-sequence.png)

## 4. Báo cáo bài viết, duyệt và tự động khóa tài khoản

![Báo cáo, duyệt và khóa](images/report-moderation-sequence.png)

## 5. Sự kiện RabbitMQ và thông báo thời gian thực (SSE)

![Thông báo thời gian thực](images/realtime-notification-sequence.png)

## 6. Triển khai bằng Docker Compose

![Triển khai Docker Compose](images/deployment-docker.png)

## 7. Quyết định thiết kế

| Quyết định | Lý do |
|---|---|
| Database riêng cho mỗi service, user DB riêng (`db/init`) | Mỗi service sở hữu dữ liệu của mình, không service nào đọc thẳng DB của service khác |
| Post gọi Auth qua HTTP đồng bộ khi kiểm duyệt | Cần kết quả (số vi phạm, tự khóa) và cần hủy thao tác nếu Auth lỗi để hai bên không lệch dữ liệu |
| Sự kiện qua RabbitMQ (topic exchange `oris.events`, mỗi consumer một queue bền) | Producer không biết ai nhận, thêm consumer không sửa Post/Auth; consumer chết thì sự kiện nằm chờ trong queue; xử lý lỗi vào `dead-letters`. Giao hàng ít nhất một lần nên bộ đếm có thể lệch 1 khi gửi lại |
| `SELECT ... FOR UPDATE` + unique constraint | Chống hai admin xử lý trùng và đếm sót vi phạm; chống báo cáo trùng (`uq_reports_reporter_post`) |
| JWT dùng chung `JWT_SECRET` | Mỗi service tự kiểm tra token, không cần gọi Auth cho mỗi request |
| API Gateway bằng nginx (`gateway/default.conf.template`) | Một cổng vào, không lộ cổng từng service ra web; gắn `X-Request-ID`, giới hạn tần suất, chặn `/internal/*` từ bên ngoài |
| Logging/tracing bằng `X-Request-ID` | Gateway gắn ID, mỗi service log `rid=...`, Post chuyển tiếp ID khi gọi Auth: `docker compose logs \| grep rid=<id>` thấy cả chuỗi gọi |
| Thông báo thời gian thực bằng SSE | Notification giữ các kết nối `GET /notifications/stream` đang mở (theo người dùng, trong bộ nhớ). Consumer RabbitMQ lưu thông báo vào DB xong thì đẩy `event: notification` xuống trình duyệt: chuông tăng số và hiện toast ngay, không phải chờ polling 30 giây. Chọn SSE thay WebSocket vì chỉ cần đẩy một chiều server → client, chạy trên HTTP thường qua Gateway (tắt `proxy_buffering`, `proxy_read_timeout` 1 giờ). Giới hạn: hub nằm trong bộ nhớ nên chỉ đúng khi chạy một bản Notification; nhiều bản cần Redis pub/sub để chuyển sự kiện giữa các bản. Mất kết nối thì client tự nối lại (chờ tăng dần), polling 30 giây vẫn đồng bộ lại số chưa đọc |
| Idempotency ở 3 lớp | (1) API ghi của Post nhận `Idempotency-Key`: kết quả lần đầu lưu ở bảng `idempotency_keys`, gửi lại trả kết quả cũ, chống đăng trùng khi mất mạng / bấm hai lần. (2) `moderation-events` bên Auth idempotent theo `(action, target)`, có unique index chặn ở database: Post gọi lại sau lỗi mạng không tính vi phạm hai lần. (3) Mỗi sự kiện có `event_id`; consumer ghi vào `processed_events` **cùng transaction** với thay đổi, RabbitMQ giao lại thì bỏ qua, bộ đếm không lệch |
| Giới hạn hiện tại | Chưa có outbox: nếu commit xong mà publish thất bại thì sự kiện mất. `Idempotency-Key` được nhận trong transaction riêng: service chết đúng lúc giữa commit và lưu kết quả thì sau 1 phút key được nhận lại. `processed_events` chưa có job dọn bản ghi cũ |

Sơ đồ ERD của từng database nằm ở [database.md](database.md#sơ-đồ-erd).
