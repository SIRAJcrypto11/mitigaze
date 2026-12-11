# 71 — Progressive Alert UX Flow (Detail)

## Level 0 — Normal
- Status bar hijau: “Wilayah Anda: Normal”
- Tidak ada notifikasi

## Level 1 — Waspada (30–120 menit sebelum)
- Push notification: “Hujan meningkat di wilayah Anda”
- Di app: badge kuning + card kecil
- Tidak mengganggu

## Level 2 — Siaga
- Push + (opsional) WhatsApp
- Card lebih menonjol
- AI insight muncul: “Risiko genangan dalam 1–2 jam”

## Level 3 — Bahaya
- Push prioritas tinggi
- Bottom sheet otomatis terbuka (bisa ditutup)
- Tombol besar: “Lihat Area” dan “Saya Aman”
- Suara/getar hanya jika user mengizinkan

## De-escalation
- Saat risiko turun, status kembali ke Normal dengan pesan singkat
- Riwayat tetap tersimpan

Semua transisi halus (250ms) dan bisa diabaikan user.
