# MitiGaze

**MitiGaze** — Hybrid satellite + community disaster intelligence for Indonesia.

Nama sistem: **MitiGaze**  
(Mitigasi + Gaze / melihat dari atas satelit). Mudah diingat orang Indonesia dan internasional. Domain yang cocok: miti.gaze, mitigaze.com, miti-gaze.id, mitigaze.id

## Untuk Agent AI yang Akan Membangun

Baca **semua** file plan di root repo ini, mulai dari:

1. `00-README-and-index.md`
2. `01-vision-and-product-brief.md` (update nama jadi MitiGaze)
3. `02-architecture-tech-stack.md`
4. `03-data-pipelines-sentinel1-bmkg.md`
5. `04-alerting-progressive-system.md`
6. `05-ui-ux-design-system-and-tokens.md`
7. `06-screens-flows-and-components.md`
8. `07-roles-permissions-security.md`
9. `08-database-schema-postgis.md`
10. `09-implementation-roadmap-phases.md`
11. `10-innovative-ideas-edge-cases.md`

### Instruksi Build

- Nama produk di UI, title, dan dokumentasi: **MitiGaze**
- Ikuti roadmap di file 09 mulai dari Fase 0.
- Jangan skip acceptance criteria.
- Gunakan stack di file 02 (Next.js + FastAPI + PostGIS + MapLibre + Cloudflare + Hostinger).
- Design system wajib mengikuti tokens di file 05.
- Alert hanya opt-in + geofencing (tidak ada blast massal).
- Attribution data wajib.

### Yang Dibutuhkan

- Hostinger VPS/Business (Postgres + PostGIS + Python processing)
- Cloudflare account (Pages, Workers, R2)
- GitHub (repo ini)
- WhatsApp Business API / BSP (untuk channel WA)
- Akun Copernicus Data Space (gratis) untuk Sentinel-1
- Domain (saran: mitigaze.com atau .id)

Mulai build dari Fase 0. Buat folder `frontend/` dan `backend/` sesuai kebutuhan.
