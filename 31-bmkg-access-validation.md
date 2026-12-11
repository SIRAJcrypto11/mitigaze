# 31 — Validasi Akses Data BMKG (Konkret)

## Status Validasi
Semua endpoint di bawah **gratis, tanpa API key**, dan resmi/dikonfirmasi dari halaman BMKG dan dokumentasi komunitas yang stabil.

### Cuaca (Resmi)
- Endpoint: `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4={kode}`
- Contoh valid: `31.71.03.1001` (Kemayoran)
- Rate limit resmi: **60 permintaan per menit per IP**
- Update: 2x sehari, data per 3 jam, 3 hari ke depan
- Attribution wajib: tampilkan “Data: BMKG”

### Gempa (Resmi)
- Autogempa: `https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json`
- Gempaterkini (M≥5): `https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json`
- Gempadirasakan: `https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json`
- Termasuk flag tsunami_potential

### Nowcast
- Wrapper komunitas yang stabil (tanpa key): `https://bmkg-api.dhanypedia.com/v1/nowcast/warnings`
- Atau RSS/CAP BMKG langsung jika tersedia

## Strategi Anti-Rate-Limit di MitiGaze
1. Polling hanya untuk kelurahan hotspot + user yang opt-in (bukan seluruh Indonesia sekaligus).
2. Cache di Redis dengan TTL sesuai update BMKG (cuaca 30–60 menit, gempa 1–2 menit).
3. Circuit breaker jika error rate >10%.
4. Fallback: tampilkan data cache terakhir + badge “data mungkin tertunda”.
5. Attribution selalu terlihat di UI.

## Kesimpulan
Akses BMKG **valid, gratis, dan cukup** untuk MVP dan produksi awal. Tidak perlu API key resmi untuk cuaca & gempa.
