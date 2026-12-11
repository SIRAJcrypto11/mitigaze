# 18 — Integrasi Sistem Indonesia Lain & Open Source

## InaSAFE (inspirasi & kompatibilitas)
- Open source (GPL), QGIS plugin untuk impact assessment.
- MitiGaze bisa export flood polygon dalam format yang bisa dibaca InaSAFE.
- Exposure data (bangunan, jalan dari OSM) bisa dipakai untuk estimasi dampak sederhana (jumlah bangunan terdampak).

## InaTEWS / BMKG Gempa-Tsunami
- Tidak ada public API real-time penuh seperti cuaca.
- Gunakan endpoint gempa yang sudah ada + tsunami_potential flag.
- Tampilkan link ke inatews.bmkg.go.id untuk detail.
- Nanti (fase lanjut): pantau RSS atau scrape ringan InaTEWS jika diizinkan.

## OpenStreetMap
- Buildings, roads, waterways untuk permanent water mask & exposure.
- Overpass API atau extract.
- Kontribusi balik: polygon flood terverifikasi bisa diusulkan sebagai changeset (opsional, dengan attribution).

## PetaBencana / SITI style
- Inspirasi community reporting.
- Jangan copy code, tapi adopsi filosofi open data + community verification.

## Data Administrasi
- Kode adm4 dari Kemendagri.
- Boundary kelurahan/kabupaten di PostGIS (bisa dari BIG atau OSM).

## Lainnya
- OpenAerialMap untuk citra tambahan.
- Copernicus DEM / SRTM untuk elevasi & HAND.
