# 42 — Edge + Open Data Integration Roadmap

## Fase MVP (Showcase)
- Edge: Cloudflare Pages + Service Worker offline cache.
- Data: Sentinel-1 + BMKG + OSM buildings (sederhana) + JRC permanent water (sample tile).

## Fase 2
- Workers untuk alert cache per kelurahan.
- HAND + DEM tile untuk terrain constraint.
- Historical flood dari Flood Explorer sebagai baseline risk.

## Fase 3
- Full edge geo-filter.
- Push fan-out di Workers.
- Multi-AOI dengan data open source lengkap.

## Storage Estimate (per AOI 50x50 km)
- DEM/HAND 30m: ~50–100 MB
- JRC water mask: ~20–50 MB
- OSM extract: ~10–50 MB
- Flood polygons historis: kecil (vector)

## Priority Open Data untuk Implementasi
1. JRC Global Surface Water (permanent mask)
2. Copernicus DEM / Global HAND
3. OSM buildings + roads
4. Administrative boundaries + adm4 codes
5. Historical flood (Flood Explorer)
