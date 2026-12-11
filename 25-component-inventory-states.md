# 25 — Component Inventory & States (Detail)

## Button
- Variants: primary (accent bg), secondary (surface + line), danger (danger bg), ghost.
- Sizes: sm (36px), md (44px), lg (48px).
- States: default, hover, active, focus-visible, disabled, loading (spinner + text).
- Full-width di mobile untuk primary action.

## Field / Input
- Label di atas, selalu terlihat.
- Height min 44px di mobile.
- States: default, focus, error (danger border + pesan di bawah), disabled, success.
- Search input `text-base` (16px).

## Text
- Heading, body, muted, caption, tabular.
- Tidak ada decorative type.

## Status Dot + Label
- Titik 8px + kata (Waspada / Siaga / Bahaya / Normal).
- Bukan chip berwarna penuh.

## Bottom Nav (Mobile)
- 4 item: Peta, Alerts, Lapor, Saya.
- Icon + label.
- Tinggi ~56px + safe-area.
- Active state: accent atau ink lebih terang.

## List Item (Alert / Report)
- Satu baris utama + meta.
- Target sentuh full row ≥44px.
- Status di kiri atau kanan.

## Map Layer Control
- Toggle sederhana, bukan panel penuh di mobile.
- Di desktop bisa lebih detail.

## Dialog / Sheet
- Mobile: bottom sheet.
- Desktop: centered dialog.
- Selalu ada tombol tutup jelas.

## Empty / Loading / Error States
- Empty: pesan jelas + CTA.
- Loading: skeleton berbentuk hasil akhir.
- Error: pesan + tombol coba lagi.

Setiap komponen wajib punya semua states di atas.
