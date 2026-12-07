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
    rabbitmq_url: str = "amqp://guest:guest@rabbitmq:5672/"


settings = Settings()
