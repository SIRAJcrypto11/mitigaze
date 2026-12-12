-- Wave 2.5: Agentic AI layer (plans 54-56), report verification flow (72), progressive alert / de-escalation (71), living system (58, 73)
CREATE TABLE IF NOT EXISTS ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('brief','report','daily','override')),
  kelurahan_code TEXT, mode TEXT NOT NULL, model TEXT,
  output JSONB NOT NULL, input_digest TEXT, latency_ms DOUBLE PRECISION,
  created_by UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_insights_kel ON ai_insights (kelurahan_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_insights_kind ON ai_insights (kind, created_at DESC);

ALTER TABLE reports ADD COLUMN IF NOT EXISTS ai_assessment JSONB;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS public_visible BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS report_verification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  from_status TEXT, to_status TEXT NOT NULL, actor TEXT NOT NULL, actor_id UUID, note TEXT, details JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rve_report ON report_verification_events (report_id, created_at);

CREATE TABLE IF NOT EXISTS area_status_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kelurahan_code TEXT NOT NULL, from_level TEXT, to_level TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('escalate','deescalate','steady')),
  reason TEXT, actor TEXT NOT NULL DEFAULT 'system', actor_id UUID, message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ase_kel ON area_status_events (kelurahan_code, created_at DESC);

CREATE TABLE IF NOT EXISTS system_heartbeats (
  name TEXT PRIMARY KEY, last_run TIMESTAMPTZ NOT NULL DEFAULT now(), last_ok TIMESTAMPTZ, details JSONB DEFAULT '{}'
);
