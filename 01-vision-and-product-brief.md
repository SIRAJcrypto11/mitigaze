# 01 — Vision & Product Brief

## Visi
Membuat setiap warga Indonesia di wilayah rawan bencana menerima informasi yang relevan, tepat waktu, dan actionable — dari data satelit objektif + laporan komunitas — tanpa spam dan tanpa mengorbankan privasi.

## Product Brief

**Siapa:**
- Warga di wilayah rawan banjir/gempa/longsor (utama, di HP, satu tangan, situasi stres).
- Relawan RT/RW / komunitas.
- Petugas BPBD / dinas terkait (di laptop).

**Job to be done:**
- Melihat risiko real-time di sekitar mereka.
- Menerima peringatan yang semakin detail seiring waktu (sampai ~30 menit sebelum eskalasi).
- Melaporkan kondisi lapangan dengan mudah.
- Resmi bisa mempublikasikan alert dan melihat gambaran besar.

**Success moment:**
Warga menerima pesan WhatsApp/Push yang jelas: “Air naik di kelurahan Anda. Evakuasi ke titik X. Update berikutnya 20 menit.” Dan mereka bertindak.

**Frekuensi & Stakes:**
Rendah–sedang frekuensi, sangat tinggi stakes. Harus tetap usable saat jaringan buruk dan cahaya rendah.

**Constraints:**
- Hostinger Business + Cloudflare.
- Bahasa Indonesia utama.
- PWA (bisa diinstall, offline partial).
- Tidak boleh blast massal ke seluruh Indonesia.
- Data open (Sentinel, OSM, BMKG) harus diatribusikan.

**Apa yang membuat terasa murahan jika salah:**
- Kartu generik berulang.
- Alert spam.
- Peta yang tidak bisa dipakai di HP.
- Informasi tanpa aksi jelas.

## Art Direction Thesis
Night-ops / high-stakes emergency tool.  
Permukaan gelap netral (canvas gelap, ink terang). Tipografi jelas dan hierarkis — type adalah interface. Density regular-ke-compact. Radius soft kecil. Accent hanya untuk status bahaya (merah/oranye). Motion hanya fungsional. Mobile-first, zona ibu jari dihormati, tidak ada kartu generik.

## Nama Kerja
**MitiGaze** (Mitigasi + Gaze / melihat dari satelit).

## Kategori EKRAF yang Dicakup
- Disaster Mapping (satelit SAR + OSM + laporan)
- Disaster Mitigation (peringatan bertingkat + impact)
- Disaster Recovery (tracking + gotong royong sederhana)
