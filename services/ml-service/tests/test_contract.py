"""K1-11: sözleşme testi (contracts/proto/classifier.proto).

1. gen/ altındaki üretilmiş stub'lar sözleşme dosyasıyla aynı mı (alan adları, numaraları, enum değerleri)?
2. Servisin her yanıtı sözleşmedeki kurallara uyuyor mu? LABEL_UNSPECIFIED dönmez, risk_score 0-100,
   olasılık anahtarları üç sınıf ve toplamı 1, her tetikleyicide pattern_code dolu ve kalıp listesindeki
   kayıtla (categorySlug, weight) tutarlı, term metnin içinde geçiyor.
Kural tabanlı sınıflandırıcıyla her yerde (CI dahil), gerçek modelle model dosyası varsa çalışır.
"""
import json
import re
from pathlib import Path

import grpc
import pytest

import classifier_pb2 as pb
import classifier_pb2_grpc as pb_grpc
from app.classifier.patterns import load_pattern_file
from app.classifier.rule_based import RuleBasedClassifier
from app.server import create_server

SERVICE_DIR = Path(__file__).resolve().parents[1]
PROTO = (SERVICE_DIR.parents[1] / "contracts" / "proto" / "classifier.proto").read_text(encoding="utf-8")
CATALOG = {r["code"]: r for r in json.loads((SERVICE_DIR / "patterns" / "scam_patterns.json").read_text(encoding="utf-8"))}
GOLDEN = json.loads((SERVICE_DIR / "tests" / "golden_messages.json").read_text(encoding="utf-8"))["messages"]
MODEL_DIR = SERVICE_DIR / "models"
HAS_MODEL = (MODEL_DIR / "v1.0" / "model.joblib").exists()
TEXTS = [m["text"] for m in GOLDEN] + ["x", "a" * 2500]


def proto_block(kind, name):
    match = re.search(rf"^{kind} {name} \{{(.*?)^\}}", PROTO, re.S | re.M)
    assert match, f"{kind} {name} sözleşmede yok"
    return match.group(1)


def proto_fields(name):
    body = proto_block("message", name)
    return {f: int(n) for f, n in re.findall(r"^\s*(?:repeated\s+\w+|map<[^>]+>|\w+)\s+(\w+)\s*=\s*(\d+);", body, re.M)}


@pytest.mark.parametrize("message", ["ClassifyRequest", "ClassifyResponse", "Trigger"])
def test_generated_stub_matches_contract(message):
    generated = {f.name: f.number for f in getattr(pb, message).DESCRIPTOR.fields}
    assert generated == proto_fields(message)


def test_label_enum_matches_contract():
    contract = {n: int(v) for n, v in re.findall(r"(LABEL_\w+)\s*=\s*(\d+);", proto_block("enum", "Label"))}
    assert {v.name: v.number for v in pb.Label.DESCRIPTOR.values} == contract
    assert pb.DESCRIPTOR.package == "fraudshield.v1"
    service = pb.DESCRIPTOR.services_by_name["ClassifierService"]
    assert [m.name for m in service.methods] == ["ClassifyMessage"]


def make_classifier(kind):
    if kind == "rule_based":
        return RuleBasedClassifier()
    if not HAS_MODEL:
        pytest.skip("models/v1.0 yok")
    from app.classifier.tfidf_lr import TfidfLrClassifier, load_model

    return TfidfLrClassifier(load_model(MODEL_DIR, "v1.0"), load_pattern_file(), "v1.0")


@pytest.fixture(scope="module", params=["rule_based", "real"])
def stub(request):
    server, _, port = create_server(make_classifier(request.param), 0)
    server.start()
    with grpc.insecure_channel(f"127.0.0.1:{port}") as channel:
        yield request.param, pb_grpc.ClassifierServiceStub(channel)
    server.stop(grace=None)


def test_every_response_follows_contract(stub):
    kind, client = stub
    seen_triggers = 0
    for i, text in enumerate(TEXTS):
        r = client.ClassifyMessage(pb.ClassifyRequest(message_id=f"contract-{i}", text=text, channel="sms"), timeout=2)
        assert r.label != pb.LABEL_UNSPECIFIED
        assert 0 <= r.risk_score <= 100
        assert set(r.probabilities) == {"normal", "advertisement", "fraud"}
        assert all(0 <= v <= 1 for v in r.probabilities.values())
        assert abs(sum(r.probabilities.values()) - 1) < 1e-6
        assert r.model_version
        for t in r.triggers:
            seen_triggers += 1
            assert t.pattern_code, f"{kind}: pattern_code boş"
            if kind == "real":
                rec = CATALOG[t.pattern_code]
                assert rec["isActive"] and t.category == rec["categorySlug"]
                assert t.weight == pytest.approx(rec["weight"])
                assert t.term and t.term in text
    assert seen_triggers > 0
