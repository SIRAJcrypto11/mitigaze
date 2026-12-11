# 10 — Innovative Ideas & Edge Cases

## Ide Gebrakan yang Harus Diimplementasi

1. **Progressive Disclosure Alert**
   Pesan pertama sangat singkat. Pesan berikutnya (15–30 menit) lebih detail: peta kecil, titik evakuasi, update satelit.

2. **Risk Score Prediktif**
   Gabungan: curah hujan BMKG + elevasi + historis banjir SAR + jumlah laporan warga → skor 0–100. Naikkan level sebelum air terlihat di SAR terbaru.

3. **Silent Verification**
   Laporan warga yang lokasinya cocok dengan polygon SAR otomatis naik status “terkonfirmasi satelit”.

4. **Family Alert**
   Satu user bisa menambahkan hingga 3 nomor keluarga (semua harus opt-in sendiri).

5. **Evacuation Point Layer**
   Titik evakuasi resmi (bisa diisi BPBD) muncul otomatis saat level Siaga ke atas.

## Edge Cases Kemanusiaan

- User di daerah tanpa sinyal: PWA cache alert terakhir + peta dasar.
- Lansia / yang tidak paham app: pesan WhatsApp sangat sederhana + link ke peta.
- Banyak laporan palsu: sistem scoring + verifikasi volunteer.
- Rate limit BMKG/Sentinel: caching agresif + fallback.
- WhatsApp template ditolak: fallback ke Push + Email.
- User pindah kelurahan: update lokasi mudah di pengaturan.

## Attribution Wajib
- “Citra banjir: Sentinel-1 (ESA/Copernicus)”
- “Cuaca & gempa: BMKG”
- “Peta dasar: OpenStreetMap”

Semua ide di atas harus tercermin di kode dan UI, bukan hanya di dokumen.
