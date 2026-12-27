# Teslim paketi (ORT-08, #68)

Teslim: proje iki dersin hocasına yüz yüze sunulur, her ders için bir PDF rapor verilir ([`instructor-answers.md`](../instructor-answers.md) §6). Kaynak kod ve pano herkese açık bağlantıyla paylaşılır.

| Parça | Yer |
|---|---|
| Kaynak kod | <https://github.com/aarda20056-dot/fraudshield> |
| Proje panosu | <https://trello.com/b/8bDoitUd> |
| Kurulum ve bilinen sorunlar | [`README.md`](../../README.md), [`.env.example`](../../.env.example) |
| Sözleşmeler (REST, gRPC, SOAP) | [`contracts/`](../../contracts/) |
| SOA raporu (YZM 3219, 28.12.2026) | [`soa-raporu.pdf`](soa-raporu.pdf), kaynağı [`soa-report.md`](../soa-report.md) |
| NoSQL raporu (YZM 3101, 30.12.2026) | [`nosql-raporu.pdf`](nosql-raporu.pdf), kaynağı [`report.md`](../nosql/report.md) |
| Sunum akışı ve konuşma metni | [`sunum-akisi.md`](sunum-akisi.md) |
| Yedek demo videosu | [`yedek-demo.mp4`](yedek-demo.mp4) |
| Kanıt tablosu | [`evidence-table.md`](../evidence-table.md), dosyalar [`docs/evidence/`](../evidence/) |
| Ekran görüntüleri | [`docs/screenshots/`](../screenshots/README.md) |

PDF'ler 2026-12-27'de üretildi: NoSQL raporu `main` 31d1f52'deki kaynaktan, SOA raporu `v1.0-rc2`'ye göre güncellenen son hâlinden. Rapor değişirse yeniden üretin:

```bash
bash docs/report/build-pdf.sh "$(pwd)/docs/delivery/soa-raporu.pdf"
bash docs/nosql/build-pdf.sh "$(pwd)/docs/delivery/nosql-raporu.pdf"
```

## Teslimden önce ekibin tamamlayacakları

- [ ] Teslimi yapacak kişi ve yedeği belirlenir.
- [ ] Slaytların son hâli bu klasöre konur.
- [ ] Slaytlarla tam süreli prova yapılır, demo ikinci bilgisayarda bir kez çalıştırılır.
- [ ] `v1.0` etiketi atılır.
- [ ] İki dersin teslim onayı bu dosyaya yazılır.
