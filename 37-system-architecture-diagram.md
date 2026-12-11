# 37 — System Architecture Diagram & Service Communication (Detail)

## High-Level Flow
```
User (PWA)
   ↓
Cloudflare Pages / Workers (edge)
   ↓
API Gateway (FastAPI)
   ↓
┌────────────┬─────────────┬────────────┐
│ bmkg-service│satellite-svc │risk-engine  │
│             │              │             │
│ alert-svc   │flood-proc   │report-svc   │
└────────────┴─────────────┴────────────┘
   ↓
PostgreSQL + PostGIS + Redis
   ↓
Cloudflare R2 (raw scenes + backups)
```

## Communication Patterns
- **Sync**: Frontend ↔ API Gateway (REST + OpenAPI).
- **Async**: Event bus (Redis streams atau Celery) antar service.
  - `flood.polygon.created` → risk-engine + alert-service
  - `bmkg.event.detected` → risk-engine
  - `report.created` → verification + risk-engine
- **Polling**: bmkg-service poll BMKG dengan rate limit awareness.
- **Scheduled**: satellite-service cek scene baru setiap 6–12 jam per AOI.

## Resilience
- Setiap service independent.
- Circuit breaker di bmkg-service dan satellite-service.
- Dead letter queue untuk alert delivery.
- Health check + readiness probe.

## Deployment
- Frontend: Cloudflare Pages.
- Backend services: Docker di Hostinger VPS (bisa multi-container).
- DB: Postgres + PostGIS di VPS yang sama (atau managed nanti).
- Queue & cache: Redis di VPS.
