# link-check image. Build context: the repository root (see docker-compose.yml),
# because the dependencies come from the root lockfile.
#
#   docker compose build link-check
#
# Common pattern of the Node services (same as gateway/Dockerfile):
#   - node:24-bookworm-slim, NODE_ENV=production
#   - only this workspace's production dependencies, from the root lockfile
#     (npm ci --workspace <dir> --omit=dev --ignore-scripts)
#   - the unprivileged "node" user (uid 1000)
#   - healthcheck: GET /health, declared in docker-compose.yml
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PORT=3001

WORKDIR /app

COPY package.json package-lock.json ./
COPY services/link-check/package.json services/link-check/
RUN npm ci --workspace services/link-check --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force

COPY services/link-check/src services/link-check/src

USER node
WORKDIR /app/services/link-check

EXPOSE 3001
CMD ["node", "src/server.js"]
