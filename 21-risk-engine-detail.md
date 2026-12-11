# 21 — Risk Engine & Predictive Model Detail

## Input Features
- BMKG: intensitas hujan (atau proxy dari deskripsi), nowcast level
- Satellite: area flood baru (km²), confidence, waktu sejak scene
- Community: jumlah laporan verified dalam 6 jam di radius
- Terrain: elevasi rata-rata, slope, HAND
- Historical: berapa kali area ini banjir dalam 12 bulan terakhir (dari polygon historis)

## Model Sederhana (fase awal)
Skor = 
- 0.35 * normalisasi_hujan_bmkg
- 0.30 * normalisasi_area_sar
- 0.20 * normalisasi_laporan
- 0.15 * normalisasi_historis

Threshold:
- 0–30: Normal
- 31–60: Waspada
- 61–80: Siaga
- 81–100: Bahaya

## Predictive
- Jika skor naik >20 poin dalam 3 jam + hujan BMKG tinggi → prediksi "air naik dalam 1–3 jam".
- Simpan time-series skor per kelurahan.

## Fase Lanjut
- Random Forest atau gradient boosting sederhana dengan data historis.
- Feature importance ditampilkan di dashboard resmi.

Semua perhitungan deterministic dulu (bisa diaudit), ML hanya enhancement.
