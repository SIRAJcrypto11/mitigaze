# 06 — Screens, Flows & Components

## Navigasi
- Mobile bottom nav: Peta | Alerts | Lapor | Saya
- Tinggi nav + safe-area dihitung. Bilah aksi tidak ketutup.

## Layar Utama

### 1. Peta (Home)
- Full-bleed map MapLibre.
- Layer toggle (banjir satelit, laporan, gempa).
- Mobile: bilah bawah “Lapor Kejadian” + indikator alert aktif.
- Desktop: panel kiri daftar event + filter.
- States: loading skeleton map, empty (tidak ada event), error jaringan.

### 2. Alerts Feed
- Daftar vertikal, diurutkan keparahan + jarak.
- Item: tingkat (titik warna + kata), judul, waktu, area, tombol “Lihat di Peta”.
- States: empty (“Tidak ada peringatan aktif di sekitar Anda”), loading skeleton, error.

### 3. Lapor Kejadian
- Form satu kolom.
- Lokasi otomatis atau pilih kelurahan.
- Jenis, foto opsional, deskripsi.
- Tombol utama di bawah (zona ibu jari).
- States: success (“Laporan terkirim, menunggu verifikasi”), error, offline.

### 4. Pengaturan Alert Saya
- Pilih lokasi / izinkan GPS.
- Toggle channel (Push, WhatsApp, Email).
- Preferensi radius / level minimal.
- States: belum opt-in, sudah opt-in, permission denied lokasi.

### 5. Dashboard Resmi (role BPBD)
- Tabel event + filter.
- Tombol “Publish Alert”.
- Statistik ringkas.
- Desktop-first, mobile responsive daftar.

## Flow States yang Wajib Ada di Setiap Layar
Happy → Empty → Loading → Partial → Error → Permission Denied → Offline → Success → Destructive Confirm.

## Komponen Inti yang Harus Ada
- Button (primary, secondary, danger)
- Field / Input
- Text (heading, body, muted)
- Icon
- Bottom Nav
- Status Dot + Label
- Map Layer Control
- Alert List Item

Semua mengikuti tokens di file 05.
