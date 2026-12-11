# 09 — Implementation Roadmap (Phases)

## Fase 0 — Setup (1–2 hari)
- Repo monorepo atau terpisah frontend/backend.
- Docker Compose untuk Postgres+PostGIS + Redis.
- Cloudflare Pages project + Workers skeleton.
- Auth dasar.
- Acceptance: bisa login & lihat peta kosong MapLibre.

## Fase 1 — Peta + Data Dasar (3–5 hari)
- Integrasi BMKG gempa & cuaca → muncul di peta.
- Schema PostGIS lengkap.
- Layer control.
- Acceptance: gempa BMKG real-time di peta, cuaca per kelurahan bisa diquery.

## Fase 2 — Sentinel-1 Pipeline (5–7 hari)
- Script processing lengkap.
- Cron / job untuk hotspot.
- Polygon muncul sebagai layer di MapLibre.
- Acceptance: satu flood polygon dari scene nyata muncul di peta.

## Fase 3 — Reporting & Roles (3–4 hari)
- Form lapor.
- Verifikasi oleh volunteer/official.
- Role-based access.
- Acceptance: laporan muncul di peta dengan status.

## Fase 4 — Alerting System (5–7 hari)
- Opt-in lokasi + preferensi.
- Web Push.
- WhatsApp integration.
- Eskalasi bertingkat.
- Acceptance: user di kelurahan tertentu menerima Push + WhatsApp sesuai level.

## Fase 5 — PWA + Polish UI (3–4 hari)
- Service worker, installable.
- Semua states UI.
- Mobile bottom nav sempurna.
- Acceptance: bisa diinstall di HP, offline partial, semua layar sesuai design system.

## Fase 6 — Dashboard Resmi & Recovery (opsional)
- Publish alert resmi.
- Tracking recovery sederhana.

Setiap fase punya acceptance criteria yang harus lulus sebelum lanjut.
