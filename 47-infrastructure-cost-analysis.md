# 47 — Analisis Biaya Infrastruktur (Cloudflare + Hostinger)

## Cloudflare Workers & Pages

### Free Plan
- Workers: 100.000 request/hari, 10ms CPU per invocation
- Pages: Unlimited static bandwidth & requests, 500 builds/bulan, 20.000 files
- KV: terbatas
- **Cukup untuk**: MVP, demo, testing, traffic rendah

### Paid Plan ($5/bulan minimum)
- 10 juta request/bulan included
- 30 juta CPU ms/bulan included
- Overage: $0.30/juta request, $0.02/juta CPU ms
- KV lebih longgar
- **Cukup untuk**: Produksi awal hingga menengah (ribuan user aktif)

## Kesimpulan untuk MitiGaze
- **MVP & Showcase**: Free plan **cukup**.
- **Produksi awal (ratusan–ribuan user)**: $5 Workers Paid **cukup** dan sangat hemat.
- Edge functions (alert cache, geo-filter) di Workers Paid masih jauh di bawah limit untuk skala awal.

## Hostinger Business
- Digunakan untuk backend (FastAPI), Postgres+PostGIS, Redis, processing Sentinel.
- Biaya tetap (sudah ada).
- Processing berat tetap di sini, bukan di edge.

## Estimasi Total Awal
- Cloudflare: $0–$5/bulan
- Hostinger: sudah ada
- WhatsApp BSP: pay-per-conversation (opsional, mulai kecil)
- **Total tambahan sangat rendah**

## Rekomendasi
Mulai dengan Free. Upgrade ke $5 Workers Paid saat traffic naik atau butuh Workers lebih intensif.
