# 17 — API Contracts & Internal Interfaces

## Public API (untuk frontend & PWA)

### Auth
- `POST /auth/magic-link` → kirim email
- `GET /auth/me` → user + role + preferensi

### Locations
- `GET /locations/search?q=` → kelurahan (adm4)
- `POST /locations` → simpan lokasi user (geom + radius)
- `GET /locations/me` → lokasi aktif

### Alerts
- `GET /alerts?bbox=` atau `?kelurahan=` → daftar alert aktif
- `POST /alerts/subscribe` → opt-in channel
- `DELETE /alerts/subscribe` → unsubscribe

### Reports
- `POST /reports` → kirim laporan (geom, type, photo, desc)
- `GET /reports?bbox=` → laporan di area

### Map Layers
- `GET /layers/flood` → GeoJSON flood polygons
- `GET /layers/earthquakes` → gempa terbaru
- `GET /layers/reports` → laporan

## Internal Events (async)
- `flood.polygon.created` → risk-engine + alert-service
- `bmkg.earthquake.detected` → alert-service jika M≥5
- `report.verified` → risk-engine
- `alert.level.escalated` → notification-worker

## Data Contracts (contoh)
```json
{
  "type": "flood.polygon.created",
  "polygon_id": "uuid",
  "area_km2": 2.4,
  "confidence": 0.82,
  "geom": "...",
  "scene_date": "2026-12-11T08:00:00Z"
}
```

Semua endpoint punya OpenAPI spec di `/docs` (FastAPI auto).
