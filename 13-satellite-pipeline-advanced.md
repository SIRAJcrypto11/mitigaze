# 13 — Satellite Pipeline (Advanced)

## Sumber Utama
- **Copernicus Data Space Ecosystem (CDSE)**: https://dataspace.copernicus.eu
  - STAC: `https://stac.dataspace.copernicus.eu/v1/`
  - OData download + S3 interface.
  - Library: `cdse-client`, `sentinelhub-py`, atau `pystac-client`.

## Pipeline Sentinel-1 GRD (wajib)

### 1. Search
- Collection: `sentinel-1-grd`
- Filter: IW mode, VV/VH, bbox hotspot Indonesia, tanggal terbaru.
- Prioritas: ascending + descending (fusion max).

### 2. Download
- Prefer RTC (Radiometrically Terrain Corrected) jika tersedia di Planetary Computer atau CDSE processed.
- Jika raw GRD: download via OData/S3.

### 3. Preprocessing (Python pure atau SNAP graph)
- Apply Orbit File (jika belum)
- Thermal Noise Removal
- Radiometric Calibration → sigma0
- Speckle Filter (Lee / Refined Lee / SAR2SAR jika GPU)
- Terrain Correction (Copernicus DEM 30m)
- Convert to dB
- Crop zero-padding (wajib)

### 4. Flood Detection (multi-evidence)
- Absolute threshold (Otsu pada VV/VH)
- Change detection (pre-event vs event, ratio atau difference)
- Permanent water mask (OSM water + JRC GSW)
- Terrain constraints: slope < 5°, HAND (Height Above Nearest Drainage) < 25m
- Morphological cleaning + polygonize

### 5. Output
- Flood MultiPolygon ke PostGIS
- Confidence score
- Area km²
- Metadata scene (orbit, date, polarization)

## Alternatif / Enhancement
- **Sentinel-2** (optical) untuk validasi saat langit cerah.
- **Planetary Computer RTC** untuk skip banyak preprocessing.
- **openEO** untuk processing di cloud Copernicus (hemat bandwidth).
- **ICEYE / Capella** (komersial) nanti untuk resolusi lebih tinggi (opsional).

## Scheduling
- Hotspot (Jakarta, Semarang, Surabaya, Medan, dll.): setiap 6–12 jam.
- On-demand: user/resmi bisa request AOI.
- Pre-compute historical baseline untuk change detection.

## Storage
- Raw scene sementara di R2 atau VPS.
- Hasil polygon di PostGIS.
- Tile di Cloudflare.

## Acceptance
- Dari scene GRD → polygon siap di peta dalam <15 menit di VPS 4–8 vCPU.
- Change detection mengurangi false positive air permanen.
