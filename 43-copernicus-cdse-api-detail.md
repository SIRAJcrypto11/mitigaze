# 43 — Copernicus Data Space Ecosystem (CDSE) API Detail

## Endpoint Utama
- **STAC**: `https://stac.dataspace.copernicus.eu/v1/`
- **OData**: `https://catalogue.dataspace.copernicus.eu/odata/v1/`
- **S3**: `https://eodata.dataspace.copernicus.eu` (setelah autentikasi)
- **Token**: `https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token`

## Koleksi Relevan
- `sentinel-1-grd` (prioritas untuk flood)
- `sentinel-1-slc` (jika perlu interferometry nanti)

## Autentikasi
- OAuth2 password grant atau client credentials.
- Access token ~10 menit, refresh token lebih lama.
- Wajib refresh otomatis sebelum expired.

## Rate Limits (General User, perkiraan)
- STAC/OData: ~60–2000 request/menit (bergantung autentikasi).
- Concurrent download: 4
- Bandwidth per connection: 20 MB/s
- Monthly transfer: ~12 TB (rolling 30 hari)

## Workflow MitiGaze
1. STAC search per AOI + date range + orbit direction.
2. Pilih scene terbaik (terbaru, coverage tinggi).
3. Download via OData atau S3 (prefer S3 untuk partial jika mungkin).
4. Simpan di R2 atau local cache.
5. Proses di flood-processor.

## Library Rekomendasi
- `cdse-client` (Python)
- atau `pystac-client` + custom download

## Monitoring
- Log setiap request + status code.
- Alert internal jika error rate tinggi.
