from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Đọc cấu hình từ biến môi trường (docker-compose truyền vào)."""

    service_name: str = "post-service"
    database_url: str
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    auth_service_url: str = "http://auth-service:8000"
    internal_api_key: str = ""
    upload_dir: str = "/data/uploads"  # volume Docker `uploads`: ảnh / video người dùng tải lên
    # disk: lưu file vào upload_dir. db: lưu vào bảng media_files (nơi chạy không có ổ đĩa lâu dài, ví dụ Render free)
    media_storage: str = "disk"
    video_max_mb: int = 50  # Neon free chỉ có 0.5 GB nên bản deploy free hạ xuống (xem render.yaml)
    # Thời gian chờ khi gọi sang service khác (giây). Bản deploy free đặt 60 vì service đích có thể đang ngủ.
    upstream_timeout: float = 5
    rabbitmq_url: str = "amqp://guest:guest@rabbitmq:5672/"


settings = Settings()
