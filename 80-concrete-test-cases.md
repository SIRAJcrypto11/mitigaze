# 80 — Concrete Test Cases

## Alert
- [ ] Saat tidak ada ancaman, status menampilkan “Normal”
- [ ] Saat ada flood polygon, card muncul dengan luas dan confidence
- [ ] Klik card membuka detail
- [ ] Level berubah dari Waspada ke Bahaya memperbarui UI

## Report
- [ ] User bisa kirim laporan tanpa foto
- [ ] Laporan muncul dengan status “Menunggu”
- [ ] Setelah diverifikasi, badge berubah

## Offline
- [ ] Saat offline, data terakhir tetap tampil
- [ ] Laporan yang dibuat offline terkirim saat online

## UI
- [ ] Tema terang sebagai default
- [ ] Teks tidak terpotong di 360px
- [ ] Bottom sheet bisa ditutup
- [ ] Tombol utama ≥ 48px di mobile

## Security
- [ ] User tidak bisa akses laporan user lain
- [ ] Rate limit aktif pada endpoint laporan
- [ ] File non-image ditolak

Minimal test di atas harus lolos sebelum showcase.
