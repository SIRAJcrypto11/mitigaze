# 72 — Community Report Verification Flow

## User Side
1. Tap “Laporkan”
2. Lokasi otomatis (bisa digeser)
3. Pilih jenis: Genangan / Jalan terputus / Lainnya
4. Foto opsional
5. Kirim

## System Side
1. Report masuk dengan status “Menunggu”
2. AI Verification Agent menilai:
   - Lokasi masuk akal?
   - Foto relevan?
   - Tidak duplikat dekat
3. Jika lolos → tampil di peta sebagai “Laporan Komunitas”
4. Jika meragukan → hanya terlihat admin

## Moderator
- Bisa konfirmasi / tolak
- Konfirmasi memperkuat data lokal

## Trust
- Laporan yang dikonfirmasi dapat badge “Terverifikasi”
- User melihat status laporannya sendiri
