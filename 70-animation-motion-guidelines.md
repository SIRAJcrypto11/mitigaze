# 70 — Animation & Motion Guidelines

## Prinsip
- Cepat dan purposeful
- Tidak mengganggu di situasi stres
- Durasi pendek

## Durasi
- Micro: 150ms (button press, badge)
- Standard: 250ms (sheet, panel)
- Tidak ada animasi > 400ms di flow utama

## Yang Boleh
- Bottom sheet slide up
- Panel fade + slight slide
- Button scale 0.98 on press
- Skeleton pulse lembut

## Yang Tidak Boleh
- Bounce berlebihan
- Animasi yang menunda informasi
- Confetti atau efek meriah
- Auto-playing motion yang tidak bisa dihentikan

## Reduced Motion
- Hormati `prefers-reduced-motion`
- Jika aktif, hilangkan animasi non-esensial.
