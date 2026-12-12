# MitiGaze v3 — QA & Audit Report

Tanggal: 12 Des 2026, 08:15–08:30 WIB · Branch `feat/mitigaze-full-stack` · Live: https://mitigaze.pages.dev · API: https://mitigaze-api.snishop.workers.dev

## 1. Audit plan per plan (00–81)

| Plan | Area | Status live (v3) | Catatan |
|---|---|---|---|
| 00–02, 11, 37, 40, 48 | Arsitektur, edge | ✅ | Next.js 16 PWA statis (Pages) + Worker + SQLite Durable Object. FastAPI/PostGIS (`apps/api`) tetap ada untuk VPS, belum dipakai live. |
| 03, 12, 31 | BMKG | ✅ | autogempa + gempaterkini + gempadirasakan, prakiraan cuaca adm4. |
| 13, 43 | Copernicus/Sentinel | ✅ sebagian | Jejak S1/S2 STAC 12 hari + quicklook; cek lintasan per laporan. Deteksi genangan SAR (pemrosesan scene) belum ada. |
| 41, 42 | Open data tambahan | ✅ | Open-Meteo, GloFAS v4, PetaBencana, RainViewer, Nominatim. |
| 04, 71 | Alert progresif 0–3 + de-eskalasi | ✅ | `/api/v3/hazards`: level per area dari data live, riwayat eskalasi/de-eskalasi di DO. Bahaya: tombol "Lihat area" / "Saya aman". |
| 21 | Risk engine | ✅ | Skor titik transparan (6 faktor berbobot) + skor area nasional. |
| 05, 23–30, 36, 62–70 | UI/UX, token, anti-slop | ✅ | Plex Sans/Mono, satu aksen, hairline, status titik+kata, tanpa kartu bertumpuk, 0 overflow 360px, target ≥44px. |
| 06, 25, 26, 27, 28, 67 | Layar & alur | ✅ | 5 layar dibangun ulang (Peta, Peringatan, Lapor, Profil, Ruang operasi). |
| 07, 76, 77 | Peran & keamanan | ✅ | 5 peran (warga, relawan, petugas, admin, owner), RBAC server-side, kode akses petugas (secret Worker), rate limit, sanitasi HTML. |
| 08, 32, 50 | Skema | ✅ | Kolom baru `depth_cm`, `reporter_role`, `client_id` (idempoten). |
| 10, 14, 34, 61 | Ide lanjutan | ⏳ | Sebagian (briefing AI, cross-check). Prediksi ML belum. |
| 15, 16, 44–46, 51, 53 | Observability, resiliensi | ✅ | SWR 2 tingkat, circuit breaker, `/health/deep` 8 cek, last-known-good di klien. DLQ hanya stub. |
| 17, 78 | Kontrak API | ✅ | v1 kompatibel + v2 live + v3 operasi. |
| 18, 19 | WhatsApp/sistem Indonesia | ⏳ | Provider WhatsApp/email belum dikonfigurasi. |
| 20, 80 | Tes | ✅ | E2E multi-peran live 34/34 (lihat §4). |
| 22, 75 | Privasi | ✅ | Laporan anonim, koordinat publik dibulatkan di lookup, PII disaring sebelum AI. |
| 33, 57, 59 | Diferensiasi/EKRAF | ✅ | Bukti sistem hidup di Ruang operasi. |
| 39, 68 | Peta | ✅ | Terang, Satelit (Esri), Sentinel-2 (EOX) + 5 overlay live. |
| 47, 49 | Biaya | ✅ | Semua free tier. |
| 52 | Aksesibilitas | ✅ | Focus visible, role/aria pada tab & radio, kontras AA. |
| 54–56 | Agentic AI layer | ✅ Mode Resilien | Analisis titik, verifikasi laporan, briefing operasional; gateway SNI Jaga siap (LLM_ENABLED=0 karena gateway tidak merespons). |
| 58, 60, 73 | Living system, admin minimal | ✅ | Kesehatan 8 sumber, ringkasan owner, audit. |
| 72 | Verifikasi laporan | ✅ | Cek senyap otomatis → relawan konfirmasi → petugas verifikasi/tandai/tolak → admin selesaikan; "meragukan" disembunyikan dari publik. |
| 74 | Offline | ✅ | Antrean IndexedDB + sinkron otomatis (teruji), SW mg-v3. |
| 79 | Alur kritis | ✅ | Laporan → pending → AI check → peta → moderator → status terlihat oleh pelapor ("Laporan saya"). |
| 81 | Copy error/empty | ✅ | Mengikuti tabel plan 81. |

