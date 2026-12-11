# 52 — Accessibility & Inclusive Design Checklist

## WCAG AA Minimum
- Kontras teks ≥ 4.5:1 di dark & light mode.
- Status tidak hanya bergantung warna (gunakan icon + teks).
- Focus visible di semua interactive element.
- Target sentuh ≥ 44px di mobile.

## Bahasa & Keterbacaan
- Bahasa Indonesia sederhana, hindari istilah teknis di UI utama.
- Font size minimum 16px body.
- Support system font scaling.

## Situasi Stres
- Informasi kritis tampil di atas fold.
- Satu aksi utama per layar saat alert tinggi.
- Tidak ada modal yang menghalangi informasi penting.

## Offline & Low Bandwidth
- PWA tetap usable dengan cache.
- Peta degrade graceful (tanpa tiles tetap tampilkan polygon).

## Testing
- VoiceOver / TalkBack basic pass.
- High contrast mode.
- 360px width.
