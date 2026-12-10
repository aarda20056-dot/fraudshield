#!/usr/bin/env sh
# K1-01: classifier.proto dosyasından Python stub'larını üretir.
# Çıktı: services/ml-service/gen/classifier_pb2.py ve classifier_pb2_grpc.py
# Üretilen dosyalar git'e girmez. gen/ klasörü PYTHONPATH'e eklenir, çünkü
# classifier_pb2_grpc.py "import classifier_pb2" diye mutlak içe aktarma yapar.
#
# Kullanım (depo kökünden ya da başka bir yerden): sh services/ml-service/scripts/gen_proto.sh
# Farklı bir yorumlayıcı için: PYTHON=.venv/Scripts/python sh services/ml-service/scripts/gen_proto.sh
set -eu

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"

PYTHON="${PYTHON:-python}"
OUT=services/ml-service/gen

mkdir -p "$OUT"
"$PYTHON" -m grpc_tools.protoc \
  -I contracts/proto \
  --python_out="$OUT" \
  --grpc_python_out="$OUT" \
  contracts/proto/classifier.proto

echo "Stub'lar üretildi: $OUT/classifier_pb2.py, $OUT/classifier_pb2_grpc.py"
