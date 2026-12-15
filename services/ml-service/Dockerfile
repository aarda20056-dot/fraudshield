# ml-service (K1-03). Derleme bağlamı depo köküdür (docker-compose.yml, README):
#   docker build -f services/ml-service/Dockerfile -t fraudshield-ml-service .
#   docker run --rm -p 127.0.0.1:50051:50051 -e MODEL_BACKEND=stub fraudshield-ml-service
# Bağlama giren dosyalar: services/ml-service/Dockerfile.dockerignore
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Depo düzeni korunur ki scripts/gen_proto.sh olduğu gibi çalışsın.
WORKDIR /src/services/ml-service

# 1. Bağımlılık katmanı: kod değişince yeniden kurulmaz.
# requirements.lock: requirements.txt'ten üretilen hash'li kilit (README → Bağımlılık kilitleri).
# Yalnızca hazır wheel kurulur, kurulumda paketlerin setup betiği çalışmaz.
COPY services/ml-service/requirements.lock ./
RUN pip install --only-binary :all: --require-hashes --no-deps -r requirements.lock

# 2. Stub'lar derlemede üretilir (gen/ git'e girmez).
COPY contracts/proto/ /src/contracts/proto/
COPY services/ml-service/scripts/gen_proto.sh ./scripts/
RUN sh scripts/gen_proto.sh

# 3. Uygulama kodu ve kalıp listesi.
COPY services/ml-service/app/ ./app/
COPY services/ml-service/patterns/ ./patterns/

RUN useradd --system --uid 10001 --no-create-home app
USER app

ENV PYTHONPATH=/src/services/ml-service/gen:/src/services/ml-service \
    GRPC_PORT=50051 \
    MODEL_BACKEND=stub

EXPOSE 50051

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
    CMD ["python", "-m", "app.healthcheck"]

CMD ["python", "-m", "app.server"]
