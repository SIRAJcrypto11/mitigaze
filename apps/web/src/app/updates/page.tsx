"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { j, wib, ago, PageHead, Sec } from "@/lib/v3";
import { visibleInterval } from "@/lib/cache";
import { DevCredit } from "@/components/About";

interface Status { last_run_at: string | null; next_run_at: string | null; alarm_active: boolean; engine_mode: string; active_total: number; runs_24h: number; total_advisories: number; sources: string[]; last_run: { regions_scanned: number; anomalies_detected: number; validated_count: number; notifications_emitted: number } | null }
interface Living { heartbeat_at: string; sources: { key: string; label: string; state: string; last_sync: string | null }[]; latest_sentinel_scene: { id: string; acquired_at: string; platform: string | null } | null }
interface Health { status: string; checks: { name: string; ok: boolean }[] }

const VERSION = "v4.4";
const V44_AT = process.env.NEXT_PUBLIC_V44_AT || "2026-12-12T19:10:00+07:00";
const V43_AT = process.env.NEXT_PUBLIC_V43_AT || "2026-12-12T16:30:00+07:00";
const V42_AT = process.env.NEXT_PUBLIC_V42_AT || "2026-12-12T15:00:00+07:00";
const V41_AT = process.env.NEXT_PUBLIC_V41_AT || "2026-12-12T14:30:00+07:00";
const V40_AT = process.env.NEXT_PUBLIC_V40_AT || "2026-12-12T11:40:00+07:00";
const V37_AT = process.env.NEXT_PUBLIC_V37_AT || "2026-12-12T11:05:00+07:00";
const V36_AT = process.env.NEXT_PUBLIC_V36_AT || "2026-12-12T11:10:00+07:00";
const V35_AT = process.env.NEXT_PUBLIC_V35_AT || "2026-12-12T10:46:23+07:00";
const V34_AT = process.env.NEXT_PUBLIC_V34_AT || "2026-12-12T11:00:00+07:00";
const V33_AT = process.env.NEXT_PUBLIC_V33_AT || "2026-12-12T10:45:00+07:00";
const V32_AT = process.env.NEXT_PUBLIC_V32_AT || "2026-12-12T09:54:23+07:00";
const V31_AT = process.env.NEXT_PUBLIC_V31_AT || "2026-12-12T09:45:00+07:00";
const REPO = "https://github.com/SIRAJcrypto11/mitigaze";
type Tag = "AI Proaktif" | "Peta & Satelit" | "UX" | "Keamanan & Role" | "Data Live";
const TAG_TONE: Record<Tag, string> = { "AI Proaktif": "text-accent", "Peta & Satelit": "text-info", UX: "text-ink", "Keamanan & Role": "text-alert-ink", "Data Live": "text-ok-ink" };
interface Release { v: string; title: string; at: string; commit: string | null; tags: Tag[]; summary: string; changes: string[]; verified: string[] }
const RELEASES: Release[] = [
  { v: "v4.4", title: "Halaman Sistem hidup: bukti terbuka bahwa pipeline benar-benar berjalan", at: V44_AT, commit: "cbd6502", tags: ["Data Live", "UX"],
    summary: "MitiGaze kini membuka bukti kerjanya sendiri. Halaman Sistem hidup menampilkan hasil probe langsung ke tujuh sumber resmi (BMKG, Open-Meteo, GloFAS, Copernicus, RainViewer, PetaBencana, OpenFreeMap) beserta latensi dan kode HTTP, jejak putaran pipeline proaktif 24 jam, serta hitungan laporan dan peringatan aktif.",
    changes: [
      "Endpoint publik GET /api/v4/status: probe nyata ke 7 sumber (bukan status statis), latensi per sumber, ringkasan hijau/kuning/merah, waktu edge, dan cache edge 60 detik.",
      "Halaman /sistem-hidup: status ringkas, daftar sumber dengan tautan halaman resmi, jejak putaran pipeline (wilayah, anomali, notifikasi), dan hitungan laporan 7 hari.",
      "Status tingkat risiko di panel titik kini berbentuk lencana berwarna dengan skala 0–100 yang jelas, jadi tingkat terbaca sebelum angkanya; teks sumber dan sumbu grafik dinaikkan ke 12 px agar terbaca di luar ruangan.",
      "Tombol kecilkan panel HP dinamai ulang menjadi Kecilkan dengan sasaran sentuh 44 px; navigasi menambah menu Sistem.",
    ],
    verified: ["Diuji live: GET /api/v4/status mengembalikan 7/7 sumber hijau (BMKG 40 ms, Open-Meteo 66 ms, GloFAS 375 ms), halaman /sistem-hidup dimuat di 360 px dan 1280 px tanpa error konsol atau overflow, dan seluruh endpoint lama tetap 200."] },
  { v: "v4.3", title: "Hemat kuota: cache cerdas di peramban dan edge, 80–90% lebih sedikit permintaan", at: V43_AT, commit: null, tags: ["Data Live", "UX"],
    summary: "MitiGaze kini mengingat data publik sementara di peramban Anda dan di edge Cloudflare, sehingga berpindah antar tab, menggeser peta sedikit, atau banyak warga membuka area yang sama tidak lagi memanggil server berulang kali, dan kuota gratis Cloudflare tetap aman untuk aplikasi lain.",
    changes: [
      "Cache di peramban (memori + sessionStorage) dengan satu permintaan bersama per alamat: pindah Peta → Peringatan → Saya → Peta tidak memanggil API lagi selama masa berlaku (status 3 mnt, titik & Hydro-Fusion 5 mnt, Sentinel 10 mnt, status login 15 mnt).",
      "Koordinat titik dan Hydro-Fusion dibulatkan ke grid ±2 km (0,02°) agar geseran kecil dan warga berdekatan memakai hasil hitung yang sama.",
      "Semua penghitung waktu berhenti saat tab tidak terlihat dan berjalan paling cepat tiap 3–5 menit; tombol Muat ulang dan Coba lagi selalu mengambil data segar.",
      "Edge API menyimpan respons publik (cache edge + memori) dengan header Cache-Control dan X-MitiGaze-Cache HIT/MISS; endpoint login, akun, laporan, dan foto tetap no-store.",
    ],
    verified: ["Diuji live di 360 px dan 1280 px: muat awal Peta 8 panggilan API; urutan Peta → Peringatan → Saya → Peta → Peringatan → Peta total 11 panggilan (v4.2: 40) dengan 0 panggilan pada kunjungan kembali (v4.2: 25), dan muat ulang halaman dalam masa berlaku cache 0 panggilan (v4.2: 54). Panggilan ulang ke point, hydro-fusion, alerts, living/status, gempa, banjir, Sentinel, dan status login mengembalikan X-MitiGaze-Cache: HIT. Tanpa error konsol, pelanggaran CSP, permintaan gagal, atau overflow."] },
  { v: "v4.2", title: "Legenda peta + setiap data bisa diklik ke sumber aslinya", at: V42_AT, commit: "45f83a5", tags: ["Peta & Satelit", "UX", "Data Live"],
    summary: "Tombol Legenda di peta menjelaskan setiap warna, titik, garis putus-putus, radar, dan sungai persis seperti yang tampil di peta. Semua angka, kartu, dan peringatan kini punya tautan Buka sumber asli ke penyedia resminya, berpusat di lokasi Anda.",
    changes: [
      "Legenda peta (tombol Legenda, tertutup secara bawaan): tingkat risiko Aman/Waspada/Siaga/Awas, rampa warna radar hujan, sungai & bantaran, lintasan Sentinel-1 SAR dan Sentinel-2 (garis putus-putus), gempa BMKG, genangan & laporan PetaBencana, laporan warga, dan Butuh bantuan; tiap kelompok bisa dinyalakan atau dimatikan langsung dari legenda.",
      "Registri sumber tunggal (sources.ts): hanya URL resmi yang nyata, otomatis berpusat di koordinat Anda untuk Copernicus Browser, RainViewer, dan OpenStreetMap; BMKG, Open-Meteo, GloFAS, PetaBencana.id, dan Laporan warga ditautkan ke halaman resmi masing-masing.",
      "Kartu objek peta (Sentinel, gempa, genangan, laporan) kini berlencana ikon dan tombol Buka sumber asli; metrik Hujan kini, 6 jam, Debit sungai, Elevasi, rincian skor, panel Hydro-Fusion, Peringatan, Ruang operasi, dan Tentang semuanya bertaut ke sumber.",
      "Laporan Butuh bantuan di peta diberi cincin merah agar mudah dibedakan.",
    ],
    verified: ["Diuji live di 360 px dan 1280 px: Legenda terbuka rapi di atas navigasi bawah, semua tautan https berpenanda tab baru, tanpa error konsol, pelanggaran CSP, atau overflow."] },
  { v: "v4.1", title: "Aliran sungai instan & tanpa putus (vector tile CDN) + transparansi cara hitung banjir", at: V41_AT, commit: "4f87b17", tags: ["Peta & Satelit", "UX", "Data Live"],
    summary: "Layer Aliran sungai & bantaran kini memakai vector tile OpenFreeMap (OSM) sebagai sumber utama yang selalu aktif, sehingga seluruh jalur sungai dari hulu ke laut langsung tampak saat peta dibuka atau digeser, tanpa menunggu Overpass dan tanpa potongan.",
    changes: [
      "Sungai, kanal, anak sungai, dan badan air (danau, waduk, muara) dirender dari tile CDN: garis tengah mulus, koridor bantaran, dan nama sungai berbahasa Indonesia sejak zoom 8, tanpa pemuatan per-geseran.",
      "Panel bawah peta di HP kini selalu menampilkan nama lokasi atau objek nyata beserta skor dan tingkat risikonya, tidak lagi \"Objek terpilih\".",
      "Bagian Cara menghitung & alat ukur di panel Hydro-Fusion dijelaskan lengkap: Sentinel-1 SAR, DEM, kelembapan tanah 0–28 cm, hujan lokal & hulu, debit GloFAS, laporan terverifikasi, rumus skor 0–100, jeda hulu 3–6 jam, catatan jujur soal kedalaman (butuh AWLR), dan kanal peringatan Warga serta BNPB/BPBD.",
      "Endpoint /api/v4/rivers tetap tersedia untuk integrasi API, tidak lagi memblokir peta.",
    ],
    verified: ["Diverifikasi live di Bengkulu pada tampilan 360 px dan 1280 px: alur sungai tampil langsung dan menyambung dari hulu ke pantai, tanpa error konsol, pelanggaran CSP, maupun overflow."] },
  { v: "v4.0", title: "MitiGaze Hydro-Fusion Engine: layer aliran sungai & bantaran, analisis hujan hulu + kejenuhan tanah, dan timeline pra-banjir 48 jam", at: V40_AT, commit: "5f15c03", tags: ["AI Proaktif", "Peta & Satelit", "Data Live"],
    summary: "MitiGaze kini merangkai elevasi, hujan di hulu, kelembapan tanah, dan debit sungai menjadi satu perhitungan risiko pra-banjir per 3 jam untuk 48 jam ke depan. Warga dan BPBD bisa melihat dari arah mana air kiriman datang, seberapa jenuh tanah, dan kapan jendela puncak risiko tiba, sebelum air naik.",
    changes: [
      "Layer peta Aliran sungai & bantaran (aktif otomatis saat zoom ≥ 11): garis tengah sungai dan koridor bantaran dari OpenStreetMap Hydrography, lengkap dengan nama sungai, terlihat di peta Terang, Satelit, dan Sentinel-2.",
      "Penentuan titik hulu sungguhan: elevasi titik ini dibandingkan 4 arah sejauh ±14 km (DEM Copernicus 90 m), titik tertinggi dipakai sebagai daerah tangkapan hulu.",
      "Hydro-Fusion: hujan lokal 24 jam & 7 hari, hujan hulu 24 jam & 48 jam ke depan, kejenuhan tanah dari kelembapan tanah 0–28 cm, serta kenaikan debit GloFAS, dirangkai menjadi risiko komposit dengan jeda rambat hulu→hilir 3–6 jam.",
      "Kartu Analisis Hulu–Hilir · 48 jam di tab Ringkasan, membuka panel Hydro-Fusion 48 Jam berisi 4 metrik, grafik timeline 48 jam (hujan lokal, hujan hulu, kurva risiko, jendela puncak), serta aksi pra-kejadian untuk warga dan BPBD/Pemda.",
      "Aksi pra-kejadian disusun AI Gateway app.snishop.com dari angka live (batas 3,5 detik) dengan cadangan aturan deterministik.",
      "API publik baru (CORS terbuka): /api/v4/rivers?bbox=selatan,barat,utara,timur (GeoJSON RFC 7946, cache 12 jam) dan /api/v4/hydro-fusion?lat=&lon= (cache 10 menit).",
    ],
    verified: ["Diverifikasi live di Pematang Gubernur, Bengkulu: titik hulu, kejenuhan tanah, debit GloFAS, dan alur Air Bengkulu tampil dari data live; panel Hydro-Fusion di 360 px dan 1280 px tanpa error konsol, pelanggaran CSP, maupun overflow."] },
  { v: "v3.7", title: "Masuk dengan Akun SNISHOP.COM (SSO satelit app.snishop.com, PKCE S256)", at: V37_AT, commit: "e4358d7", tags: ["Keamanan & Role"],
    summary: "Tombol Masuk dengan Akun SNISHOP.COM kini tersambung langsung ke SSO satelit resmi app.snishop.com. Satu akun SNISHOP dipakai untuk MitiGaze; kode login ditukar server-ke-server dengan PKCE S256 sehingga tidak ada kata sandi maupun secret yang menyentuh browser.",
    changes: [
      "Alur authorize app.snishop.com/sso_satellite dengan state acak 32 karakter dan code_verifier 64 karakter yang hanya disimpan di sessionStorage tab ini, code_challenge SHA-256 (S256).",
      "Halaman /auth/snishop/callback: memeriksa state, menukar kode lewat API MitiGaze, lalu mengarahkan Petugas/Admin/Owner ke Ruang operasi dan Warga/Relawan ke Profil. Login dibatalkan, state tidak cocok, atau kode kedaluwarsa tampil sebagai pesan jelas dengan tombol kembali ke halaman Masuk.",
      "API POST /api/v3/auth/snishop/exchange: validasi kode 64-hex, daftar redirect_uri yang diizinkan, verifier 43–128 karakter, batas 15 percobaan/menit per IP, pemetaan peran SNISHOP ke peran MitiGaze, akun tersimpan sebagai provider snishop_sso, sesi MitiGaze 7 hari ditandatangani server.",
      "Tombol aktif otomatis: /api/v3/auth/sso-status melaporkan snishop_sso.enabled begitu secret SSO dipasang di server, tanpa perlu membangun ulang situs. Sebelum itu tombol menampilkan status menunggu aktivasi.",
    ],
    verified: ["Terverifikasi live v3.7: sso-status melaporkan snishop_sso aktif; endpoint exchange menolak kode, redirect_uri, dan verifier tidak valid (400) serta kode palsu ditolak app.snishop.com sebagai invalid_grant (secret SSO diterima); authorize app.snishop.com/sso_satellite merespons 302 ke login SNISHOP; /login, /saya, dan /auth/snishop/callback di 360 px dan 1280 px tanpa error konsol, pelanggaran CSP, maupun overflow."] },
  { v: "v3.6", title: "AI Gateway SNISHOP aktif, login Google & SNISHOP.COM, keamanan standar SNIJaga", at: V36_AT, commit: null, tags: ["Keamanan & Role", "AI Proaktif"],
    summary: "Analisis AI MitiGaze kini berjalan lewat AI Gateway internal SNISHOP (app.snishop.com) dengan kunci lisensi yang tersimpan aman di server. Halaman Masuk baru menyatukan Google, Akun SNISHOP.COM, Warga tanpa akun, dan akses Petugas. Seluruh situs dan API memakai header keamanan standar SNIJaga dan sudah siap diverifikasi kepemilikannya oleh SNIJaga.",
    changes: [
      "AI Gateway app.snishop.com (OpenAI-compatible) aktif: header Bearer + X-Snishop-Key, model default gateway, kunci hanya di secret Worker dan tidak pernah tampil. Jika saldo habis (402), kunci kosong, atau gateway gangguan, mode resilien berbasis aturan otomatis mengambil alih.",
      "Status AI jujur di /api/v1/ai/status, /api/v1/ai/probe, dan /health/deep: gateway, kunci terpasang, mode, dan alasan (misalnya quota_exhausted).",
      "Halaman /login dan kartu Akun di Profil: Masuk dengan Google (aktif otomatis begitu Client ID dipasang), Masuk dengan Akun SNISHOP.COM (menunggu aktivasi SSO satelit app.snishop.com), Warga tanpa akun, Akses Petugas / Admin dengan kode, plus ringkasan akses per peran.",
      "Backend login Google: token diverifikasi ke Google (aud, penerbit, email terverifikasi), akun tersimpan di data store, sesi MitiGaze ditandatangani server. Status metode login di /api/v3/auth/sso-status agar tidak ada tombol rusak.",
      "Header keamanan standar SNIJaga di situs dan API: HSTS 2 tahun, nosniff, X-Frame-Options DENY, Referrer-Policy same-origin, Permissions-Policy (kamera & GPS hanya untuk MitiGaze), dan Content-Security-Policy ketat tanpa mengganggu peta, citra satelit, maupun Google Sign-In.",
      "Verifikasi kepemilikan SNIJaga terpasang untuk mitigaze.pages.dev (berkas .well-known + meta snijaga-verify) dan mitigaze-api.snishop.workers.dev (/.well-known/snijaga-<token>.txt).",
    ],
    verified: ["QA live v3.6: 8 halaman di 360 px dan 1280 px, 0 error konsol, 0 pelanggaran CSP, 0 permintaan gagal, 0 overflow horizontal; header keamanan dan berkas verifikasi SNIJaga terverifikasi dengan curl; analisis AI lewat app.snishop.com terverifikasi."] },
  { v: "v3.5", title: "Panduan interaktif langkah demi langkah di setiap halaman & API integrasi sistem", at: V35_AT, commit: "45ce8db", tags: ["UX", "Data Live"],
    summary: "Pengguna baru kini dipandu langsung di layar: setiap langkah menyorot tombol yang sebenarnya dan menjelaskan apa yang terjadi saat diklik. Sistem lain seperti dashboard BPBD, aplikasi GIS, atau SNISHOP ERP juga bisa langsung mengambil data MitiGaze lewat API publik.",
    changes: [
      "Panduan interaktif otomatis muncul sekali saat pertama membuka Peta, dengan sorotan elemen asli, kartu penjelasan, Kembali / Lanjut / Lewati, dan tombol Esc. Setelah dilewati atau selesai, panduan tidak muncul lagi dengan sendirinya.",
      "Cakupan 18 langkah: Peta (5), Peringatan (3), Lapor & Bantuan (4), Profil & Peran (3), Ruang operasi (3), bisa berlanjut antarhalaman dengan Lanjut ke halaman berikutnya.",
      "Tombol ? Panduan di header desktop dan seluler (termasuk di peta seluler), tombol Mulai panduan interaktif di lembar Tentang dan di Profil.",
      "Di HP, kartu panduan menempel di atas atau bawah layar agar tidak terpotong dan tidak menutupi elemen yang disorot.",
      "API integrasi publik (CORS terbuka, hanya baca): /api/v3/export/geojson (GeoJSON RFC 7946 berisi laporan warga terverifikasi, peringatan dini AI, dan area risiko aktif), /api/v3/proactive/advisories, /api/v2/risk?lat=&lon=, dan /health/deep.",
      "Kartu API & Integrasi Sistem di halaman Tentang berisi endpoint siap pakai.",
      "Pemeriksaan konektivitas AI Gateway tanpa kredensial (/api/v1/ai/probe). Selama gateway belum tersambung, analisis tetap berjalan dengan mode resilien berbasis aturan.",
    ],
    verified: ["QA live v3.5: panduan otomatis di 360 px dan 1280 px, Lewati tersimpan setelah muat ulang, panduan di 5 halaman tanpa terpotong, GeoJSON valid, 0 overflow horizontal."] },
  { v: "v3.4", title: "Integrasi pengembang SNISHOP.COM, halaman Tentang bilingual ID/EN & mode Butuh Bantuan darurat", at: V34_AT, commit: "f529085", tags: ["UX", "Keamanan & Role", "Data Live"],
    summary: "MitiGaze kini menampilkan identitas resmi pengembangnya, PT SNISHOP Network Indonesia (snishop.com), dalam halaman Tentang dua bahasa. Warga juga bisa meminta bantuan darurat langsung dari Lapor, dan permintaan itu naik ke atas antrean petugas.",
    changes: [
      "Tombol ⓘ di header (dan logo di peta seluler) membuka lembar Tentang MitiGaze: laci bawah di HP, modal di desktop. Lembar ini tidak pernah muncul sendiri menutupi peta.",
      "Halaman /tentang dengan pilihan bahasa ID | EN: misi, kartu pengembang SNISHOP.COM · PT SNISHOP Network Indonesia, empat masalah yang MitiGaze selesaikan, panduan melapor yang bisa dibuka-tutup, dan sumber data terbuka (BMKG, Copernicus ESA, Open-Meteo & GloFAS, PetaBencana.id, RainViewer) tanpa logo mitra palsu.",
      "Lapor: pilihan Lapor kejadian atau Butuh bantuan. Mode bantuan berisi lima kebutuhan (evakuasi, air bersih, makanan, medis, pengungsian), jumlah warga terdampak, catatan, pin lokasi, foto kamera langsung, dan antrean offline.",
      "API: kolom report_kind, aid_category, dan people_count ditambahkan dengan migrasi aman. Laporan lama tetap bertipe kejadian.",
      "Ruang operasi: permintaan bantuan yang masih terbuka tampil paling atas dengan pil Butuh bantuan · Evakuasi (5 org), dan rinciannya terbuka saat baris diketuk.",
      "Peta: permintaan bantuan yang sudah diverifikasi petugas tampil dengan kebutuhan dan jumlah warga di detail kejadian.",
      "Kredit pengembang SNISHOP.COM di Profil, Pembaruan, dan Tentang.",
    ],
    verified: ["QA live v3.4: lembar Tentang di 360 px dan 1280 px, ganti ID/EN, permintaan bantuan diterima API lalu dibersihkan petugas, 0 overflow horizontal."] },
  { v: "v3.3", title: "Foto kamera langsung dengan cek keaslian AI, dan pratinjau ringkas", at: V33_AT, commit: "db1f140", tags: ["Keamanan & Role", "AI Proaktif", "UX"],
    summary: "Laporan warga kini bisa melampirkan foto, tetapi hanya dari kamera langsung. Setiap foto dicek otomatis: foto buatan AI, hasil edit, foto lama, atau foto daur ulang ditahan dari peta publik sampai petugas meninjaunya. Semua daftar kini tampil ringkas, dan rinciannya terbuka saat diketuk.",
    changes: [
      "Lapor langkah 3: jendela kamera belakang langsung di dalam kartu, tanpa tombol unggah dari galeri. Bila kamera browser tidak tersedia, aplikasi membuka kamera perangkat (capture=environment).",
      "Saat memotret, dua frame berjarak ±180 ms dibandingkan piksel demi piksel untuk membuktikan sensor kamera hidup, lalu foto dikompres ≤ 220 KB dan diberi sidik SHA-256 serta waktu dan GPS saat memotret.",
      "Mesin forensik foto di server: atestasi kamera, umur foto (≤ 5 menit), gerak sensor, pindai metadata EXIF/XMP/C2PA/PNG untuk tanda Midjourney, DALL-E, Stable Diffusion, Firefly, Flux, Imagen, dan perangkat lunak edit, dimensi khas model AI, kecocokan hash, jarak GPS ke pin, dan deteksi foto identik yang pernah dikirim.",
      "Foto bertanda AI/edit atau daur ulang otomatis disembunyikan dari peta publik sampai Petugas/Admin meninjau. Relawan tidak bisa membuatnya publik.",
      "Foto antrean offline ikut tersimpan di perangkat dan dinilai berdasarkan waktu saat masuk antrean.",
      "Peringatan dini: kartu pratinjau 3 baris (wilayah dan level, satu baris sinyal, waktu pembaruan). Ketuk untuk membuka panel rincian berisi langkah pencegahan, mitigasi struktural, dan sumber data lengkap.",
      "Peta: tab Ringkasan lebih ringan, mitigasi & infrastruktur terbuka saat diketuk. Foto laporan terverifikasi tampil di detail kejadian.",
      "Ruang operasi: baris triase ringkas dengan lencana status, satelit, dan keaslian foto. Saat dibuka tampil foto, rincian forensik, cek silang satelit, tombol triase, dan linimasa audit.",
      "Chip AI di peta seluler tidak lagi memotong nama kota (contoh: Siaga · Malang +7).",
    ],
    verified: ["Uji forensik live: JPEG bermetadata Midjourney/IPTC trainedAlgorithmicMedia ditandai AI (skor 15), dan foto kamera langsung yang segar ditandai terverifikasi (skor 95)."] },
  { v: "v3.2", title: "Tipografi editorial dan rekomendasi mitigasi terkalibrasi", at: V32_AT, commit: "214a393", tags: ["UX", "AI Proaktif", "Peta & Satelit"],
    summary: "Semua layar dirapikan agar cepat dipindai di HP dan desktop, dan algoritma mitigasi struktural kini hanya menyarankan pekerjaan sungai bila debit benar-benar tidak biasa.",
    changes: [
      "Skala tipe baru: judul 24–30 px dengan tracking rapat, judul seksi 17–18 px, teks isi 15 px dengan leading 1,55, semua angka tabular.",
      "Pipeline AI proaktif 2×2 di HP dan 4 kolom di desktop, keterangan singkat tanpa terpotong, serta bilah notifikasi satu baris.",
      "Kartu peringatan dini baru: skor dan level dalam satu pil, satu tindakan pencegahan utama, blok mitigasi struktural berisi judul aksi + satu baris bukti.",
      "Kalibrasi mitigasi: normalisasi & pengerukan sungai hanya bila debit puncak 7 hari ≥ P85 atau ≥ 12 hari di atas P90 dalam 90 hari; siring & drainase jalan untuk DEM < 30 m; stabilisasi lereng untuk DEM ≥ 120 m; audit jalur evakuasi untuk gempa M5+ ≤ 200 km.",
      "Format angka Indonesia di bukti sumber, contoh: Hujan 24j: 4,9 mm · 6j ke depan: 0 mm.",
      "Ruang operasi: area aktif berupa baris terstruktur dengan chip jenis kejadian, hujan, dan debit; ketuk untuk membuka area di peta.",
      "Lapor: pilihan jenis kejadian berikon dengan status aktif yang jelas, langkah 1. Pilih lokasi dan 2. Jenis kejadian.",
      "Detail kejadian peta dan profil mitigasi titik dengan hierarki yang lebih jelas.",
    ],
    verified: ["Uji Playwright live di 360 px dan 1280 px, termasuk ketuk marker kejadian di peta."] },
  { v: "v3.1", title: "Mesin AI proaktif kontinu", at: V31_AT, commit: null, tags: ["AI Proaktif", "Data Live", "Peta & Satelit", "UX"],
    summary: "AI tidak lagi menunggu ditanya. Mesin berjalan sendiri tiap 15 menit, mendeteksi sinyal dini dari semua sumber live, menelusuri lintasan satelit, memvalidasi silang, lalu memberi tahu pengguna.",
    changes: [
      "Pipeline 4 tahap Deteksi → Telusuri → Validasi → Notifikasi, berjalan otomatis tiap 15 menit di server tanpa biaya tambahan.",
      "Deteksi: debit sungai GloFAS ≥ persentil 85, hujan Open-Meteo ≥ 20 mm/6 jam atau ≥ 50 mm/24 jam, laporan PetaBencana aktif, gempa BMKG M5+ atau dirasakan ≤ 150 km, laporan warga terverifikasi.",
      "Telusuri: lintasan Sentinel-1 SAR dan Sentinel-2 dari Copernicus CDSE STAC plus trajektori hujan per jam untuk area teratas.",
      "Validasi: skor keyakinan 0–100 dari bobot sumber independen, tingkat Terkonfirmasi multi-sumber / Indikasi dini / Pantauan preventif, setiap bukti dengan nilai, waktu, dan tautan sumber.",
      "Notifikasi: deduplikasi per area dan jenis bencana, notifikasi hanya untuk deteksi baru atau eskalasi. Notifikasi browser/PWA satu ketuk, tombol uji, dan banner di aplikasi.",
      "Ruang operasi: log pemindaian dan tombol Jalankan Pemindaian AI Sekarang untuk Petugas, Admin, dan Owner.",
      "Profil mitigasi & infrastruktur per titik dan per peringatan: elevasi DEM, pola lonjakan debit GloFAS 365 hari, hujan 7 hari, jendela pra-kejadian, dan rekomendasi struktural (normalisasi sungai, drainase/siring, kolam retensi, stabilisasi lereng, audit jalur evakuasi) dengan bukti angka.",
      "Bottom sheet peta 3 tahap: Minimal (bilah 54 px), Ringkas, Penuh. Satu ketuk atau geser ke bawah untuk peta hampir layar penuh.",
      "Detail kejadian saat marker diketuk: jenis, lokasi, kedalaman/dampak, keterangan lapangan, kebutuhan bantuan & tindak lanjut, sumber dan waktu WIB, serta tombol profil risiko & mitigasi titik.",
      "Halaman Pembaruan ini, dan status kesehatan kini menampilkan scene Sentinel terbaru.",
    ],
    verified: ["Pemindaian bootstrap pertama di produksi: 35 area dipindai, 27 anomali, 8 peringatan dini tervalidasi dengan sumber.", "Alarm 15 menit aktif. Jadwal berikutnya terlihat langsung di banner atas."] },
  { v: "v3.0", title: "Audit plan 00–81 dan ruang operasi 5 peran", at: "2026-12-12T08:28:39+07:00", commit: "3b9c5f6", tags: ["Keamanan & Role", "Peta & Satelit", "UX"],
    summary: "Seluruh plan diaudit satu per satu. Lima peran dengan verifikasi server, triase berjenjang, dan cek silang satelit otomatis untuk setiap laporan warga.",
    changes: [
      "Peran Warga, Relawan, Petugas BPBD, Admin, Owner dengan otorisasi server dan jejak audit.",
      "Triase: Relawan konfirmasi lapangan → Petugas verifikasi/tandai/tolak → Admin selesaikan.",
      "Cek silang otomatis laporan: lintasan Sentinel-1/2, hujan Open-Meteo, laporan sekitar, deteksi duplikat.",
      "Antrean offline di /lapor dengan pengiriman ulang otomatis.",
      "UX seluler: tab di bottom sheet, satu panel aktif, momentum scroll, tombol lapor terpin.",
      "Pantauan nasional ~35 wilayah, level 0–3 dengan eskalasi dan de-eskalasi.",
    ],
    verified: ["QA live multi-peran 34/34 lulus.", "Relawan ditolak 403 saat mencoba verifikasi."] },
  { v: "v2.0", title: "Peta full-bleed, citra satelit, data 100% live", at: "2026-12-12T07:49:24+07:00", commit: "0de28cb", tags: ["Peta & Satelit", "Data Live"],
    summary: "Peta kosong diperbaiki, citra satelit dan radar hujan ditambahkan, dan semua data contoh dihapus.",
    changes: [
      "Peta tampil penuh di seluler dan desktop.",
      "Peta dasar Terang, Satelit Esri World Imagery, dan Sentinel-2 cloudless.",
      "Overlay radar hujan RainViewer, footprint Sentinel-1/2 Copernicus STAC, gempa BMKG dari 3 feed, laporan PetaBencana.",
      "Skor risiko transparan dari Open-Meteo, BMKG, GloFAS, laporan sekitar, dan gempa.",
      "Semua poligon, laporan, dan alert contoh dihapus. Endpoint simulasi lama mengembalikan HTTP 410.",
    ],
    verified: ["Respons API ter-cache 50–120 ms, skor tampil 0,4–0,8 detik."] },
  { v: "v1.0", title: "Fondasi platform MitiGaze", at: "2026-12-12T00:44:07+07:00", commit: "eb7c87f", tags: ["Data Live", "Keamanan & Role"],
    summary: "PWA, integrasi BMKG dan Copernicus STAC, dan edge API di Cloudflare.",
    changes: [
      "PWA Next.js dengan tema terang bawaan dan mode offline.",
      "Edge API Cloudflare Worker dengan penyimpanan SQLite di edge (gratis).",
      "Integrasi BMKG (gempa, prakiraan cuaca) dan Copernicus CDSE STAC.",
      "Lapisan AI dengan gateway SNI Jaga dan analisis otomatis cadangan tanpa data pribadi.",
    ],
    verified: ["Health check 5/5 ok saat rilis."] },
];

