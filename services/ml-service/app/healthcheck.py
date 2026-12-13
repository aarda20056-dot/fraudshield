"""Konteyner sağlık denetimi (K1-03).

grpc.health.v1.Health/Check çağırır; SERVING ise 0, değilse 1 ile çıkar.
Dockerfile'daki HEALTHCHECK bu betiği kullanır:  python -m app.healthcheck
"""
from __future__ import annotations

import os
import sys

import grpc
from grpc_health.v1 import health_pb2, health_pb2_grpc


def check(port: int, timeout: float = 2.0) -> bool:
    with grpc.insecure_channel(f"127.0.0.1:{port}") as channel:
        stub = health_pb2_grpc.HealthStub(channel)
        try:
            response = stub.Check(health_pb2.HealthCheckRequest(service=""), timeout=timeout)
        except grpc.RpcError:
            return False
    return response.status == health_pb2.HealthCheckResponse.SERVING


if __name__ == "__main__":
    sys.exit(0 if check(int(os.environ.get("GRPC_PORT", "50051"))) else 1)
