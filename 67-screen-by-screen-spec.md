# 67 — Screen-by-Screen Detailed Spec (Light Theme)

## 1. Home / Map Screen (Mobile)
- Top sticky bar (56px): Logo kecil + “Wilayah Anda” + status badge
- Map full remaining height
- Floating locate button (kanan bawah, 48px)
- Bottom sheet handle selalu terlihat
- Saat tidak ada seleksi: bottom sheet menampilkan 3 alert terbaru (collapsed)

## 2. Home / Map Screen (Desktop)
- Top bar 64px: Logo + search + notifikasi + avatar
- Left panel 260px: filter + daftar alert
- Map center
- Right panel 340px: detail item terpilih (atau empty state)

## 3. Alert Detail
- Header: status besar + judul
- Meta: waktu, sumber, confidence
- Peta kecil thumbnail
- AI insight card (jika ada)
- Tombol aksi: “Saya Aman”, “Bagikan”, “Laporkan”

## 4. Report Form
- Lokasi otomatis (bisa diubah)
- Foto (opsional, max 3)
- Deskripsi singkat (max 200 karakter)
- Tombol kirim besar

## 5. Profile / Settings
- Preferensi notifikasi
- Tema (Light / Dark / System) — default Light
- Bahasa
- Logout

Semua screen mengikuti spacing dan warna dari plan 62.
