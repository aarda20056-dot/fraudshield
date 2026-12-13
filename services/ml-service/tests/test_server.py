import grpc
import pytest
from grpc_health.v1 import health_pb2, health_pb2_grpc

import classifier_pb2 as pb
import classifier_pb2_grpc as pb_grpc
from app.classifier.rule_based import RuleBasedClassifier
from app.server import MAX_TEXT_CHARS, create_server


@pytest.fixture(scope="module")
def channel():
    server, _, port = create_server(RuleBasedClassifier(), 0)  # 0: boş bir port seç
    server.start()
    with grpc.insecure_channel(f"127.0.0.1:{port}") as ch:
        yield ch
    server.stop(grace=None)


def classify(channel, text, **kw):
    req = pb.ClassifyRequest(message_id="m-1", text=text, sender="+905000000000", channel="sms", **kw)
    return pb_grpc.ClassifierServiceStub(channel).ClassifyMessage(req, timeout=2)


def test_health_serving(channel):
    stub = health_pb2_grpc.HealthStub(channel)
    for service in ("", "fraudshield.v1.ClassifierService"):
        assert stub.Check(health_pb2.HealthCheckRequest(service=service)).status == health_pb2.HealthCheckResponse.SERVING


def test_classify_fraud(channel):
    r = classify(channel, "Hesabınız bloke edildi, şifrenizi giriniz")
    assert r.label == pb.LABEL_FRAUD
    assert r.model_version == "stub-0.1"
    assert set(r.probabilities) == {"normal", "advertisement", "fraud"}
    assert r.triggers and all(t.pattern_code for t in r.triggers)


def test_classify_normal_has_no_unspecified_label(channel):
    r = classify(channel, "Yarın görüşürüz")
    assert r.label == pb.LABEL_NORMAL and r.label != pb.LABEL_UNSPECIFIED
    assert list(r.triggers) == []


@pytest.mark.parametrize("text", ["", "   \n\t"])
def test_empty_text_is_invalid_argument(channel, text):
    with pytest.raises(grpc.RpcError) as err:
        classify(channel, text)
    assert err.value.code() == grpc.StatusCode.INVALID_ARGUMENT


def test_long_text_is_truncated_not_rejected(channel):
    r = classify(channel, "a" * (MAX_TEXT_CHARS + 500) + " şifrenizi giriniz")
    assert r.label == pb.LABEL_NORMAL  # kalıp 2.000 karakterin dışında kaldı
