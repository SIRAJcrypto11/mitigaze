# 07 — Roles, Permissions & Security

## Roles

| Role | Izin |
|------|------|
| Public | Lihat peta & alert resmi yang dipublikasikan |
| Citizen (opt-in) | Terima alert, kirim laporan, kelola preferensi sendiri |
| Volunteer (RT/RW) | Verifikasi laporan di wilayahnya, lihat statistik terbatas |
| Official (BPBD) | Publish/update alert resmi, kelola resource, akses data penuh wilayah |
| Admin | Semua + manajemen user & sistem |

## Implementasi
- JWT atau session dengan claim `role`.
- Row Level Security di PostGIS jika memungkinkan, atau check di API.
- Lokasi user hanya bisa diakses oleh dirinya sendiri + sistem alert.
- Nomor WhatsApp & email dienkripsi atau minimal tidak di-log mentah.

## Privasi
- Opt-in eksplisit untuk setiap channel.
- Bisa hapus akun & data kapan saja.
- Tidak ada tracking di luar keperluan alert.
- Attribution data eksternal selalu ditampilkan.

## Keamanan
- Rate limit di Cloudflare + backend.
- Validasi input ketat (khusus koordinat & foto).
- CORS hanya domain sendiri.
- Secret (API key BMKG wrapper, WhatsApp) di environment, bukan di code.
