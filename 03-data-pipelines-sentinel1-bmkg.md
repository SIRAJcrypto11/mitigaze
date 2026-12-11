# 03 — Data Pipelines: Sentinel-1 SAR + BMKG

## A. Pipeline Sentinel-1 GRD Flood Mapping

### Sumber Data
- Copernicus Data Space Ecosystem (CDSE) / Sentinel Hub free quota.
- Product: Sentinel-1 GRD IW (VV/VH preferred).

### Langkah Processing (wajib diimplementasi)

1. **Query & Download**
   - Cari scene terbaru di AOI (bbox atau polygon kelurahan/kabupaten).
   - Download via CDSE API atau sentinelhub-py / odc-stac.

2. **Preprocessing** (bisa via SNAP GPT graph atau pure Python)
   - Apply Orbit File
   - Thermal Noise Removal
   - Radiometric Calibration → sigma0
   - Speckle Filtering (Lee atau Refined Lee, window 5x5)
   - Range-Doppler Terrain Correction (Copernicus DEM atau SRTM)
   - Convert to dB

3. **Water / Flood Detection**
   - Metode cepat: Otsu + minimum method pada histogram VV atau VH.
   - Atau change detection: ratio/difference dengan citra pre-event terdekat.
   - Mask air permanen (OSM waterways/water atau JRC Global Surface Water).
   - Morphological cleaning (opening + closing).

4. **Output**
   - Binary mask GeoTIFF.
   - Polygonize → GeoJSON / PostGIS MultiPolygon.
   - Simpan metadata: timestamp scene, confidence, area km².

### Jadwal
- Cron setiap 6–12 jam untuk hotspot (Jakarta, Semarang, Surabaya, dll.).
- On-demand untuk area yang diminta user/resmi.

### Library
Rasterio, GeoPandas, shapely, scikit-image, xarray, optionally SNAP Python bindings.

## B. Integrasi BMKG

### Endpoint Publik (gratis, rate limit ~60/menit)
- Prakiraan cuaca: `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4={kode_kelurahan}`
- Gempa terbaru: endpoint autogempa / felt.
- Nowcast / peringatan dini cuaca (jika tersedia CAP).

### Cara Integrasi
- Polling backend setiap 5–15 menit.
- Simpan ke tabel `bmkg_events` dan `weather_forecasts`.
- Gabungkan dengan data satelit:
  - Jika BMKG hujan deras + SAR menunjukkan perubahan air → naikkan risk score.
  - Gempa terbaru langsung muncul di peta + trigger alert jika magnitude tinggi di area user.

### Attribution
Selalu tampilkan “Data cuaca & gempa: BMKG”.

## C. Data Lain
- OpenStreetMap buildings & roads (Overpass atau extract).
- OpenAerialMap untuk citra tambahan.
- Elevasi: Copernicus DEM (gratis).

## Acceptance Criteria Pipeline
- Bisa generate flood polygon dari satu scene Sentinel-1 dalam <15 menit di VPS.
- Polygon tersimpan di PostGIS dan muncul di MapLibre.
- BMKG gempa terbaru muncul di peta dalam <2 menit setelah polling.
