# 32 — Arsitektur Database Geospasial (PostGIS Detail)

## SRID
- Semua geom: **EPSG:4326** (WGS84).
- Untuk distance dalam meter: cast ke geography atau pakai ST_DWithin dengan geography.

## Tabel Utama + Index

### flood_polygons
```sql
CREATE TABLE flood_polygons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  geom GEOMETRY(MultiPolygon, 4326) NOT NULL,
  scene_id TEXT,
  acquired_at TIMESTAMPTZ,
  area_km2 FLOAT,
  confidence FLOAT,
  source TEXT DEFAULT 'sentinel-1',
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_flood_geom ON flood_polygons USING GIST (geom);
CREATE INDEX idx_flood_acquired ON flood_polygons (acquired_at DESC);
```

### user_locations
```sql
CREATE TABLE user_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  geom GEOMETRY(Point, 4326) NOT NULL,
  kelurahan_code TEXT,
  radius_m INTEGER DEFAULT 2000,
  is_primary BOOLEAN DEFAULT true
);
CREATE INDEX idx_user_loc_geom ON user_locations USING GIST (geom);
CREATE INDEX idx_user_loc_kelurahan ON user_locations (kelurahan_code);
```

### reports, alerts, bmkg_events
- Semua punya kolom geom + GIST index.
- alerts bisa punya geom ATAU array kelurahan_codes.

## Query Patterns yang Dioptimalkan
- User dalam radius: `ST_DWithin(user.geom::geography, event.geom::geography, radius_m)`
- Polygon intersects kelurahan: `ST_Intersects(flood.geom, kelurahan.geom)`
- Selalu pakai `&&` bounding box dulu jika perlu.

## Administrative Boundaries
- Tabel `administrative_boundaries` dengan geom kelurahan/kabupaten + kode adm4.
- Partial index jika perlu.

## Maintenance
- ANALYZE rutin setelah bulk insert.
- Partitioning by month untuk flood_polygons dan alerts jika volume besar.
- Backup harian ke R2.
