"""K1-11: kalıp deposu testi, geçici bir mongo:7.0 konteyneriyle.

Gerçek bir MongoDB'ye karşı denenenler:
- yalnızca isActive: true kayıtlar yüklenir, fazladan alanlar (_id, createdAt) yok sayılır;
- koleksiyon boşsa ya da yalnızca etkin olmayan kayıt varsa servis açılmaz (StartupError → çıkış 1,
  health hiçbir zaman SERVING olmaz; grpc-contract.md);
- MongoDB'ye ulaşılamıyorsa servis açılmaz;
- geçersiz bir kayıt açılışı durdurur;
- tam kalıp listesiyle gerçek model açılır ve tetikleyiciler bu koleksiyondaki kodlardan gelir.

Konteyner yalnızca Docker çalışıyorsa ve mongo:7.0 imajı bilgisayarda zaten varsa başlatılır;
imaj indirilmez. Yoksa testler atlanır (CI dahil).
"""
import json
import shutil
import subprocess
import time
from pathlib import Path

import grpc
import pytest
from grpc_health.v1 import health_pb2, health_pb2_grpc
from pymongo import MongoClient

import classifier_pb2 as pb
import classifier_pb2_grpc as pb_grpc
from app import server as srv
from app.pattern_store import COLLECTION, DB_NAME, PatternStoreError, load_active_patterns

SERVICE_DIR = Path(__file__).resolve().parents[1]
RECORDS = json.loads((SERVICE_DIR / "patterns" / "scam_patterns.json").read_text(encoding="utf-8"))
MODEL_DIR = SERVICE_DIR / "models"
HAS_MODEL = (MODEL_DIR / "v1.0" / "model.joblib").exists()
IMAGE = "mongo:7.0"


def docker(*args, check=True):
    return subprocess.run(["docker", *args], capture_output=True, text=True, timeout=60, check=check)


def docker_ready() -> bool:
    if not shutil.which("docker"):
        return False
    try:
        return docker("image", "inspect", IMAGE, check=False).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


pytestmark = pytest.mark.skipif(not docker_ready(), reason=f"Docker çalışmıyor ya da {IMAGE} imajı yok")


@pytest.fixture(scope="module")
def mongo_uri():
    cid = docker("run", "-d", "--rm", "-p", "127.0.0.1::27017", IMAGE).stdout.strip()
    try:
        port = docker("port", cid, "27017/tcp").stdout.strip().splitlines()[0].rsplit(":", 1)[1]
        uri = f"mongodb://127.0.0.1:{port}/?directConnection=true"
        deadline = time.monotonic() + 60
        while True:
            try:
                with MongoClient(uri, serverSelectionTimeoutMS=1000) as c:
                    c.admin.command("ping")
                break
            except Exception:
                if time.monotonic() > deadline:
                    raise
                time.sleep(1)
        yield uri
    finally:
        docker("stop", cid, check=False)


@pytest.fixture
def patterns(mongo_uri):
    with MongoClient(mongo_uri) as c:
        col = c[DB_NAME][COLLECTION]
        col.delete_many({})
        yield col
        col.delete_many({})


def record(code, active=True, **extra):
    base = next(r for r in RECORDS if r["isActive"])
    return {**base, "code": code, "isActive": active, **extra}


def test_only_active_patterns_are_loaded(patterns, mongo_uri):
    patterns.insert_many([
        record("TST-002", createdAt="2026-12-19"),
        record("TST-001"),
        record("TST-003", active=False),
    ])
    loaded = load_active_patterns(mongo_uri)
    assert [p.code for p in loaded] == ["TST-001", "TST-002"]


@pytest.mark.parametrize("docs", [[], [record("TST-009", active=False)]], ids=["bos", "yalniz-pasif"])
def test_no_active_patterns_stops_startup(patterns, mongo_uri, docs):
    if docs:
        patterns.insert_many(docs)
    with pytest.raises(PatternStoreError, match="etkin kalıp yok"):
        load_active_patterns(mongo_uri)


def test_invalid_record_stops_startup(patterns, mongo_uri):
    patterns.insert_one(record("TST-010", type="regex", pattern="(kapanmayan"))
    with pytest.raises(PatternStoreError, match="geçersiz"):
        load_active_patterns(mongo_uri)


def test_unreachable_mongo_stops_startup():
    # Konteyner durdurulmuş gibi: dinlemeyen bir port. Hata metninde bağlantı dizesi olmaz.
    uri = "mongodb://ml_service:gizli@127.0.0.1:1/?directConnection=true"
    with pytest.raises(PatternStoreError) as error:
        load_active_patterns(uri, timeout_ms=500)
    assert "gizli" not in str(error.value)


@pytest.mark.skipif(not HAS_MODEL, reason="models/v1.0 yok")
def test_real_backend_with_empty_collection_does_not_start(patterns, mongo_uri):
    env = {"MODEL_DIR": str(MODEL_DIR), "MODEL_VERSION": "v1.0", "MONGO_URI": mongo_uri}
    with pytest.raises(srv.StartupError, match="etkin kalıp yok"):
        srv.build_classifier("real", env)


@pytest.mark.skipif(not HAS_MODEL, reason="models/v1.0 yok")
def test_real_backend_serves_with_patterns_from_mongo(patterns, mongo_uri):
    patterns.insert_many([dict(r) for r in RECORDS])
    env = {"MODEL_DIR": str(MODEL_DIR), "MODEL_VERSION": "v1.0", "MONGO_URI": mongo_uri}
    classifier, info = srv.build_classifier("real", env)
    active = {r["code"] for r in RECORDS if r["isActive"]}
    assert info == {"patterns": len(active), "pattern_source": f"mongodb:{COLLECTION}"}
    server, _, port = srv.create_server(classifier, 0)
    server.start()
    try:
        with grpc.insecure_channel(f"127.0.0.1:{port}") as ch:
            health = health_pb2_grpc.HealthStub(ch).Check(health_pb2.HealthCheckRequest(service=""))
            assert health.status == health_pb2.HealthCheckResponse.SERVING
            text = "Kargonuz teslim edilemedi. 24 saat icinde adresinizi guncelleyin, aksi halde iade edilecektir."
            r = pb_grpc.ClassifierServiceStub(ch).ClassifyMessage(pb.ClassifyRequest(message_id="k111-mongo", text=text), timeout=2)
            assert r.label == pb.LABEL_FRAUD and r.triggers
            assert {t.pattern_code for t in r.triggers} <= active
    finally:
        server.stop(grace=None)
