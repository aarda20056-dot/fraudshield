# complaint-soap imajı. Derleme bağlamı depo köküdür (WSDL contracts/ altından alınır):
#   docker build -f services/complaint-soap/Dockerfile .
FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app/services/complaint-soap

COPY services/complaint-soap/package.json services/complaint-soap/package-lock.json ./
# --ignore-scripts: bağımlılıkların kurulum betikleri çalışmaz (hiçbiri betiğe ihtiyaç duymuyor).
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY services/complaint-soap/src ./src
COPY services/complaint-soap/scripts ./scripts
# Servis WSDL'i ../../contracts/wsdl/complaint.wsdl yolundan okur (src/config.js).
COPY contracts/wsdl /app/contracts/wsdl

USER node
EXPOSE 8001

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8001) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
