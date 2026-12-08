FROM nginx:1.27-alpine
# Lúc khởi động, image nginx thay ${...} trong template bằng biến môi trường rồi ghi ra /etc/nginx/conf.d/default.conf
COPY default.conf.template /etc/nginx/templates/default.conf.template
# Giá trị mặc định cho docker compose; Render ghi đè bằng biến môi trường trong render.yaml.
# NGINX_ENTRYPOINT_LOCAL_RESOLVERS: entrypoint của image đọc /etc/resolv.conf và đặt NGINX_LOCAL_RESOLVERS.
ENV PORT=80 \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    REAL_IP_FROM=127.0.0.1/32 \
    AUTH_UPSTREAM=http://auth-service:8000 \
    POST_UPSTREAM=http://post-service:8000 \
    SEARCH_UPSTREAM=http://search-service:8000 \
    NOTIFICATION_UPSTREAM=http://notification-service:3000 \
    FEED_UPSTREAM=http://feed-service:3000
