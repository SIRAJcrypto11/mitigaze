# SNI-Resilience — Index & Cara Pakai Plan

**Project:** Platform Hybrid Satellite + Community Intelligence untuk Disaster Mapping, Mitigation & Recovery Indonesia  
**Target:** Open Call EKRAF Peduli — Startup Innovation Showcase  
**Infrastruktur tersedia:** Hostinger Business Server + Cloudflare (Pages, Workers, R2)  
**Tujuan dokumen ini:** Memberi agent AI (Grok Bot) semua konteks yang dibutuhkan agar bisa membangun seluruh sistem tanpa terlewat.

## Daftar File Plan

| No | File | Isi Utama |
|----|------|-----------|
| 01 | `01-vision-and-product-brief.md` | Visi, brief produk, user, stakes, art direction |
| 02 | `02-architecture-tech-stack.md` | Arsitektur, stack, deployment, boilerplate referensi |
| 03 | `03-data-pipelines-sentinel1-bmkg.md` | Pipeline Sentinel-1 SAR + integrasi BMKG detail |
| 04 | `04-alerting-progressive-system.md` | Sistem peringatan bertingkat multi-channel (ide gebrakan) |
| 05 | `05-ui-ux-design-system-and-tokens.md` | Design system, tokens, thesis visual |
| 06 | `06-screens-flows-and-components.md` | Semua layar, flow states, komponen |
| 07 | `07-roles-permissions-security.md` | Role, izin akses, keamanan, privasi |
| 08 | `08-database-schema-postgis.md` | Skema database lengkap |
| 09 | `09-implementation-roadmap-phases.md` | Roadmap fase demi fase + acceptance criteria |
| 10 | `10-innovative-ideas-edge-cases.md` | Ide terobosan + edge cases kemanusiaan |

## Cara Kirim ke Grok Bot

1. Kirim file ini + file yang relevan sesuai tugas bot (misalnya bot frontend baca 05 + 06, bot backend baca 03 + 04 + 08).
2. Instruksi: “Bangun sesuai plan di file-file ini. Ikuti acceptance criteria di roadmap. Jangan skip states UI.”
3. Mulai dari Fase 0 (setup) di roadmap.

## Prinsip Non-Negotiable

- Mobile-first, zona ibu jari, safe-area, target sentuh ≥44px.
- Tidak ada blast ke seluruh Indonesia — hanya opt-in + geofencing.
- Data satelit dan BMKG selalu diatribusikan.
- PWA wajib (offline-capable untuk peta dasar + alert terakhir).
- Open source friendly (bisa kontribusi balik ke OSM / PetaBencana style).

Semua plan sudah self-contained. Agent cukup baca file yang relevan + file ini.
