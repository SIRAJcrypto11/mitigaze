# 63 — Responsive Layout Specification (Mobile / Tablet / Desktop)

## Breakpoints
- Mobile: < 640px
- Tablet: 640–1024px
- Desktop: > 1024px

## Mobile (< 640px)
- Bottom navigation (4 item maksimal): Peta, Alert, Laporan, Profil
- Map full screen
- Status bar sticky di atas: “Wilayah Anda: Normal”
- Bottom sheet untuk detail (bukan modal full)
- Tombol utama besar, target sentuh ≥ 48px
- Tidak ada sidebar

## Tablet (640–1024px)
- Map + panel samping yang bisa di-collapse
- Bottom nav tetap ada atau berubah menjadi side nav tipis
- Detail muncul sebagai side panel

## Desktop (> 1024px)
- Layout 3 kolom:
  - Kiri: daftar alert / filter (240–280px)
  - Tengah: peta (fleksibel)
  - Kanan: detail yang dipilih (320–360px)
- Top bar: logo + search lokasi + notifikasi + profil
- Tidak ada bottom nav

## Prinsip
- Informasi kritis selalu terlihat tanpa scroll di mobile.
- Di desktop, user bisa lihat peta + detail sekaligus.
