# 26 — Mobile UI/UX Specification (Detail)

## Viewport Prioritas
360–412px, satu tangan, situasi stres, cahaya rendah.

## Layout Rules
- `min-h-dvh`
- Satu kolom.
- Tidak ada scroll horizontal untuk tugas utama.
- Konten padding bawah = tinggi bottom nav + tinggi action bar + safe-area.

## Bottom Nav
- Posisi fixed bottom.
- Tinggi dihitung: 56px + `max(env(safe-area-inset-bottom), 8px)`.
- z-index tertinggi untuk nav.

## Action Bar (contoh di Peta)
- Duduk **di atas** bottom nav.
- `bottom: calc(56px + safe-area)`.
- Contoh: tombol “Lapor Kejadian” full-width, tinggi 48px.

## Peta Screen
- Map full-bleed.
- Overlay minimal: layer toggle kecil di atas, indikator alert aktif.
- Bilah aksi di bawah (di atas nav).

## Alerts Feed
- Daftar vertikal.
- Setiap item ≥64px tinggi.
- Ketuk = buka detail atau fly-to peta.

## Form Lapor
- Satu kolom.
- Tombol utama di bawah (zona ibu jari).
- Foto upload jelas.

## Pengaturan
- Toggle besar.
- Lokasi pilih kelurahan mudah.

## Semua States
Happy, empty, loading skeleton, error, permission denied, offline, success.
