# Hata eşleme denemesi, 2026-12-20T11:22:05.290Z

Ana dal 112c74ce, izole Compose, demo seed, MODEL_BACKEND=real (v1.0) ve SAFE_BROWSING_MODE=live. Ölçümü gateway/scripts/integration-evidence.mjs aldı. Beklenen değerler için docs/api-conventions.md §6.

| Durum | Gateway yanıtı | Süre | Kayıt |
|---|---|---|---|
| ml-service kapalı (stop) | 503 ML_UNAVAILABLE | 2009 ms | yazılmadı |
| ml-service yanıt vermiyor (pause) | 504 ML_TIMEOUT | 2008 ms | yazılmadı |
| link-check kapalı (stop) | 200 | 3037 ms | verdict unknown, source null |
| notification kapalı (stop), yüksek risk | 200 | 2038 ms | riskLevel high, familyNotified false |
| complaint-soap kapalı (stop) | 502 COMPLAINT_SERVICE_UNAVAILABLE | 4059 ms | ihbar failed |
| complaint-soap açıldı, aynı mesaj | 200 | 48 ms | ihbar received |
| failed olmayan ihbarın tekrarı | 409 COMPLAINT_ALREADY_EXISTS | 17 ms | değişmedi |
| complaint-soap yanıt vermiyor (pause) | 504 COMPLAINT_SERVICE_TIMEOUT | 5022 ms | ihbar failed |
