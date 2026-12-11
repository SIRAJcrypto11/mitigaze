# 11 — Microservices Architecture (Detail)

## Prinsip
Mulai modular monorepo yang bisa dipecah jadi microservices. Setiap service punya tanggung jawab tunggal, database sendiri (atau schema terpisah), dan bisa di-scale independen. Komunikasi async via message queue untuk tugas berat.

## Service Breakdown

| Service | Tanggung Jawab | Stack | Database |
|---------|----------------|-------|----------|
| **api-gateway** | Auth, rate limit, routing, CORS | Cloudflare Workers + FastAPI | - |
| **user-service** | Auth, profile, roles, preferensi alert | FastAPI | users, alert_preferences |
| **location-service** | Geocoding kelurahan, GPS, radius | FastAPI + PostGIS | user_locations |
| **bmkg-service** | Polling cuaca, gempa, nowcast; normalisasi | FastAPI + Celery | bmkg_events, weather_forecasts |
| **satellite-service** | Query/download Sentinel-1, trigger processing | FastAPI + Celery | satellite_scenes |
| **flood-processor** | Pipeline SAR → polygon (CPU heavy) | Python + Rasterio | flood_polygons |
| **risk-engine** | Fusion data → risk score, predictive | FastAPI + simple ML | risk_scores |
| **alert-service** | Eskalasi, delivery multi-channel | FastAPI + Workers | alerts, alert_deliveries |
| **report-service** | Laporan warga, verifikasi | FastAPI | reports |
| **map-tile-service** | Vector/raster tiles, proxy | Cloudflare Workers + tippecanoe / Martin | - |
| **notification-worker** | WhatsApp, Push, Email async | Celery + Workers | - |

## Komunikasi
- **Sync**: HTTP/REST antar service untuk query ringan (via internal network atau Cloudflare).
- **Async**: Redis / RabbitMQ / Postgres LISTEN-NOTIFY untuk job berat (processing SAR, alert massal, risk calculation).
- **Event-driven**: Saat flood polygon baru masuk → emit event → risk-engine & alert-service bereaksi.

## Deployment di Hostinger + Cloudflare
- Docker Compose di VPS untuk semua backend services + Postgres + Redis.
- Cloudflare Workers untuk gateway, push delivery, tile proxy, edge caching.
- Scale vertical dulu (VPS lebih besar), horizontal nanti dengan multiple containers.

## Observability (wajib)
- Structured logging (JSON) ke stdout → Loki atau simple file.
- Metrics: Prometheus + Grafana (atau Cloudflare Analytics).
- Tracing: OpenTelemetry (opsional awal).
- Health checks per service + alert jika service down.

## Resilience Patterns
- Circuit breaker ke BMKG/CDSE.
- Retry + exponential backoff.
- Dead letter queue untuk alert gagal.
- Idempotency key untuk delivery.
- Graceful degradation: jika satellite down, tetap jalan dengan BMKG + community.
