# 16 — Failure Modes, Chaos Engineering & Self-Healing

## Critical Failure Scenarios

| Failure | Dampak | Deteksi | Mitigasi Otomatis |
|---------|--------|---------|-------------------|
| BMKG rate limit / down | Cuaca & gempa tertunda | Error rate >10% dalam 5 menit | Pakai cache terakhir + tampilkan "data tertunda" + circuit breaker |
| CDSE / Sentinel download gagal | Tidak ada flood polygon baru | Job timeout >20 menit | Retry 3x, fallback ke scene sebelumnya, alert internal |
| Flood processor OOM / crash | Pipeline berhenti | Container restart count | Limit memory, queue job, scale vertikal sementara |
| WhatsApp delivery gagal | User tidak dapat alert | Delivery status failed | Retry + fallback Push + Email, dead letter queue |
| Postgres down | Seluruh sistem berhenti | Health check fail | Backup restore dari R2, read replica (fase lanjut) |
| Cloudflare Workers error | Push tidak terkirim | Error log | Fallback ke backend delivery |
| User GPS permission denied | Tidak bisa geofence | Explicit state | Pakai kelurahan manual yang dipilih user |
| Banyak laporan palsu | Noise di peta | Clustering anomali | Scoring + verifikasi volunteer + silent verification SAR |

## Chaos Testing (wajib di roadmap)
- Matikan BMKG mock → sistem tetap jalan dengan cache + community.
- Matikan satellite service → risk score tetap dihitung dari BMKG + laporan.
- Simulasi 10.000 alert sekaligus → queue tidak overflow, delivery terkontrol.
- Network partition antara VPS dan Cloudflare → PWA tetap usable offline.

## Self-Healing Rules
- Setiap service punya health endpoint.
- Jika 3 job berturut-turut gagal → pause service + alert admin.
- Idempotency key di semua delivery agar tidak double-send.
