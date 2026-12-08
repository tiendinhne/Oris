FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Render tự đặt PORT; chạy local thì docker-compose ghi đè bằng lệnh có --reload
CMD ["sh", "-c", "alembic upgrade head && python -m app.create_admin && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
