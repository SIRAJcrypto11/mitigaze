# 79 — Critical Flow Sequences

## Alert Escalation
```
BMKG/Sentinel → risk-engine → AI Agent → tentukan level
→ alert-service → Push / WhatsApp
→ user terima notifikasi
→ buka app → lihat detail
```

## Community Report
```
User tap Laporkan → isi form → POST /reports
→ status pending
→ AI Verification
→ jika lolos: tampil di peta
→ moderator bisa konfirmasi
→ user lihat status laporannya
```

## Daily Quiet Value
```
Cron setiap jam → cek AOI
→ tidak ada ancaman → update status “Normal”
→ user buka app → lihat status hijau + insight ringan
```

## Offline Report
```
User offline → isi laporan → simpan lokal
→ kembali online → sync otomatis
→ masuk antrian verifikasi
```
