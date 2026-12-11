# 64 — Interaction & Click States Detail

## Map Interaction
- Klik polygon banjir → buka bottom sheet (mobile) / side panel (desktop)
- Isi panel:
  - Judul: “Genangan terdeteksi”
  - Confidence: 87%
  - Luas: 12,4 km²
  - Waktu: 2 jam lalu
  - Sumber: Sentinel-1
  - Tombol: “Lihat Detail” (primary), “Laporkan” (secondary)

## Alert List Item
- Klik → expand inline atau buka detail
- Status badge warna + teks
- Tidak ada hover yang mengubah layout drastis

## Button States
- Default, Hover (sedikit gelap), Active (scale 0.98), Disabled (opacity 50%), Loading (spinner)

## Floating Info
- Tooltip ringan untuk icon
- Tidak ada tooltip yang menutupi informasi penting
- Info window di peta: ringkas, maksimal 3 baris

## Empty & Loading
- Loading: skeleton, bukan spinner besar
- Empty: ilustrasi sederhana + 1 kalimat + 1 tombol

## Error
- Pesan singkat + aksi (“Coba lagi”)
- Tidak menakutkan.
