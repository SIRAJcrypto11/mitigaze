# 27 — Desktop UI/UX Specification (Detail)

## Layout
- Sidebar kiri (narrow) atau panel kiri untuk daftar.
- Peta atau konten utama di kanan.
- Header atas dengan judul + aksi utama di kanan.

## Data Banyak
- Tabel, bukan kartu.
- Kolom fixed width, padding `px-3`.
- Angka `tabular-nums`, rata kanan.
- Status = titik + kata.

## Dashboard Resmi
- Tabel event + filter di atas.
- Statistik ringkas di atas tabel (bukan 4 kartu metrik identik).
- Tombol “Publish Alert” di kanan atas.

## Density
- Regular ke compact.
- Tidak ada whitespace berlebihan.

## Keyboard & Focus
- Focus visible jelas.
- Tab order logis.
- Shortcut opsional untuk power user (nanti).

## Responsive
- Dari 1024px ke atas: layout desktop.
- 640–1024: hybrid (panel collapsible).

Semua layar desktop tetap hormati tokens dan anti-slop.
