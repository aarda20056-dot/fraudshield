# gateway image. Build context: the repository root (see docker-compose.yml),
# so that the root lockfile and contracts/openapi/gateway.yaml are reachable.
#
#   docker compose build gateway
#
# Layout inside the image mirrors the repository:
#   /app/package.json, /app/package-lock.json   npm workspace root
#   /app/node_modules                           production dependencies (hoisted)
#   /app/gateway                                the service
#   /app/packages/db-models/pipelines           Kişi 4's stats pipelines (K4-08), a workspace dependency
#   /app/contracts/openapi/gateway.yaml         served by Swagger UI at /api/v1/docs
#   /app/contracts/wsdl/complaint.wsdl          the SOAP client's contract (K3-08)
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PORT=8080

WORKDIR /app

# Dependencies first: this layer is rebuilt only when a manifest changes.
# Only the gateway workspace is installed, from the root lockfile.
COPY package.json package-lock.json ./
COPY gateway/package.json gateway/
COPY packages/db-models/package.json packages/db-models/
RUN npm ci --workspace gateway --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force

COPY gateway/src gateway/src
COPY packages/db-models/index.js packages/db-models/enums.js packages/db-models/
COPY packages/db-models/src packages/db-models/src
# The stats module (K4-08) imports @fraudshield/db-models/pipelines.
COPY packages/db-models/pipelines packages/db-models/pipelines
COPY contracts/openapi/gateway.yaml contracts/openapi/gateway.yaml
COPY contracts/proto/classifier.proto contracts/proto/classifier.proto
# The SOAP client of complaint-soap is generated from this file (K3-08).
COPY contracts/wsdl/complaint.wsdl contracts/wsdl/complaint.wsdl

# The official image ships an unprivileged "node" user (uid 1000).
USER node
WORKDIR /app/gateway

EXPOSE 8080
CMD ["node", "src/server.js"]
