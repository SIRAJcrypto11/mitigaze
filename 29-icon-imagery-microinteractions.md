# 29 — Icon System, Imagery & Micro-interactions

## Icon Rules
- Consistent stroke 1.75px.
- Size tokens: 16, 20, 24, 28.
- Set minimal: map, alert, report, user, location, layers, close, chevron, check, warning.
- Library: Lucide React (atau set custom SVG).

## Imagery
- Tidak ada ilustrasi hero.
- Peta adalah hero.
- Foto hanya di laporan (user-generated).
- Attribution kecil di pojok peta.

## Micro-interactions
- Button press: scale 0.98 + opacity.
- List item appear: fade + slight translate (150ms).
- Map fly-to: smooth.
- Status change: color transition.
- Reduced motion: disable semua non-essential.

## Loading
- Skeleton, bukan spinner penuh layar.
- Map: skeleton atau placeholder tiles.

## Feedback
- Toast singkat untuk success/error non-blocking.
- Dialog untuk destructive.
