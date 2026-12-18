"""ml-service gRPC sunucusu (K1-03, gerçek model K1-08).

Sözleşme: contracts/proto/classifier.proto, açıklaması docs/grpc-contract.md.
Çalıştırma (services/ml-service klasöründen, gen/ PYTHONPATH'te):

    PYTHONPATH=gen python -m app.server

Ortam değişkenleri (docker-compose.yml ile aynı adlar):
    GRPC_PORT      dinlenecek port, varsayılan 50051 (adres her zaman 0.0.0.0)
    MODEL_BACKEND  stub | real. stub: kural tabanlı sınıflandırıcı (stub-0.1), kalıplar dosyadan.
                   real: TF-IDF + LR modeli, kalıplar MongoDB scam_patterns'tan. Başka değerde
                   servis açılmaz.
    MODEL_DIR      real: model klasörü, varsayılan services/ml-service/models
    MODEL_VERSION  real: yüklenecek sürüm, varsayılan v1.0 (MODEL_DIR/<sürüm>/model.joblib)
    MONGO_URI      real: ml_service kullanıcısıyla bağlantı dizesi (veritabanı fraudshield)

Açılış (docs/grpc-contract.md §1): model ve kalıplar bir kez yüklenir, bir ısınma tahmini yapılır,
sunucu ancak bundan sonra dinlemeye başlar ve health SERVING döner. Model ya da kalıplar
yüklenemezse süreç çıkış kodu 1 ile kapanır; sessizce stub kipine düşülmez. İstemci bağlanamaz,
UNAVAILABLE alır (gateway: 503 ML_UNAVAILABLE); compose restart ile yeniden denenir.
"""
from __future__ import annotations

import json
import logging
import os
import signal
import sys
import threading
import time
from concurrent import futures
from pathlib import Path

import grpc
from grpc_health.v1 import health, health_pb2, health_pb2_grpc
from grpc_reflection.v1alpha import reflection

import classifier_pb2 as pb
import classifier_pb2_grpc as pb_grpc

from app.classifier.base import BaseClassifier

MAX_TEXT_CHARS = 2000
DEFAULT_MODEL_DIR = Path(__file__).resolve().parents[1] / "models"
DEFAULT_MODEL_VERSION = "v1.0"
WARMUP_TEXT = "Merhaba, yarın saat 10'da toplantı var."
SERVICE_NAME = pb.DESCRIPTOR.services_by_name["ClassifierService"].full_name
LABEL_TO_ENUM = {"normal": pb.LABEL_NORMAL, "advertisement": pb.LABEL_ADVERTISEMENT, "fraud": pb.LABEL_FRAUD}

log = logging.getLogger("ml-service")


class StartupError(RuntimeError):
    """Servis açılamıyor; main() çıkış kodu 1 ile kapanır."""


def build_classifier(backend: str, env=os.environ) -> tuple[BaseClassifier, dict]:
    """Sınıflandırıcıyı ve açılış loguna girecek bilgiyi (kalıp sayısı ve kaynağı) döndürür."""
    if backend == "stub":
        from app.classifier.rule_based import RuleBasedClassifier

        classifier = RuleBasedClassifier()
        return classifier, {"patterns": len(classifier.patterns), "pattern_source": "file"}
    if backend == "real":
        from app.classifier.tfidf_lr import ModelLoadError, TfidfLrClassifier, load_model
        from app.pattern_store import COLLECTION, PatternStoreError, load_active_patterns

        version = env.get("MODEL_VERSION", DEFAULT_MODEL_VERSION)
        try:
            model = load_model(Path(env.get("MODEL_DIR", DEFAULT_MODEL_DIR)), version)
            patterns = load_active_patterns(env.get("MONGO_URI", ""))
        except (ModelLoadError, PatternStoreError) as exc:
            raise StartupError(str(exc)) from exc
        return TfidfLrClassifier(model, patterns, version), {"patterns": len(patterns), "pattern_source": f"mongodb:{COLLECTION}"}
    raise StartupError(f"bilinmeyen MODEL_BACKEND: {backend!r} (stub | real)")