export default function UpdatesPage() {
  const [st, setSt] = useState<Status | null>(null); const [lv, setLv] = useState<Living | null>(null); const [hl, setHl] = useState<Health | null>(null);
  useEffect(() => { const load = () => { j<Status>("/api/v2/proactive/status").then(setSt).catch(() => undefined); j<Living>("/api/v1/living/status").then(setLv).catch(() => undefined); j<Health>("/health/deep").then(setHl).catch(() => undefined); };
    load(); return visibleInterval(load, 5 * 60_000); }, []);
  const pipes = hl ? hl.checks.filter((c) => c.ok && !["d1", "geofence"].includes(c.name)).length : null;
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-10 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Pembaruan" title="Pembaruan" sub="Apa yang baru di MitiGaze, kapan dirilis, dan bagaimana diverifikasi di produksi." />
      <section data-testid="live-banner" className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-b border-line pb-5 sm:grid-cols-4">
        <B k="Versi live" v={VERSION} sub={"rilis " + wib(RELEASES[0].at)} />
        <B k="Pindai AI terakhir" v={st ? wib(st.last_run_at, false) : null} sub={st ? ago(st.last_run_at) + (st.last_run ? " · " + st.last_run.anomalies_detected + " anomali" : "") : ""} />
        <B k="Pindai berikutnya" v={st ? wib(st.next_run_at, false) : null} sub={st ? (st.alarm_active ? "otomatis tiap 15 mnt" : "menunggu jadwal") : ""} />
        <B k="Pipeline data live" v={pipes == null ? null : pipes + "/6"} sub={lv?.latest_sentinel_scene ? "Sentinel " + wib(lv.latest_sentinel_scene.acquired_at) : "BMKG · Open-Meteo · GloFAS · STAC · PetaBencana · AI"} />
      </section>
      <ol className="mt-2" data-testid="release-timeline">
        {RELEASES.map((r, i) => (
          <li key={r.v} id={r.v} className="grid gap-x-8 border-b border-line py-7 sm:grid-cols-[150px_minmax(0,1fr)]" data-testid="release">
            <div className="mb-3 sm:mb-0">
              <p className="text-[24px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{r.v}{i === 0 && <span className="ml-2 inline-flex h-5 items-center rounded bg-accent/10 px-1.5 align-middle text-[11px] font-medium tracking-normal text-accent">Terbaru</span>}</p>
              <p className="mt-2 text-[13px] tabular-nums text-muted">{wib(r.at)}</p>
              {r.commit ? <a href={REPO + "/commit/" + r.commit} target="_blank" rel="noreferrer" className="mt-1 inline-flex h-8 items-center gap-1 font-mono text-[12px] text-subtle underline underline-offset-2">{r.commit}<ExternalLink className="size-3" /></a> : <a href={REPO + "/pull/1"} target="_blank" rel="noreferrer" className="mt-1 inline-flex h-8 items-center gap-1 font-mono text-[12px] text-subtle underline underline-offset-2">PR #1<ExternalLink className="size-3" /></a>}
            </div>
            <div className="min-w-0">
              <h2 className="text-[20px] font-semibold leading-snug tracking-[-0.02em]">{r.title}</h2>
              <p className="mt-2 flex flex-wrap gap-1.5">{r.tags.map((t) => <span key={t} className={"inline-flex h-6 items-center rounded-md bg-raised px-2 text-[12px] font-medium " + TAG_TONE[t]}>{t}</span>)}</p>
              <p className="mt-2.5 max-w-[65ch] text-[15px] leading-relaxed text-muted">{r.summary}</p>
              <ul className="mt-3 space-y-2 text-[15px] leading-relaxed">{r.changes.map((c) => <li key={c} className="flex gap-2.5"><span aria-hidden className="mt-[9px] h-px w-3 shrink-0 bg-subtle" />{c}</li>)}</ul>
              <div className="mt-4 rounded-lg bg-raised px-3.5 py-2.5"><p className="text-[13px] font-semibold text-ok-ink">Verifikasi live</p>{r.verified.map((x) => <p key={x} className="mt-0.5 text-[14px] text-muted">{x}</p>)}</div>
            </div>
          </li>
        ))}
      </ol>
      <DevCredit className="mt-8" />
      <p className="mt-6 text-[13px] text-muted">Lihat mesin AI bekerja di <Link href="/alerts#proactive" className="font-medium text-ink underline underline-offset-4">Peringatan → Deteksi proaktif AI</Link>.</p>
    </div>
  );
}
function B({ k, v, sub }: { k: string; v: string | null; sub: string }) {
  return <div className="min-w-0"><p className="text-[13px] text-muted">{k}</p><p className="text-[22px] font-semibold leading-tight tracking-[-0.02em] tabular-nums">{v ?? <span className="skel inline-block h-6 w-16" />}</p><p className="truncate text-[12px] text-subtle">{sub}</p></div>;
}
