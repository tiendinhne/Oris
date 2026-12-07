# Sơ đồ kiến trúc Microservices – Oris

## 1. Tổng quan

```mermaid
flowchart LR
    subgraph Client["Trình duyệt"]
        UW["user-web<br/>React :5174"]
        AW["admin-web<br/>React :5173"]
    end

    GW["API Gateway (nginx) :8080<br/>định tuyến /api/&lt;service&gt;, X-Request-ID,<br/>giới hạn 20 req/s, chặn /internal"]

    subgraph Services["Microservices (JWT dùng chung, mỗi service sở hữu dữ liệu riêng)"]
        AUTH["auth-service<br/>FastAPI :8001<br/>tài khoản, OTP, khóa, nhật ký"]
        POST["post-service<br/>FastAPI :8002<br/>bài viết, báo cáo, kiểm duyệt"]
        NOTI["notification-service<br/>NestJS :8003<br/>thông báo"]
        FEED["feed-service<br/>NestJS :8004<br/>bảng tin"]
        SEARCH["search-service<br/>FastAPI :8005<br/>tìm kiếm, trending"]
    end

    MQ{{"RabbitMQ<br/>exchange oris.events (topic)<br/>queue: notification.events, feed.events, search.events<br/>dead-letters"}}

    subgraph DB["PostgreSQL 16 – mỗi service một database + một user riêng"]
        D1[("auth_db")]
        D2[("post_db")]
        D3[("notification_db")]
        D4[("feed_db")]
        D5[("search_db")]
    end

    UW -- "REST /api/&lt;service&gt;/..." --> GW
    AW -- "REST /api/auth|post" --> GW
    GW --> AUTH & POST & NOTI & FEED & SEARCH

    POST == "HTTP đồng bộ: lookup user, ghi vi phạm<br/>(trước khi commit)" ==> AUTH
    POST -. "publish sự kiện" .-> MQ
    AUTH -. "publish sự kiện" .-> MQ
    MQ -. "consume" .-> NOTI & FEED & SEARCH
    FEED -- "POST /posts/batch" --> POST
    SEARCH -- "đọc bài" --> POST

    AUTH --- D1
    POST --- D2
    NOTI --- D3
    FEED --- D4
    SEARCH --- D5
```

*Ảnh PNG để chèn vào báo cáo: [architecture-overview.png](images/architecture-overview.png) (xếp theo chiều dọc cho gọn) và [delete-post-sequence.png](images/delete-post-sequence.png).*

Nét liền đậm: gọi đồng bộ, lỗi thì hủy thao tác. Nét đứt: sự kiện bất đồng bộ qua RabbitMQ; broker chết thì chỉ ghi cảnh báo, không làm hỏng thao tác chính.

## 2. Luồng xóa bài vi phạm (transaction + concurrency)

```mermaid
sequenceDiagram
    actor Admin
    participant P as post-service
    participant A as auth-service
    participant N as notification / feed / search
    Admin->>P: DELETE /admin/posts/{id}
    P->>P: SELECT post FOR UPDATE (hai admin cùng lúc: người sau nhận 404)
    P->>A: POST /admin/moderation-events (trước khi commit)
    A->>A: SELECT user FOR UPDATE, ghi nhật ký, đếm vi phạm 90 ngày, đủ 3 thì khóa 7 ngày
    A-->>P: violations_90d, auto_banned
    alt Auth lỗi
        P-->>Admin: 502, rollback post_db
    else thành công
        P->>P: commit
        P-)N: PostDeleted (publish lên RabbitMQ)
        P-->>Admin: 200
    end
```

## 3. Quyết định thiết kế

| Quyết định | Lý do |
|---|---|
| Database riêng cho mỗi service, user DB riêng (`db/init`) | Mỗi service sở hữu dữ liệu của mình, không service nào đọc thẳng DB của service khác |
| Post gọi Auth qua HTTP đồng bộ khi kiểm duyệt | Cần kết quả (số vi phạm, tự khóa) và cần hủy thao tác nếu Auth lỗi để hai bên không lệch dữ liệu |
| Sự kiện qua RabbitMQ (topic exchange `oris.events`, mỗi consumer một queue bền) | Producer không biết ai nhận, thêm consumer không sửa Post/Auth; consumer chết thì sự kiện nằm chờ trong queue; xử lý lỗi vào `dead-letters`. Giao hàng ít nhất một lần nên bộ đếm có thể lệch 1 khi gửi lại |
| `SELECT ... FOR UPDATE` + unique constraint | Chống hai admin xử lý trùng và đếm sót vi phạm; chống báo cáo trùng (`uq_reports_reporter_post`) |
| JWT dùng chung `JWT_SECRET` | Mỗi service tự kiểm tra token, không cần gọi Auth cho mỗi request |
| API Gateway bằng nginx (`gateway/nginx.conf`) | Một cổng vào, không lộ cổng từng service ra web; gắn `X-Request-ID`, giới hạn tần suất, chặn `/internal/*` từ bên ngoài |
| Logging/tracing bằng `X-Request-ID` | Gateway gắn ID, mỗi service log `rid=...`, Post chuyển tiếp ID khi gọi Auth: `docker compose logs \| grep rid=<id>` thấy cả chuỗi gọi |
| Thông báo thời gian thực bằng SSE | Notification giữ các kết nối `GET /notifications/stream` đang mở (theo người dùng, trong bộ nhớ). Consumer RabbitMQ lưu thông báo vào DB xong thì đẩy `event: notification` xuống trình duyệt: chuông tăng số và hiện toast ngay, không phải chờ polling 30 giây. Chọn SSE thay WebSocket vì chỉ cần đẩy một chiều server → client, chạy trên HTTP thường qua Gateway (tắt `proxy_buffering`, `proxy_read_timeout` 1 giờ). Giới hạn: hub nằm trong bộ nhớ nên chỉ đúng khi chạy một bản Notification; nhiều bản cần Redis pub/sub để chuyển sự kiện giữa các bản. Mất kết nối thì client tự nối lại (chờ tăng dần), polling 30 giây vẫn đồng bộ lại số chưa đọc |
| Idempotency ở 3 lớp | (1) API ghi của Post nhận `Idempotency-Key`: kết quả lần đầu lưu ở bảng `idempotency_keys`, gửi lại trả kết quả cũ, chống đăng trùng khi mất mạng / bấm hai lần. (2) `moderation-events` bên Auth idempotent theo `(action, target)`, có unique index chặn ở database: Post gọi lại sau lỗi mạng không tính vi phạm hai lần. (3) Mỗi sự kiện có `event_id`; consumer ghi vào `processed_events` **cùng transaction** với thay đổi, RabbitMQ giao lại thì bỏ qua, bộ đếm không lệch |
| Giới hạn hiện tại | Chưa có outbox: nếu commit xong mà publish thất bại thì sự kiện mất. `Idempotency-Key` được nhận trong transaction riêng: service chết đúng lúc giữa commit và lưu kết quả thì sau 1 phút key được nhận lại. `processed_events` chưa có job dọn bản ghi cũ |