## 2. Upgrade anti-slop per layar
- **Peta (/)**: satu permukaan eksklusif di mobile (inspector Sentinel/BMKG/PetaBencana dan drawer lapisan menggantikan sheet), sheet snap `translate3d` + cubic-bezier, scroll native (`overscroll-behavior: contain`, `touch-action: pan-y`), tab Ringkasan / Cuaca & skor / Gempa, CTA lapor dipin di footer sheet + tombol 1-tap di peta.
- **Peringatan**: header editorial (kicker mono + waktu WIB), status titik dengan aturan warna kiri, daftar area aktif nyata, riwayat level, gempa signifikan.
- **Lapor**: peta pemilih pin (citra satelit), GPS, chip jenis, hasil cek satelit langsung setelah kirim, "Laporan saya" dengan status live, antrean offline.
- **Profil**: daftar peran dengan hak masing-masing, kode akses petugas, lokasi dipantau, status sinkron.
- **Ruang operasi**: tile angka, briefing AI, triase dengan cek ulang satelit dan aksi sesuai peran, monitor area nasional, kesehatan 8 sumber, ringkasan owner, jejak audit, publikasi alert.

## 3. Bencana/hazard aktif yang diverifikasi (12 Des 2026, ±08:20 WIB)
- Banjir Kota Bima, NTB (PetaBencana, 11 Des, ±5.980 jiwa terdampak) — dipakai sebagai titik uji.
- Longsor Cipaku, Ciamis (12 Des 07:02 WIB); banjir Klungkung & Badung (Bali), Kota Malang; angin kencang Karawang, Grobogan, Tabanan.
- Gempa M5,3 92 km TL Tahuna, Kep. Sangihe (11 Des 23:24 WIB); M3,8 Bener Meriah (dirasakan III–IV).
- Area Waspada teratas: Badung (skor 47), Pekanbaru (hujan 26,6 mm/24 jam, debit P90), Karawang, Kota Malang.

## 4. QA multi-peran live (2026-12-12T01:25:26.542Z → 2026-12-12T01:26:34.032Z, 67 s)
Hasil: **34/34 PASS** · network error 0 · console error 4 (worker MapLibre di PinPicker, sudah diperbaiki dan dicek ulang: 0 error di semua layar).

Rekaman QA tersimpan (diberi label `[QA-Live]`):
- Laporan utama: `bcdb59ce-8114-4f85-aa8f-d4d447da3096` — Terverifikasi, cek data Didukung data 100. Timeline: Menunggu (warga, 2026-12-12T01:25:37.167Z) → Dikonfirmasi relawan (Relawan, 2026-12-12T01:25:47.451Z) → Terverifikasi (Admin BPBD, 2026-12-12T01:26:05.894Z)
- Laporan antrean offline: `351ff893-9245-42c6-8cf4-8d773af59e4f` — dikonfirmasi relawan.

