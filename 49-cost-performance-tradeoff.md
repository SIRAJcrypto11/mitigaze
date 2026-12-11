# 49 — Cost vs Performance Trade-off & Scaling Path

## Fase MVP
- Cloudflare Free
- Hostinger existing
- Processing sederhana
- **Biaya tambahan: $0**

## Fase Produksi Awal
- Cloudflare Workers Paid $5
- Cache lebih agresif
- **Biaya tambahan: ~$5/bulan**

## Fase Skala
- Tetap Workers Paid (overage rendah jika cache baik)
- Jika processing butuh lebih: naikkan Hostinger atau tambah VPS
- WhatsApp volume naik → biaya BSP sesuai pemakaian

## Prinsip Hemat
1. Cache sebanyak mungkin di edge.
2. Processing berat hanya di origin.
3. Polling BMKG & CDSE terbatas ke hotspot.
4. Tidak ada blast massal.
5. Monitor usage Cloudflare agar tidak overage tak terduga.

## Kesimpulan
Cloudflare $5 **lebih dari cukup** untuk produksi awal. Free sudah cukup untuk showcase. Infrastruktur yang ada (Hostinger + Cloudflare) sangat cocok dan hemat untuk MitiGaze.
