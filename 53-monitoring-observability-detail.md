# 53 — Monitoring & Observability Detail

## Metrics Utama
- Alert delivery success rate per channel
- CDSE download success rate
- BMKG API latency & error rate
- Cache hit ratio (edge & Redis)
- p95 latency alert list
- DLQ size

## Logging
- Structured JSON logs.
- Correlation ID per request.
- Tidak log data pribadi user.

## Alerting Internal
- Error rate > 5% → notifikasi admin.
- DLQ > 100 → notifikasi.
- CDSE down > 15 menit → notifikasi.

## Tools (rekomendasi)
- Cloudflare Analytics (edge)
- Prometheus + Grafana (origin) atau sederhana dengan logs
- Optional: Sentry untuk frontend error

## Dashboard Minimal
- Status semua dependency (BMKG, CDSE, WhatsApp)
- Jumlah alert aktif
- Delivery success 24 jam terakhir