| Peran | Langkah | Hasil | Detail |
|---|---|---|---|
| warga | Peta + skor risiko live tampil | PASS | skor muncul 574 ms |
| warga | Kanvas peta full-bleed | PASS | 360x800 |
| warga | Drawer lapisan menggantikan bottom sheet (satu permukaan) | PASS |  |
| warga | Cari lokasi kejadian nyata (BIMA) | PASS |  |
| warga | Skor & analisis AI untuk lokasi kejadian | PASS | Kelurahan Nae · 5/100 |
| warga | Tab Cuaca & skor | PASS |  |
| warga | Tab Gempa | PASS |  |
| warga | CTA lapor selalu terlihat | PASS |  |
| warga | Peringatan: area aktif nyata tampil | PASS | 6 area |
| warga | Peringatan: gempa signifikan BMKG | PASS |  |
| warga | Kirim laporan [QA-Live] + cek satelit senyap | PASS | bcdb59ce-8114-4f85-aa8f-d4d447da3096 · Laporan diterima · 12 Des, 08:25 WIB  ID bcdb59ce · status menunggu · tampil di peta dan antrean petu |
| warga | Laporan muncul di API peta publik | PASS |  |
| warga | Offline: laporan disimpan di IndexedDB | PASS | Tersimpan di perangkat. Terkirim otomatis saat online. |
| warga | Online lagi: antrean tersinkron otomatis | PASS | 351ff893-9245-42c6-8cf4-8d773af59e4f |
| relawan | Masuk sebagai Relawan | PASS |  |
| relawan | Laporan [QA-Live] ada di antrean triase | PASS |  |
| relawan | Relawan tidak melihat tombol Verifikasi (RBAC) | PASS |  |
| relawan | Konfirmasi lapangan tercatat | PASS |  |
| relawan | API menolak verifikasi oleh relawan (403) | PASS | 403 Peran Relawan tidak bisa melakukan aksi ini. |
| petugas | Masuk sebagai Petugas BPBD (kode akses) | PASS |  |
| petugas | Kode akses salah ditolak (403) | PASS |  |
| petugas | Laporan [QA-Live] + kejadian nyata terlihat | PASS |  |
| petugas | Cek ulang satelit/telemetri (Sentinel STAC, hujan, korroborasi) | PASS | Didukung data / 100/100 · 12 Des, 08:25 WIB /  / Titik di wilayah Indonesia / -8.5621, 118.7640 / Lintasan Sentinel-1 SAR (12 hari) / 1 scen |
| petugas | Briefing AI operasional tampil | PASS |  |
| admin | Masuk sebagai Admin BPBD | PASS |  |
| admin | Verifikasi laporan [QA-Live] | PASS |  |
| admin | Audit log mencatat verifikasi | PASS |  |
| admin | Living system: sumber data hidup | PASS | SISTEM HIDUP · SUMBER DATA semua normal Data store	2 laporan warga	11ms  Geofence	true	0ms  BMKG gempa	fresh · M5.3	11ms  Copernicus STAC	20 |
| owner | Masuk sebagai Owner | PASS |  |
| owner | Ringkasan owner (pengguna per peran, audit) | PASS |  |
| owner | /health/deep semua cek ok | PASS | d1:ok geofence:ok bmkg:ok cdse_stac:ok ai_layer:ok open_meteo:ok glofas:ok petabencana:ok |
| owner | /api/v1/living/status merespons | PASS | AI Mode Resilien |
| owner | API overview owner | PASS | {"users":{"admin":1,"citizen":1,"official":2,"owner":1,"volunteer":1},"reports":{"field_confirmed":1,"verified":1},"audit_total":10} |
| owner | Timeline laporan lengkap | PASS | Menunggu (warga, 2026-12-12T01:25:37.167Z) → Dikonfirmasi relawan (Relawan, 2026-12-12T01:25:47.451Z) → Terverifikasi (Admin BPBD, 2026-12-1 |

## 5. Performa
- Skor risiko pertama tampil: 574 ms (mobile, live).
- Kirim laporan + cek satelit senyap: 1321 ms.
- Overflow horizontal 360px: 0 di semua layar.

## 6. Catatan
- Kode akses petugas/admin/owner disimpan sebagai secret Worker `STAFF_CODE` (tidak di repo).
- AI berjalan di Mode Resilien (rules, berbasis data) sampai gateway SNI Jaga aktif.
- Domain `mitigaze.snishop.com` belum diarahkan (DNS tidak disentuh).

## v3.1 — Mesin AI proaktif kontinu + halaman /updates (12 Des 2026, 09:06 WIB)

- Edge API: Durable Object alarm tiap 15 menit (tanpa cron) menjalankan pipeline Deteksi → Telusuri → Validasi → Notifikasi (src/proactive.ts), tabel proactive_runs + proactive_advisories, endpoint GET /api/v2/proactive/feed, GET /api/v2/proactive/status, POST /api/v2/proactive/run (publik 1/10 mnt, staf 1/mnt + audit log). /api/v1/living/status kini mengisi latest_sentinel_scene.
- Run produksi terekam: bootstrap 09:03:49 WIB (35 area, 27 anomali, 8 tervalidasi, 8 notifikasi), alarm otomatis 09:03:59 WIB (0 notifikasi ulang — dedupe), manual owner 09:07:59 WIB (1 eskalasi: Bandar Lampung Waspada → Siaga).
- Web: /updates (banner live + timeline rilis), panel Deteksi proaktif AI di /alerts (pipeline, bukti per sumber, opt-in notifikasi browser + uji), chip AI proaktif di peta, titik unread di tab Peringatan, log pemindaian + tombol pemindaian manual di /official, pill versi di header, tautan di Profil.
- QA live (apps/web/qa/v31.mjs): 39/39 lulus, hasil di /workspace/mitigaze-qa/v31-results.json.
- t14u tambahan (09:14 WIB): profil mitigasi & infrastruktur (src/mitigation.ts: DEM Open-Meteo Elevation, GloFAS 365 hari, Open-Meteo 7 hari, BMKG, PetaBencana → rekomendasi struktural bersumber) di /api/v2/point dan di setiap peringatan proaktif; bottom sheet 3 tahap (Minimal 54 px / Ringkas / Penuh, geser ke bawah atau tombol Minimal) — peta terlihat 78% di 360×800 saat minimal; detail kejadian saat marker diketuk (jenis, lokasi, kedalaman/dampak, keterangan, kebutuhan bantuan & tindak lanjut, sumber + WIB, tombol profil risiko & mitigasi).
