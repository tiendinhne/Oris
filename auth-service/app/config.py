from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Đọc cấu hình từ biến môi trường (docker-compose truyền vào)."""

    service_name: str = "auth-service"
    database_url: str
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15   # BR-AU2-04
    refresh_token_days: int = 7
    # Gửi mail thật qua SMTP (ví dụ Gmail + mật khẩu ứng dụng). Bỏ trống smtp_host thì chỉ ghi log.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""  # người gửi, dạng "Oris <ten@gmail.com>"; dùng cho cả SMTP lẫn Brevo
    # Gửi mail qua HTTP API của Brevo (cổng 443). Dùng khi nơi chạy chặn cổng SMTP (Render free). Có giá trị thì ưu tiên hơn SMTP.
    brevo_api_key: str = ""
    # Gửi mail qua Web App Google Apps Script (deploy/apps-script/Code.gs), dùng Gmail của bạn. Ưu tiên cao nhất.
    email_webhook_url: str = ""
    email_webhook_secret: str = ""  # phải trùng WEBHOOK_SECRET trong Script properties của Apps Script
    web_base_url: str = "http://localhost:5174"  # gốc địa chỉ user-web, để link trong email bấm được
    internal_api_key: str = ""
    rabbitmq_url: str = "amqp://guest:guest@rabbitmq:5672/"
    # TẠM THỜI: có giá trị thì mọi mã OTP đều là mã này (demo khỏi xem log). Bỏ trống = sinh mã 6 số ngẫu nhiên.
    mock_otp: str = ""


settings = Settings()
