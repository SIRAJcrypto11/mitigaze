# 24 — Design Tokens Expanded (Living System)

## Color Roles (CSS variables)
```css
--color-canvas: #0F1419;
--color-surface: #1A212B;
--color-surface-raised: #242D3A;
--color-ink: #F0F4F8;
--color-ink-muted: #A0AEC0;
--color-line: #2D3748;
--color-accent: #F59E0B;
--color-accent-ink: #0F1419;
--color-danger: #EF4444;
--color-warning: #F59E0B;
--color-success: #10B981;
--color-focus: #3B82F6;
```

## Type
- Family: "Geist" (primary), fallback "IBM Plex Sans", system-ui.
- Scale: 12 / 14 / 16 / 18 / 20 / 24 / 32 / 40 px.
- Line-height: 1.4 (body), 1.2 (heading).
- Weight: 400 / 500 / 600.
- Tabular-nums untuk angka, jarak, waktu, skor.

## Space Scale (4-based)
4, 8, 12, 16, 20, 24, 32, 40, 48, 64.

## Radius
- 4px: input, badge kecil
- 8px: button, list item
- 12px: panel, dialog
- 999px: hanya untuk pill status kecil jika perlu

## Elevation
- Tidak ada shadow berat. Gunakan surface-raised + line 1px.
- Shadow hanya untuk dialog/modal (sangat soft).

## Motion
- Duration: 150ms (micro), 250ms (panel).
- Easing: ease-out.
- Hanya untuk feedback (button press, list appear, map fly-to).
- Honor `prefers-reduced-motion`.

## Icon
- Stroke 1.5–2px, consistent.
- Size: 20px (inline), 24px (button), 28px (nav).
- Library: Lucide atau custom SVG set sederhana.

## Breakpoints
- Mobile: <640px (prioritas)
- Tablet: 640–1024px
- Desktop: >1024px

## Safe Area
- Selalu hormati `env(safe-area-inset-*)`.
- Bottom nav + action bar dihitung bersama safe-area.
