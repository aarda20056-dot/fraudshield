"""K1-08: gerçek model yükleme, MongoDB kalıp deposu ve açılış davranışı.

MongoDB yerine sahte bir istemci kullanılır (pymongo'nun find/sort/close yüzeyi); gerçek
mongo:7.0 ile kalıp deposu testi K1-11'de. Gerçek model gerektiren testler model dosyası
(models/v1.0, git dışı) yoksa atlanır.
"""
import json
from pathlib import Path

import grpc
import pytest
from grpc_health.v1 import health_pb2, health_pb2_grpc
from pymongo.errors import ServerSelectionTimeoutError

import classifier_pb2 as pb
import classifier_pb2_grpc as pb_grpc
from app import server as srv
from app.classifier.tfidf_lr import ModelLoadError, load_model
from app.pattern_store import PatternStoreError, fetch_active, load_active_patterns

SERVICE_DIR = Path(__file__).resolve().parents[1]
MODEL_DIR = SERVICE_DIR / "models"
HAS_MODEL = (MODEL_DIR / "v1.0" / "model.joblib").exists()
needs_model = pytest.mark.skipif(not HAS_MODEL, reason="models/v1.0 yok (git dışı; python -m training.train)")

RECORDS = json.loads((SERVICE_DIR / "patterns" / "scam_patterns.json").read_text(encoding="utf-8"))


class FakeCursor(list):
    def sort(self, key, direction):
        return FakeCursor(sorted(self, key=lambda r: r[key], reverse=direction < 0))


class FakeCollection:
    def __init__(self, records):
        self.records = records
        self.queries = []

    def find(self, query, projection):
        self.queries.append((query, projection))
        keep = [k for k, v in projection.items() if v]
        return FakeCursor({k: r[k] for k in keep if k in r} for r in self.records if all(r.get(k) == v for k, v in query.items()))


class FakeClient:
    def __init__(self, records=None, error=None):
        self.collection = FakeCollection(records or [])
        self.error = error
        self.closed = False
        self.uri = None

    def __call__(self, uri, **options):  # MongoClient(uri, ...) yerine
        self.uri, self.options = uri, options
        return self

    def __getitem__(self, name):
        if self.error:
            raise self.error
        assert name in ("fraudshield", "scam_patterns")
        return self if name == "fraudshield" else self.collection

    def close(self):
        self.closed = True


def with_extra_fields(records):
    # seed belgelerinde _id ve createdAt gibi alanlar da var; projeksiyon yalnız altı alanı alır
    return [{"_id": i, "createdAt": "2026-12-01", **r} for i, r in enumerate(records)]


def test_store_loads_only_active_patterns_and_closes_client():
    client = FakeClient(with_extra_fields(RECORDS))
    patterns = load_active_patterns("mongodb://ml_service:x@mongo:27017/fraudshield", client_factory=client)
    assert len(patterns) == sum(r["isActive"] for r in RECORDS)
    assert "CRED-002" not in {p.code for p in patterns}  # isActive: false
    query, projection = client.collection.queries[0]
    assert query == {"isActive": True} and projection["_id"] == 0
    assert client.closed and client.options["serverSelectionTimeoutMS"] > 0


@pytest.mark.parametrize(
    ("client", "uri", "message"),
    [
        (FakeClient([]), "mongodb://x", "etkin kalıp yok"),
        (FakeClient(error=ServerSelectionTimeoutError("mongo:27017 timed out")), "mongodb://x", "ServerSelectionTimeoutError"),
        (FakeClient([{**RECORDS[0], "weight": 5}]), "mongodb://x", "geçersiz"),
        (FakeClient(RECORDS), "", "MONGO_URI"),
    ],
)
def test_store_errors_stop_startup(client, uri, message):
    with pytest.raises(PatternStoreError, match=message):
        load_active_patterns(uri, client_factory=client)


def test_fetch_active_sorts_by_code():
    cursor = fetch_active(FakeCollection([{**r} for r in reversed(RECORDS)]))
    assert [r["code"] for r in cursor] == sorted(r["code"] for r in RECORDS if r["isActive"])


@pytest.mark.parametrize("version", ["", "v1", "../v1.0", "v1.0/../../x", "latest"])
def test_load_model_refuses_bad_versions(tmp_path, version):
    with pytest.raises(ModelLoadError, match="v<sayı>.<sayı>"):
        load_model(tmp_path, version)


def test_load_model_needs_files_and_matching_metadata(tmp_path):
    with pytest.raises(ModelLoadError, match="yok"):
        load_model(tmp_path, "v9.9")
    folder = tmp_path / "v9.9"
    folder.mkdir()
    (folder / "model.joblib").write_bytes(b"")
    (folder / "metadata.json").write_text(json.dumps({"version": "v9.8", "sklearnVersion": "0"}), encoding="utf-8")
    with pytest.raises(ModelLoadError, match="beklenen 'v9.9'"):
        load_model(tmp_path, "v9.9")
    (folder / "metadata.json").write_text(json.dumps({"version": "v9.9", "sklearnVersion": "0.0"}), encoding="utf-8")
    with pytest.raises(ModelLoadError, match="scikit-learn"):
        load_model(tmp_path, "v9.9")


