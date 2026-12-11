# notification imajı. Derleme bağlamı depo köküdür (K3-06'da packages/db-models eklenecek):
#   docker build -f services/notification/Dockerfile .
FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app/services/notification

COPY services/notification/package.json services/notification/package-lock.json ./
# --ignore-scripts: bağımlılıkların kurulum betikleri çalışmaz (hiçbiri betiğe ihtiyaç duymuyor).
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY services/notification/src ./src

USER node
EXPOSE 3002

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3002) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
