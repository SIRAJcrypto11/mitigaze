# 46 — End-to-End Resilience Checklist

## Pre-Deployment
- [ ] Token CDSE refresh otomatis
- [ ] Circuit breaker di bmkg-service & satellite-service
- [ ] Cache Redis untuk BMKG & alert aktif
- [ ] DLQ aktif
- [ ] Idempotency key di semua delivery
- [ ] Health check semua service
- [ ] Backup scene terakhir tersimpan di R2

## Runtime
- [ ] Graceful degradation jika satelit atau BMKG down
- [ ] User tetap bisa lihat peta + alert terakhir
- [ ] Attribution selalu tampil
- [ ] Tidak ada double-alert

## Post-Incident
- [ ] Log lengkap untuk root cause
- [ ] Replay job dari DLQ jika perlu
- [ ] Update dokumentasi jika pola gagal baru ditemukan

Semua mekanisme di atas harus diimplementasi, bukan hanya didokumentasikan.
