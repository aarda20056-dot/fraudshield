# Hata eşleme denemesi, 2026-12-15T17:05:40.527Z

Gateway'in HTTP ucundan, çalışan compose yığınında. Beklenen değerler: `docs/api-conventions.md` §6.

| Durum | Gateway yanıtı | Süre | Kayıt |
|---|---|---|---|
| ml-service kapalı (stop) | 503 ML_UNAVAILABLE | 2027 ms | yazılmadı |
| ml-service yanıt vermiyor (pause) | 504 ML_TIMEOUT | 2011 ms | yazılmadı |
| link-check kapalı (stop) | 200 | 3143 ms | verdict unknown, source null |
| notification kapalı (stop), yüksek risk | 200 | 2117 ms | riskLevel high, familyNotified false |
| complaint-soap kapalı (stop) | 502 COMPLAINT_SERVICE_UNAVAILABLE | 5083 ms | ihbar failed |
| complaint-soap açıldı, aynı mesaj | 200 | 125 ms | ihbar received |
| failed olmayan ihbarın tekrarı | 409 COMPLAINT_ALREADY_EXISTS | 87 ms | değişmedi |
| complaint-soap yanıt vermiyor (pause) | 504 COMPLAINT_SERVICE_TIMEOUT | 5058 ms | ihbar failed |
