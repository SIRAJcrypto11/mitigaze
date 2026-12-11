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
