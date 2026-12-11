# 51 — Operational Runbooks (Incident & Recovery)

## Runbook: CDSE Down
1. Deteksi: health check gagal > 10 menit.
2. Aktifkan circuit breaker.
3. Tampilkan badge “Data satelit tertunda” di UI.
4. Gunakan scene cache terakhir.
5. Notifikasi internal ke admin.
6. Setelah pulih: proses backlog scene.

## Runbook: BMKG Rate Limit / Down
1. Turunkan polling frequency.
2. Gunakan cache Redis.
3. Tampilkan badge “Data BMKG tertunda”.
4. Lanjutkan dengan data satelit saja.

## Runbook: WhatsApp Delivery Failure Spike
1. Cek status BSP.
2. Fallback otomatis ke Push + Email.
3. Review DLQ.
4. Requeue yang bisa.

## Runbook: Database Down
1. Aktifkan read-only mode jika memungkinkan.
2. Gunakan backup R2 untuk data kritis.
3. Notifikasi user “Layanan terbatas”.

## Runbook: High Latency
1. Cek Cloudflare analytics.
2. Periksa cache hit ratio.
3. Scale origin jika perlu.

Semua runbook harus diuji minimal sekali.
