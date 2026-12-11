# 36 — Dark Mode & Light Mode System (Complete)

## Prinsip
- **Dark mode adalah default** (night-ops, situasi stres, cahaya rendah).
- Light mode tersedia sebagai opsi (user preference + system preference).
- Semua token punya versi light dan dark.
- Tidak ada hard-coded color di komponen.

## Token Mapping

### Dark (default)
```css
:root, [data-theme="dark"] {
  --color-canvas: #0F1419;
  --color-surface: #1A212B;
  --color-surface-raised: #242D3A;
  --color-ink: #F0F4F8;
  --color-ink-muted: #A0AEC0;
  --color-line: #2D3748;
  --color-accent: #F59E0B;
  --color-accent-ink: #0F1419;
  --color-danger: #EF4444;
  --color-success: #10B981;
  --color-focus: #3B82F6;
}
```

### Light
```css
[data-theme="light"] {
  --color-canvas: #F7F8FA;
  --color-surface: #FFFFFF;
  --color-surface-raised: #F1F3F5;
  --color-ink: #1A202C;
  --color-ink-muted: #4A5568;
  --color-line: #E2E8F0;
  --color-accent: #D97706;
  --color-accent-ink: #FFFFFF;
  --color-danger: #DC2626;
  --color-success: #059669;
  --color-focus: #2563EB;
}
```

## Implementation Rules
- Gunakan `data-theme` attribute di `<html>`.
- Deteksi system preference: `prefers-color-scheme`.
- User bisa override dan disimpan di localStorage / DB.
- Toggle di halaman Pengaturan (Saya).
- MapLibre style juga berganti (dark tiles vs light tiles).
- Status dots tetap readable di kedua mode.
- Kontras AA minimum di kedua mode.

## Map Themes
- Dark: MapLibre dark style atau custom dark.
- Light: MapLibre light / OSM standard.
- Flood polygon fill opacity disesuaikan agar tetap jelas.

## Testing
- Screenshot di 360px dark + light.
- Pastikan tidak ada elemen yang hilang atau kontras gagal.
