# 12 — Integrasi BMKG (Detail & Akurat)

## Endpoint Resmi (tanpa API key, rate limit ~60 req/menit/IP)

### Cuaca
- **Prakiraan 3 hari per kelurahan**:  
  `GET https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4={kode_adm4}`  
  Contoh: `31.71.03.1001` (Kemayoran).  
  Update 2x sehari. Data per 3 jam: suhu, kelembapan, cuaca, angin, awan.

### Gempa
- **Gempa terbaru**: `https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json`
- **15 gempa M≥5**: `https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json`
- **15 gempa dirasakan**: `https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json`

### Nowcast / Peringatan Dini
- RSS/CAP: `https://bmkg.go.id/alerts/nowcast` atau wrapper community.
- Alternatif wrapper (tanpa key, CORS open): `https://bmkg-api.dhanypedia.com/v1/nowcast/warnings`

## Strategi Integrasi di MitiGaze

1. **bmkg-service** polling:
   - Cuaca: setiap 30–60 menit untuk kelurahan hotspot + user opt-in.
   - Gempa: setiap 1–2 menit.
   - Nowcast: setiap 2–5 menit.
2. Cache agresif di Redis (TTL sesuai update BMKG).
3. Normalisasi ke schema internal (geom Point, level, timestamp UTC).
4. Attribution wajib di UI: “Data: BMKG”.
5. Fallback: jika rate limit, pakai cache terakhir + tampilkan “data mungkin tertunda”.

## Data Model Internal
- `weather_forecasts`: adm4, timestamp, temp, humidity, weather_desc, rain_potential, geom
- `earthquake_events`: magnitude, depth, coordinates, region, tsunami_potential, felt_intensity
- `weather_warnings`: province, level, valid_until, description

## Fusion dengan Satellite
- Hujan deras BMKG + SAR change detection → naikkan risk score.
- Gempa M≥5 di radius user → langsung trigger alert level Siaga/Bahaya.

## Kode Wilayah
- Gunakan dataset kode adm4 resmi (Kemendagri). Simpan di tabel `administrative_boundaries` (PostGIS).
- Endpoint search kelurahan bisa dibuat sendiri atau pakai Overpass/Nominatim.
