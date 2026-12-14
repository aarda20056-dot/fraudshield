# notification image. Build context: the repository root (see docker-compose.yml),
# because the dependencies come from the root lockfile.
#
#   docker compose build notification
#
# Common pattern of the Node services (gateway/Dockerfile, README "Ortak Node
# Dockerfile kalıbı"): node:24-bookworm-slim, only this workspace's production
# dependencies from the root lockfile, the unprivileged "node" user; the
# healthcheck (GET /health) is declared in docker-compose.yml.
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PORT=3002

WORKDIR /app

COPY package.json package-lock.json ./
COPY services/notification/package.json services/notification/
RUN npm ci --workspace services/notification --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force

COPY services/notification/src services/notification/src
# Şablonlar ve yükleme betiği: docker compose exec notification node scripts/load-templates.js
COPY services/notification/templates services/notification/templates
COPY services/notification/scripts services/notification/scripts

USER node
WORKDIR /app/services/notification

EXPOSE 3002
CMD ["node", "src/server.js"]
