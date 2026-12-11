-- MitiGaze PostGIS schema (plans 08, 32). All geometries EPSG:4326, GIST indexed.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_enc TEXT, email_hash TEXT UNIQUE,
  phone_enc TEXT, phone_hash TEXT,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'citizen' CHECK (role IN ('citizen','volunteer','official','admin')),
  region_codes TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS magic_links (
  token_hash TEXT PRIMARY KEY, email_hash TEXT NOT NULL, email_enc TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS administrative_boundaries (
  adm4 TEXT PRIMARY KEY, kelurahan TEXT NOT NULL, kecamatan TEXT, kotkab TEXT, provinsi TEXT,
  centroid GEOMETRY(Point, 4326) NOT NULL,
  geom GEOMETRY(MultiPolygon, 4326) NOT NULL,
  boundary_source TEXT DEFAULT 'approx-buffer-1km (centroid BMKG)'
);
CREATE INDEX IF NOT EXISTS idx_adm_geom ON administrative_boundaries USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_adm_centroid ON administrative_boundaries USING GIST (centroid);
CREATE INDEX IF NOT EXISTS idx_adm_name ON administrative_boundaries (lower(kelurahan));

CREATE TABLE IF NOT EXISTS user_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  geom GEOMETRY(Point, 4326) NOT NULL,
  kelurahan_code TEXT REFERENCES administrative_boundaries(adm4),
  label TEXT, radius_m INTEGER NOT NULL DEFAULT 2000 CHECK (radius_m BETWEEN 100 AND 50000),
  is_primary BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_loc_geom ON user_locations USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_user_loc_kelurahan ON user_locations (kelurahan_code);

CREATE TABLE IF NOT EXISTS alert_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  channels JSONB NOT NULL DEFAULT '{"push": true, "whatsapp": false, "email": false}',
  min_level TEXT NOT NULL DEFAULT 'waspada' CHECK (min_level IN ('waspada','siaga','bahaya')),
  quiet_start TIME, quiet_end TIME,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS family_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, phone_enc TEXT NOT NULL, phone_hash TEXT NOT NULL,
  opted_in BOOLEAN NOT NULL DEFAULT false, opt_in_token TEXT,
  created_at TIMESTAMPTZ DEFAULT now(), UNIQUE (user_id, phone_hash)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS satellite_scenes (
  id TEXT PRIMARY KEY, collection TEXT, acquired_at TIMESTAMPTZ, orbit_direction TEXT, polarization TEXT,
  footprint GEOMETRY(Geometry, 4326), properties JSONB, source TEXT DEFAULT 'cdse-stac',
  fetched_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scene_fp ON satellite_scenes USING GIST (footprint);
CREATE INDEX IF NOT EXISTS idx_scene_acq ON satellite_scenes (acquired_at DESC);

CREATE TABLE IF NOT EXISTS flood_polygons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  geom GEOMETRY(MultiPolygon, 4326) NOT NULL,
  scene_id TEXT, acquired_at TIMESTAMPTZ, area_km2 DOUBLE PRECISION, confidence DOUBLE PRECISION,
  source TEXT NOT NULL DEFAULT 'sentinel-1', method TEXT, kelurahan_code TEXT, is_active BOOLEAN DEFAULT true,
  metadata JSONB DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_flood_geom ON flood_polygons USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_flood_acquired ON flood_polygons (acquired_at DESC);

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  geom GEOMETRY(Point, 4326) NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('banjir','genangan','longsor','gempa','pohon_tumbang','jalan_putus','lainnya')),
  description TEXT, photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  verified_by_satellite BOOLEAN NOT NULL DEFAULT false, satellite_polygon_id UUID REFERENCES flood_polygons(id) ON DELETE SET NULL,
  confidence DOUBLE PRECISION DEFAULT 0.3, verified_by UUID, verified_at TIMESTAMPTZ,
  kelurahan_code TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reports_geom ON reports USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_reports_created ON reports (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_kel ON reports (kelurahan_code);

CREATE TABLE IF NOT EXISTS alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level TEXT NOT NULL CHECK (level IN ('waspada','siaga','bahaya')),
  hazard TEXT NOT NULL DEFAULT 'flood',
  title TEXT NOT NULL, body TEXT, message_short TEXT, message_long TEXT,
  geom GEOMETRY(Geometry, 4326), kelurahan_codes TEXT[] DEFAULT '{}',
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(), ends_at TIMESTAMPTZ,
  source TEXT NOT NULL DEFAULT 'system' CHECK (source IN ('system','official')),
  created_by UUID, sequence INTEGER NOT NULL DEFAULT 1, parent_alert_id UUID REFERENCES alerts(id),
  evacuation_point_id UUID, metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alerts_geom ON alerts USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_alerts_level ON alerts (level);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_kel ON alerts USING GIN (kelurahan_codes);

CREATE TABLE IF NOT EXISTS alert_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id UUID NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  family_contact_id UUID REFERENCES family_contacts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('push','whatsapp','email','feed')),
  status TEXT NOT NULL DEFAULT 'queued',
  idempotency_key TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0, error TEXT, provider_ref TEXT,
  sent_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deliv_alert ON alert_deliveries (alert_id);
CREATE INDEX IF NOT EXISTS idx_deliv_created ON alert_deliveries (created_at DESC);

CREATE TABLE IF NOT EXISTS dead_letter_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL, payload JSONB NOT NULL, error TEXT, attempts INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(), requeued_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS bmkg_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT UNIQUE NOT NULL, type TEXT NOT NULL CHECK (type IN ('earthquake','weather','nowcast')),
  magnitude DOUBLE PRECISION, data JSONB NOT NULL, geom GEOMETRY(Point, 4326), occurred_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bmkg_geom ON bmkg_events USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_bmkg_received ON bmkg_events (received_at DESC);

CREATE TABLE IF NOT EXISTS weather_forecasts (
  id BIGSERIAL PRIMARY KEY, adm4 TEXT NOT NULL, forecast_at TIMESTAMPTZ NOT NULL,
  temp DOUBLE PRECISION, humidity DOUBLE PRECISION, weather_desc TEXT, rain_mm DOUBLE PRECISION,
  geom GEOMETRY(Point, 4326), source TEXT DEFAULT 'bmkg', fetched_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (adm4, forecast_at)
);
CREATE INDEX IF NOT EXISTS idx_wf_geom ON weather_forecasts USING GIST (geom);

CREATE TABLE IF NOT EXISTS weather_warnings (
  id TEXT PRIMARY KEY, province TEXT, level TEXT, description TEXT, valid_until TIMESTAMPTZ,
  data JSONB, received_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS risk_scores (
  id BIGSERIAL PRIMARY KEY, kelurahan_code TEXT NOT NULL REFERENCES administrative_boundaries(adm4),
  score DOUBLE PRECISION NOT NULL, level TEXT NOT NULL, components JSONB NOT NULL, prediction TEXT,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_risk_kel_time ON risk_scores (kelurahan_code, computed_at DESC);

CREATE TABLE IF NOT EXISTS evacuation_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL, type TEXT DEFAULT 'posko', capacity INTEGER, geom GEOMETRY(Point, 4326) NOT NULL,
  kelurahan_code TEXT, active BOOLEAN DEFAULT true, created_by UUID, created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_evac_geom ON evacuation_points USING GIST (geom);

CREATE TABLE IF NOT EXISTS recovery_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kelurahan_code TEXT NOT NULL REFERENCES administrative_boundaries(adm4),
  status TEXT NOT NULL CHECK (status IN ('terdampak','tanggap_darurat','pemulihan','pulih')),
  notes TEXT, updated_by UUID, updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', payload JSONB, result JSONB,
  attempts INTEGER DEFAULT 0, created_at TIMESTAMPTZ DEFAULT now(), updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY, actor_id UUID, actor_role TEXT, action TEXT NOT NULL, target TEXT,
  details JSONB, created_at TIMESTAMPTZ DEFAULT now()
);