def test_unknown_backend_and_missing_model_are_startup_errors(tmp_path):
    with pytest.raises(srv.StartupError, match="bilinmeyen"):
        srv.build_classifier("bert")
    with pytest.raises(srv.StartupError, match="yok"):
        srv.build_classifier("real", {"MODEL_DIR": str(tmp_path), "MODEL_VERSION": "v1.0", "MONGO_URI": "mongodb://x"})


def test_main_exits_1_without_model(tmp_path, monkeypatch, caplog):
    monkeypatch.setenv("MODEL_BACKEND", "real")
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setenv("GRPC_PORT", "0")
    caplog.set_level("INFO", logger="ml-service")
    with pytest.raises(SystemExit) as exit_info:
        srv.main()
    assert exit_info.value.code == 1
    line = json.loads(caplog.records[-1].getMessage())
    assert line["event"] == "start_failed" and line["model_backend"] == "real"


@pytest.fixture(scope="module")
def real_channel():
    if not HAS_MODEL:
        pytest.skip("models/v1.0 yok")
    import app.pattern_store as store

    client = FakeClient(with_extra_fields(RECORDS))
    original = store.MongoClient
    store.load_active_patterns.__kwdefaults__["client_factory"] = client
    try:
        classifier, info = srv.build_classifier("real", {"MODEL_DIR": str(MODEL_DIR), "MODEL_VERSION": "v1.0", "MONGO_URI": "mongodb://x"})
    finally:
        store.load_active_patterns.__kwdefaults__["client_factory"] = original
    assert info == {"patterns": 70, "pattern_source": "mongodb:scam_patterns"}
    assert srv.warm_up(classifier) >= 0
    server, _, port = srv.create_server(classifier, 0)
    server.start()
    with grpc.insecure_channel(f"127.0.0.1:{port}") as channel:
        yield channel
    server.stop(grace=None)


@needs_model
def test_real_backend_over_grpc(real_channel):
    health = health_pb2_grpc.HealthStub(real_channel).Check(health_pb2.HealthCheckRequest(service=""))
    assert health.status == health_pb2.HealthCheckResponse.SERVING
    stub = pb_grpc.ClassifierServiceStub(real_channel)
    text = "Kargonuz teslim edilemedi. 24 saat icinde adresinizi guncelleyin, aksi halde iade edilecektir."
    r = stub.ClassifyMessage(pb.ClassifyRequest(message_id="m-real-1", text=text, sender="+905000000000", channel="sms"), timeout=2)
    assert r.label == pb.LABEL_FRAUD and r.model_version == "v1.0"
    assert set(r.probabilities) == {"normal", "advertisement", "fraud"}
    assert abs(sum(r.probabilities.values()) - 1) < 1e-6
    assert r.triggers and all(t.pattern_code and t.term in text for t in r.triggers)
    codes = {rec["code"] for rec in RECORDS}
    assert {t.pattern_code for t in r.triggers} <= codes


@needs_model
@pytest.mark.parametrize("channel_name", ["sms", "whatsapp", "email"])
def test_real_backend_normal_message(real_channel, channel_name):
    stub = pb_grpc.ClassifierServiceStub(real_channel)
    r = stub.ClassifyMessage(pb.ClassifyRequest(message_id="m-real-2", text="Aksam yemege geliyorum, ekmek alayim mi?", channel=channel_name), timeout=2)
    assert r.label == pb.LABEL_NORMAL and r.risk_score < 40 and not r.triggers


@needs_model
def test_real_backend_empty_text_is_invalid_argument(real_channel):
    stub = pb_grpc.ClassifierServiceStub(real_channel)
    with pytest.raises(grpc.RpcError) as error:
        stub.ClassifyMessage(pb.ClassifyRequest(message_id="m-real-3", text="   "), timeout=2)
    assert error.value.code() == grpc.StatusCode.INVALID_ARGUMENT


def test_check_patterns_compare_reports_differences():
    import sys

    sys.path.insert(0, str(SERVICE_DIR / "scripts"))
    import check_patterns

    same = [{**r} for r in RECORDS]
    assert check_patterns.compare(RECORDS, same) == []
    changed = same[1:] + [{"code": "URG-999", "categorySlug": "urgency", "type": "keyword", "pattern": "x", "weight": 0.1, "isActive": True}]
    changed[0] = {**changed[0], "isActive": not changed[0]["isActive"]}
    problems = check_patterns.compare(RECORDS, changed)
    assert f"yalnız dosyada: {RECORDS[0]['code']}" in problems
    assert "yalnız koleksiyonda: URG-999" in problems
    assert any(p.startswith(f"{changed[0]['code']}.isActive") for p in problems)
