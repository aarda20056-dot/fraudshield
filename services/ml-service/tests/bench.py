"""K1-08: ClassifyMessage gecikme ve eşzamanlılık ölçümü (pytest toplamaz; elle çalıştırılır).

Servis ayaktayken (services/ml-service içinden, gen/ PYTHONPATH'te):

    PYTHONPATH=gen:. python tests/bench.py --address 127.0.0.1:50051

200 sıralı istek (p50, p95, en uzun) ve 20 paralel istek (hata sayısı) ölçer. Her çağrıya gateway
gibi 2 sn deadline verilir. Mesajlar uydurmadır; her üç sınıftan örnek içerir.
"""
from __future__ import annotations

import argparse
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

import grpc

import classifier_pb2 as pb
import classifier_pb2_grpc as pb_grpc

DEADLINE_S = 2.0
TEXTS = [
    "Aksam yemege geliyorum, ekmek alayim mi?",
    "Toplanti yarin saat 10'da, sunumu getirmeyi unutma.",
    "Sezon sonu indirimi basladi! Tum urunlerde %50 indirim. RET yazip 3434'e gonderin.",
    "Kargonuz teslim edilemedi. 24 saat icinde adresinizi guncelleyin: hxxps://kargo-teslim[.]xyz",
    "Hesabiniz bloke edildi, sifrenizi asagidaki linkten giriniz. Aksi halde islem yapilamaz.",
    "500 TL deneme bonusu hesabinda! Sinirsiz cekim icin hemen uye ol.",
    "Dogrulama kodunuz 482913. Bu kodu kimseyle paylasmayiniz.",
    "Kanka acil 3.000 TL lazim, su IBAN'a atabilir misin? Aksam geri veririm.",
]


def call(stub, i: int) -> float:
    request = pb.ClassifyRequest(message_id=f"bench-{i}", text=TEXTS[i % len(TEXTS)], channel="sms")
    started = time.perf_counter()
    stub.ClassifyMessage(request, timeout=DEADLINE_S)
    return (time.perf_counter() - started) * 1000


def percentile(values: list[float], q: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, round(q * (len(ordered) - 1)))]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--address", default="127.0.0.1:50051")
    parser.add_argument("--requests", type=int, default=200)
    parser.add_argument("--parallel", type=int, default=20)
    args = parser.parse_args()
    with grpc.insecure_channel(args.address) as channel:
        stub = pb_grpc.ClassifierServiceStub(channel)
        version = stub.ClassifyMessage(pb.ClassifyRequest(message_id="bench-warmup", text=TEXTS[0]), timeout=DEADLINE_S).model_version
        latencies = [call(stub, i) for i in range(args.requests)]
        errors = 0
        with ThreadPoolExecutor(max_workers=args.parallel) as pool:
            for future in [pool.submit(call, stub, i) for i in range(args.parallel)]:
                try:
                    future.result()
                except grpc.RpcError:
                    errors += 1
    p50, p95 = percentile(latencies, 0.50), percentile(latencies, 0.95)
    print(f"model_version {version}")
    print(f"{args.requests} sıralı istek: p50 {p50:.1f} ms, p95 {p95:.1f} ms, en uzun {max(latencies):.1f} ms, ortalama {statistics.mean(latencies):.1f} ms")
    print(f"{args.parallel} paralel istek: {errors} hata")
    ok = p95 < DEADLINE_S * 1000 and errors == 0
    print("SONUÇ:", "p95 2 sn'nin altında, paralel hatasız" if ok else "HEDEF TUTMADI")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
