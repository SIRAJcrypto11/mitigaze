# 74 — Offline & Low Connectivity Behavior

## Saat Offline
- Tampilkan data terakhir yang di-cache
- Badge: “Mode offline · Data terakhir 2 jam lalu”
- Peta tetap bisa digeser (tiles cache)
- Alert terakhir tetap terlihat
- Tombol “Laporkan” disimpan lokal, dikirim saat online

## Saat Koneksi Lemah
- Prioritaskan teks dan polygon
- Tunda load foto
- Skeleton untuk bagian yang belum siap

## PWA
- Service worker cache shell + alert terakhir + style peta dasar
- Installable

Ini membuat sistem tetap berguna saat listrik/internet terganggu — situasi yang sering terjadi saat bencana.