def warm_up(classifier: BaseClassifier) -> float:
    """İlk tahmin (önbellekler, tembel yüklemeler) istemci beklemeden yapılır; süreyi ms döndürür."""
    started = time.perf_counter()
    classifier.predict(WARMUP_TEXT)
    return round((time.perf_counter() - started) * 1000, 1)


def log_event(**fields) -> None:
    """Tek satır JSON. Mesaj metni ve gönderen yazılmaz (kişisel veri)."""
    log.info(json.dumps(fields, ensure_ascii=False))


class ClassifierServicer(pb_grpc.ClassifierServiceServicer):
    def __init__(self, classifier: BaseClassifier):
        self.classifier = classifier

    def ClassifyMessage(self, request, context):
        started = time.perf_counter()
        base = {"event": "classify", "message_id": request.message_id, "channel": request.channel}

        def fail(code: grpc.StatusCode, message: str):
            log_event(**base, status=code.name, duration_ms=round((time.perf_counter() - started) * 1000, 1))
            context.abort(code, message)

        text = request.text
        if not text.strip():
            fail(grpc.StatusCode.INVALID_ARGUMENT, "text boş olamaz")
        truncated = len(text) > MAX_TEXT_CHARS
        text = text[:MAX_TEXT_CHARS]
        try:
            p = self.classifier.predict(text)
        except Exception:
            log.exception("predict hatası")  # message_id aşağıdaki JSON satırında, kaçışlı olarak yazılır
            fail(grpc.StatusCode.INTERNAL, "sınıflandırma sırasında beklenmeyen hata")

        response = pb.ClassifyResponse(
            label=LABEL_TO_ENUM[p.label],
            risk_score=p.risk_score,
            probabilities=p.probabilities,
            triggers=[
                pb.Trigger(term=t.term, category=t.category, weight=t.weight, pattern_code=t.pattern_code)
                for t in p.triggers
            ],
            model_version=p.model_version,
        )
        log_event(
            **base,
            status="OK",
            label=p.label,
            risk_score=p.risk_score,
            model_version=p.model_version,
            triggers=len(p.triggers),
            truncated=truncated,
            duration_ms=round((time.perf_counter() - started) * 1000, 1),
        )
        return response


def create_server(classifier: BaseClassifier, port: int) -> tuple[grpc.Server, health.HealthServicer, int]:
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=8))
    pb_grpc.add_ClassifierServiceServicer_to_server(ClassifierServicer(classifier), server)

    health_servicer = health.HealthServicer()
    health_pb2_grpc.add_HealthServicer_to_server(health_servicer, server)
    serving = health_pb2.HealthCheckResponse.SERVING
    health_servicer.set("", serving)
    health_servicer.set(SERVICE_NAME, serving)

    reflection.enable_server_reflection(
        (SERVICE_NAME, health_pb2.DESCRIPTOR.services_by_name["Health"].full_name, reflection.SERVICE_NAME),
        server,
    )
    bound = server.add_insecure_port(f"0.0.0.0:{port}")
    if bound == 0:
        raise SystemExit(f"0.0.0.0:{port} adresine bağlanılamadı")
    return server, health_servicer, bound


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stdout)
    port = int(os.environ.get("GRPC_PORT", "50051"))
    backend = os.environ.get("MODEL_BACKEND", "stub")
    try:
        classifier, info = build_classifier(backend)
        warmup_ms = warm_up(classifier)
    except Exception as exc:  # yığın izi yalnız logda; istemciye bir şey sızmaz, servis hiç açılmaz
        log_event(event="start_failed", model_backend=backend, error=str(exc)[:300])
        log.debug("açılış hatası", exc_info=True)
        sys.exit(1)

    server, health_servicer, bound = create_server(classifier, port)
    server.start()
    log_event(event="start", port=bound, model_backend=backend, model_version=classifier.model_version,
              warmup_ms=warmup_ms, **info)

    stopped = threading.Event()

    def shutdown(signum, _frame):
        health_servicer.enter_graceful_shutdown()  # health NOT_SERVING döner
        log_event(event="stop", signal=signal.Signals(signum).name)
        server.stop(grace=5).wait()
        stopped.set()

    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    while not stopped.wait(1):
        pass


if __name__ == "__main__":
    main()
