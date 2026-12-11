# 05 — UI/UX Design System & Tokens

## Art Direction (ulang untuk agent)
Night-ops / high-stakes. Canvas gelap, ink terang, accent hanya untuk bahaya. Type adalah interface. Density regular-compact. Radius soft kecil. Motion fungsional.

## Tokens (wajib dipakai, tidak ada magic hex)

### Color Roles
- canvas: `#0F1419`
- surface: `#1A212B`
- surface-raised: `#242D3A`
- ink: `#F0F4F8`
- ink-muted: `#A0AEC0`
- line: `#2D3748`
- accent: `#F59E0B` (warning/oranye)
- danger: `#EF4444`
- success: `#10B981`
- focus: `#3B82F6`

### Type
- Font: "Geist" atau "IBM Plex Sans" (bukan Inter/Roboto).
- Scale: 12 / 14 / 16 / 18 / 24 / 32 px.
- Weight: 400 regular, 500 medium, 600 semibold.
- Angka: tabular-nums.

### Space
4, 8, 12, 16, 24, 32, 48, 64.

### Radius
4px (input), 8px (button/card kecil), 12px (panel).

### Motion
Duration 150–250ms, easing ease-out. Hanya untuk feedback (bukan dekorasi).

## Platform Rules
- Mobile (360–412px): satu kolom, bottom nav, bilah aksi di atas nav, safe-area.
- Desktop: panel + peta, tabel untuk data banyak.
- Target sentuh ≥44px.
- Input search `text-base` (16px) agar iOS tidak zoom.

## Anti-Slop
- Tidak ada kartu generik berulang.
- Tidak ada hero gradient.
- Status = titik + kata, bukan chip warna-warni.
- Hierarchy by type + space, bukan box.
