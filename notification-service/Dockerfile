FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Bản chạy thật (Render): biên dịch sẵn rồi chạy dist. Chạy local thì docker-compose ghi đè bằng `npm run start:dev`.
RUN npm run build
CMD ["node", "dist/main"]
