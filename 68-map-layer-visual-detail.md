# 68 — Map Layer & Visual Detail (Light Theme)

## Base Map
- Style terang, rendah kontras agar polygon menonjol
- Label jalan dan tempat tetap terbaca

## Flood Polygon
- Fill: `#3B82F6` opacity 0.25
- Stroke: `#2563EB` 2px
- Hover: opacity naik ke 0.4
- Selected: stroke lebih tebal + glow lembut

## Alert Markers
- Normal: hijau
- Waspada: kuning
- Bahaya: merah
- Cluster saat zoom out

## Controls
- Zoom + / − (kanan atas)
- Layer toggle (bawah zoom)
- Locate me (kanan bawah mobile)

## Legend
- Kecil, pojok kiri bawah
- Hanya muncul jika ada layer aktif

## Performance
- Simplify polygon di zoom rendah
- Lazy load detail saat klik
