# 35 — Dokumentasi Sistem & Teknologi (Master Index)

## Struktur Dokumentasi di Repo
- `00`–`10`: Visi, arsitektur, pipeline, alerting, UI dasar, roadmap
- `11`–`15`: Microservices, BMKG detail, satellite advanced, beyond, ops
- `16`–`22`: Failure modes, API contracts, Indonesia integrations, WhatsApp, testing, risk, legal
- `23`–`30`: Branding, tokens, components, mobile, desktop, navigation, icons, quality gates
- `31`–`35`: Validasi BMKG, DB geospasial, diferensiasi, kemampuan beyond, master docs (file ini)

## Teknologi Stack Final
- Frontend: Next.js (App Router) + TypeScript + Tailwind + MapLibre GL JS + PWA
- Backend: FastAPI (Python) microservices modular
- DB: PostgreSQL + PostGIS
- Queue: Celery + Redis
- Processing: Rasterio, GeoPandas, scikit-image
- Edge: Cloudflare Pages + Workers + R2
- Alert: Web Push + WhatsApp Cloud API + Email
- Data: Sentinel-1 (CDSE), BMKG, OSM, Copernicus DEM

## Cara Agent Membaca
1. Baca README.md
2. Ikuti roadmap di 09
3. Implementasi sesuai file terkait (mis. UI dari 23–30, pipeline dari 13 + 31, DB dari 32)
4. Cek quality gates di 30 sebelum selesai

## Status
Semua plan sudah self-contained. Tidak ada celah besar yang tersisa untuk MVP showcase EKRAF.
