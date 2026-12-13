# complaint-soap image. Build context: the repository root (see docker-compose.yml),
# so that the root lockfile and contracts/wsdl/complaint.wsdl are reachable.
#
#   docker compose build complaint-soap
#
# Common pattern of the Node services (gateway/Dockerfile, README "Ortak Node
# Dockerfile kalıbı"): node:24-bookworm-slim, only this workspace's production
# dependencies from the root lockfile, the unprivileged "node" user; the
# healthcheck (GET /health) is declared in docker-compose.yml.
#
# Layout inside the image mirrors the repository:
#   /app/services/complaint-soap        the service (src/, scripts/)
#   /app/contracts/wsdl/complaint.wsdl  read by src/config.js as ../../contracts/wsdl
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PORT=8001

WORKDIR /app

COPY package.json package-lock.json ./
COPY services/complaint-soap/package.json services/complaint-soap/
RUN npm ci --workspace services/complaint-soap --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force

COPY services/complaint-soap/src services/complaint-soap/src
# advance-status.js is run with "docker compose exec" during the demo (README).
COPY services/complaint-soap/scripts services/complaint-soap/scripts
COPY contracts/wsdl contracts/wsdl

USER node
WORKDIR /app/services/complaint-soap

EXPOSE 8001
CMD ["node", "src/server.js"]
