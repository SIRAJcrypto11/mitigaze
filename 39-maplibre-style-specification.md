# 39 — MapLibre Style & Layer Specification (Dark + Light)

## Base Style
- Dark: custom atau MapLibre dark (contoh: `https://demotiles.maplibre.org/style.json` dimodifikasi, atau style dark dari MapTiler/OpenMapTiles).
- Light: style OSM-like yang bersih.

## Layers yang Harus Ada
1. **Flood polygons** (fill + outline)
   - Fill: accent/danger dengan opacity 0.35–0.5
   - Outline: lebih solid
2. **User location** (circle)
3. **Reports** (circle + icon)
4. **Earthquakes** (circle sized by magnitude)
5. **Administrative boundaries** (line, optional, muted)

## Interaction
- Click polygon → popup dengan area, confidence, waktu scene.
- Click report → popup dengan foto + deskripsi.
- Fly-to dari alert list.

## Performance
- Vector tiles atau GeoJSON sederhana untuk MVP.
- Cluster reports jika banyak.
- Max zoom sesuai data.

## Attribution
- Selalu tampilkan di pojok peta: “Data: BMKG, Copernicus Sentinel-1, OSM”.

## Theme Switching
- Ganti style URL saat user ganti theme.
- Re-add layers setelah style load.
