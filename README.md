# MitiGaze

**MitiGaze** — Hybrid satellite + community disaster intelligence for Indonesia.

Nama sistem: **MitiGaze**  
(Mitigasi + Gaze / melihat dari atas satelit). Mudah diingat orang Indonesia dan internasional. Domain yang cocok: mitigaze.com, mitigaze.id, miti-gaze.id

## Untuk Agent AI yang Akan Membangun

Baca **semua** file plan di root repo ini (00 sampai 15).

### File Baru (Advanced)
- `11-microservices-architecture.md` — breakdown service, komunikasi, resilience
- `12-bmkg-integration-detail.md` — endpoint akurat BMKG + strategi
- `13-satellite-pipeline-advanced.md` — CDSE, STAC, multi-evidence flood detection
- `14-beyond-human-planning.md` — fusion engine, predictive, digital twin ringan, dll.
- `15-observability-security-ops.md` — monitoring, security, scalability, backup

### Instruksi Build
- Nama produk: **MitiGaze**
- Mulai dari Fase 0 di `09-implementation-roadmap-phases.md`
- Ikuti microservices di 11, pipeline di 13, BMKG di 12
- Jangan skip acceptance criteria
- Alert hanya opt-in + geofencing

Semua rencana sudah mencakup arsitektur microservices, integrasi BMKG detail, pipeline satelit lengkap, dan sistem yang lebih cerdas dari perencanaan biasa.

---

## Menjalankan full-stack (implementasi)

| Bagian | Lokasi | Stack |
|---|---|---|
| API | apps/api | FastAPI, asyncpg, PostGIS 3.5, Redis (lihat apps/api/README.md) |
| Web/PWA | apps/web | Next.js 16 App Router, TypeScript, Tailwind v4, MapLibre GL, Geist |

```bash
# API (port 8000)
cd apps/api && .venv/bin/uvicorn mitigaze_api.main:app --host 127.0.0.1 --port 8000
# Web (port 3000, proxy /api/v1 -> API_PROXY_TARGET, default http://127.0.0.1:8000)
cd apps/web && pnpm install && pnpm build && pnpm start -p 3000
# Static export untuk Cloudflare Pages (output apps/web/out; set NEXT_PUBLIC_API_ORIGIN)
cd apps/web && pnpm build:static
# QA Playwright -> screenshot di /workspace/mitigaze-qa
node apps/web/qa/verify.mjs
```

Layar: / (Peta), /alerts, /lapor, /saya, /official. Demo: tombol "Simulasi Demo EKRAF" di Peta. Produksi: docker-compose.yml.
