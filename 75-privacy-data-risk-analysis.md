# 75 — Privacy Data Risk Analysis

## Data yang Dikumpulkan
| Data | Sensitivitas | Sumber |
|------|--------------|--------|
| Lokasi user (kasar / kelurahan) | Tinggi | Opt-in |
| Nomor WhatsApp / email | Tinggi | Opt-in |
| Laporan komunitas + foto | Sedang–Tinggi | User |
| Device token (push) | Sedang | Otomatis |
| Log akses | Rendah | Sistem |

## Risiko Utama

### 1. Lokasi Presisi
- **Risiko**: Lokasi terlalu detail bisa mengungkapkan rumah seseorang.
- **Mitigasi**: 
  - Default hanya sampai level kelurahan / kecamatan.
  - Presisi tinggi hanya untuk laporan yang user kirim sendiri.
  - Tidak simpan riwayat lokasi terus-menerus.

### 2. Identifikasi Melalui Laporan
- **Risiko**: Foto + lokasi + waktu bisa mengidentifikasi individu.
- **Mitigasi**:
  - Foto opsional.
  - Strip EXIF metadata.
  - Laporan bisa anonim.
  - Retensi terbatas.

### 3. Kebocoran Data Kontak
- **Risiko**: Nomor WhatsApp / email bocor → spam atau penyalahgunaan.
- **Mitigasi**:
  - Enkripsi at rest.
  - Akses terbatas (hanya alert-service).
  - Tidak pernah dibagikan ke pihak ketiga.
  - User bisa hapus kapan saja.

### 4. AI Processing
- **Risiko**: Data pribadi terkirim ke model.
- **Mitigasi**:
  - Tidak kirim data pribadi ke AI Gateway.
  - Hanya kirim data agregat / polygon / teks laporan yang sudah dianonimkan.
  - Log AI call tanpa PII.

### 5. Retensi Berlebihan
- **Risiko**: Data lama tetap tersimpan tanpa guna.
- **Mitigasi**:
  - Alert history: 90 hari.
  - Laporan komunitas: 1 tahun (atau sampai user hapus).
  - Log: 30 hari.
  - Auto-delete.

### 6. Akses Tidak Sah
- **Risiko**: Admin atau penyerang melihat data user.
- **Mitigasi**:
  - Role-based access.
  - Audit log untuk akses data sensitif.
  - Tidak ada bulk export data pribadi di MVP.

## Prinsip yang Diterapkan
- **Privacy by Design**
- **Data Minimization**
- **Purpose Limitation** (hanya untuk mitigasi bencana)
- **User Control** (opt-in, bisa hapus, bisa lihat data sendiri)
- **Transparency** (jelaskan data apa yang dipakai)

## Rekomendasi Tambahan
- Buat halaman “Privasi” yang sederhana di app.
- Saat pertama kali minta lokasi / notifikasi, jelaskan manfaatnya dengan jelas.
- Sediakan tombol “Hapus akun & data” yang benar-benar bekerja.

Risiko privasi di sistem ini manageable selama prinsip di atas diikuti secara konsisten.
