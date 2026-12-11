# 33 — Diferensiasi vs Sistem yang Sudah Ada

## vs PetaBencana.id
| Aspek | PetaBencana | MitiGaze |
|-------|-------------|----------|
| Sumber utama | Laporan komunitas + sosial media | Satelit SAR objektif + BMKG + komunitas |
| Alert | Tidak ada progressive multi-channel opt-in | Progressive WhatsApp/Push/Email + geofencing |
| Prediksi | Terbatas | Risk score fusion + predictive sebelum air terlihat di SAR |
| Satelit | Tidak fokus | Sentinel-1 change detection + permanent water mask + terrain constraints |
| Open data | Ya | Ya + export ke InaSAFE-compatible |

## vs BMKG App / InaTEWS
- BMKG fokus cuaca & gempa resmi.
- MitiGaze menambahkan **observasi satelit objektif** + fusion + alert personalisasi yang BMKG tidak sediakan di level kelurahan + satelit.

## vs InaSAFE
- InaSAFE adalah tool desktop QGIS untuk impact scenario.
- MitiGaze adalah platform real-time web/PWA dengan alert otomatis.

## Yang Membuat MitiGaze Berbeda (Gebrakan)
1. **Hybrid objective + subjective**: Satelit (objektif) + laporan warga (kontekstual) + BMKG.
2. **Progressive predictive alert** sampai ~30 menit sebelum eskalasi.
3. **Opt-in geofenced multi-channel** (bukan blast).
4. **Silent verification**: laporan yang overlap SAR otomatis terkonfirmasi.
5. **Risk score auditable** (deterministic dulu).
6. **PWA offline-capable** + night-ops UI yang dirancang untuk situasi stres.

Tidak ada sistem di Indonesia saat ini yang menggabungkan Sentinel-1 real-time processing + BMKG + progressive WhatsApp alert + risk fusion dalam satu platform yang mudah dipakai warga.
