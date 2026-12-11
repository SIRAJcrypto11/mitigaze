# 08 — Database Schema (PostGIS)

## Tabel Utama

### users
- id (uuid)
- email, phone (optional, encrypted)
- role
- created_at

### user_locations
- id
- user_id
- geom (Point)
- kelurahan_code (adm4)
- radius_km
- is_primary

### alert_preferences
- user_id
- channels (jsonb: push, whatsapp, email)
- min_level
- quiet_hours

### flood_polygons (hasil Sentinel-1)
- id
- geom (MultiPolygon)
- scene_id
- acquired_at
- area_km2
- confidence
- source = 'sentinel-1'

### reports
- id
- user_id
- geom (Point)
- type
- description
- photo_url
- status (pending / verified / rejected)
- created_at

### alerts
- id
- level (waspada/siaga/bahaya)
- title, body
- geom atau kelurahan_codes
- starts_at, ends_at
- source (system / official)
- created_by

### alert_deliveries
- id
- alert_id
- user_id
- channel
- status
- sent_at

### bmkg_events
- id
- type (earthquake / weather)
- data (jsonb)
- geom
- received_at

### jobs
- id
- type (sentinel_process / alert_send)
- status
- payload
- created_at

## Index
- GIST pada semua kolom geom.
- Index pada kelurahan_code, level, created_at.

Semua spatial query pakai PostGIS (ST_DWithin, ST_Intersects, dll.).
