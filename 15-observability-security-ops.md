# 15 — Observability, Security, Scalability & Operations

## Observability
- Logging: structured JSON (request id, user id, service).
- Metrics: jumlah alert terkirim, latency pipeline SAR, error rate BMKG, flood polygon generated.
- Alerts internal: jika service down >2 menit, pipeline gagal 3x berturut-turut.
- Tools: Prometheus + Grafana (self-host di VPS) atau Cloudflare.

## Security
- Secrets di environment / Cloudflare Secrets (bukan di repo).
- Rate limiting di gateway.
- Input validation ketat (koordinat, foto, teks).
- RLS atau API-level authorization.
- Audit log untuk aksi Official/Admin.
- Regular dependency update.

## Scalability Path
1. Single VPS + Cloudflare (awal).
2. Pisah processing service ke VPS kedua.
3. Read replica Postgres.
4. Horizontal container scale.
5. Nanti: Kubernetes jika volume sangat besar.

## Backup & Recovery
- Postgres backup harian ke R2.
- Flood polygon & alert history tidak boleh hilang.
- Disaster recovery plan: bisa restore dalam <1 jam.

## Cost Control
- Gunakan free tier CDSE / Planetary Computer.
- Cache BMKG agresif.
- Processing hanya hotspot + on-demand.
- Cloudflare free tier + Workers paid hanya jika perlu.

## Compliance & Attribution
- Selalu tampilkan sumber data.
- Patuhi rate limit BMKG & CDSE.
- WhatsApp template harus disetujui Meta.
