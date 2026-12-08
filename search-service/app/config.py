from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Đọc cấu hình từ biến môi trường (docker-compose truyền vào)."""

    service_name: str = "search-service"
    database_url: str
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    internal_api_key: str = ""
    rabbitmq_url: str = "amqp://guest:guest@rabbitmq:5672/"
    post_service_url: str = "http://post-service:8000"
    # Thời gian chờ khi gọi Post Service (giây). Bản deploy free đặt 60 vì Post có thể đang ngủ.
    upstream_timeout: float = 5


settings = Settings()
