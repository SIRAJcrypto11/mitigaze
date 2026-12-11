# 02 — Architecture & Tech Stack

## Arsitektur Tinggi
```
[User PWA/Web] ← Cloudflare Pages + Workers
        ↓
[API Gateway / FastAPI] ← Hostinger VPS
        ↓
[PostgreSQL + PostGIS] + [Redis optional]
        ↓
[Processing Jobs] ← Python (Rasterio, GeoPandas, SNAP-compatible)
        ↓
[External Data]
  - Copernicus / Sentinel Hub (Sentinel-1 GRD)
  - BMKG public APIs
  - OpenStreetMap / OpenAerialMap
  - WhatsApp Business API / Gateway
```

## Stack yang Dipilih (sesuai Hostinger + Cloudflare)

| Layer | Teknologi | Alasan |
|-------|-----------|--------|
| Frontend | Next.js (App Router) + TypeScript + Tailwind + MapLibre GL JS | PWA mudah, Cloudflare Pages native |
| Map | MapLibre GL + vector tiles (OpenFreeMap / self-hosted / PMTiles) | Open source, performa baik |
| Backend | FastAPI (Python) | Mudah untuk geospatial + ML |
| Database | PostgreSQL + PostGIS di Hostinger | Spatial query native |
| Cache/Edge | Cloudflare Workers + KV / R2 | Alert delivery, tile proxy, caching |
| Auth | NextAuth.js atau simple JWT + magic link | Cukup untuk opt-in |
| Processing | Python + Rasterio + GeoPandas + GDAL (di VPS) | Pipeline Sentinel-1 |
| Queue | Celery + Redis atau simple cron + table jobs | Cukup di Hostinger |
| Alert | WhatsApp Cloud API (via BSP resmi) + Web Push + Email (Resend/SES) | Channel utama Indonesia |

## Referensi Boilerplate / Open Source
- MapLibre + Next.js: pulse-world-monitor, Hazr
- PostGIS + MapLibre: gratis-gis
- Disaster reporting: resq-disaster-platform, Emergency_Management_and_Coordination_System
- SAR flood: FLOODPY, Sentinel1-Flood-Finder, UN-SPIDER notebooks
- Community: PetaBencana / SITI OSS (inspirasi, jangan copy langsung)

## Deployment
- Frontend: Cloudflare Pages (git push → deploy)
- Backend + DB + Processing: Hostinger VPS (Docker Compose disarankan)
- Domain + SSL: Cloudflare
- File besar (GeoTIFF sementara): Cloudflare R2

## Prinsip
- Semua processing berat di VPS, bukan di edge.
- Tile dan static di Cloudflare.
- PWA service worker untuk cache peta dasar + alert terakhir.
