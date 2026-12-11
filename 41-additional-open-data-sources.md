# 41 — Additional Open Source Data Sources

## Terrain & Elevation
| Data | Resolusi | Lisensi | Kegunaan |
|------|----------|---------|----------|
| Copernicus GLO-30 DEM | 30m | Open | Elevasi dasar, slope |
| Global 30m HAND (ASF / Copernicus) | 30m | CC0 | Terrain constraint flood (HAND) |
| DEMNAS (Indonesia) | 8m (beberapa area) | Free + registrasi | Validasi lokal |
| FABDEM | 30m | Non-commercial | Bare-earth untuk flood modelling |

## Permanent Water Mask
- **JRC Global Surface Water** (occurrence, maximum extent, seasonality)
  - 30m, 1984–sekarang
  - Open (Copernicus)
  - Digunakan untuk permanent water mask agar tidak false positive di sungai/danau.

## Administrative Boundaries
- GADM atau geoBoundaries
- OSM admin boundaries
- Kode adm4 resmi Kemendagri

## Historical Flood
- Flood Explorer Indonesia (Groundsource + OSM intersection, 26 tahun)
- Copernicus Emergency Management Service (rapid mapping)
- ARIA / EOS flood proxy maps (beberapa event historis)

## Lainnya
- OpenStreetMap buildings & roads (Overpass atau Geofabrik extract) untuk exposure sederhana.
- CHIRPS rainfall (historis) untuk validasi.
- GDACS untuk global alert (opsional).

## Strategi Integrasi
1. Download tile yang relevan untuk AOI hotspot saja (hemat storage).
2. Simpan di R2 atau PostGIS (vector) / GeoTIFF (raster).
3. Gunakan sebagai constraint di flood processor (HAND + permanent water).
4. Attribution wajib di UI.
