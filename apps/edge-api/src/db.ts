// D1-compatible shim over a SQLite-backed Durable Object (free Workers plan). The account's free D1 quota is fully used by other
// projects, so MitiGaze keeps its data in one Durable Object ("MitiStore") with the exact same SQL schema (schema.sql).
import { DurableObject } from "cloudflare:workers";
import { proactiveRun, PERIOD_MS } from "./proactive";

const SCHEMA: string[] = [
 "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, role TEXT NOT NULL, display_name TEXT, email_hash TEXT, created_at TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS magic_links (token TEXT PRIMARY KEY, email_hash TEXT NOT NULL, expires_at TEXT NOT NULL, used INTEGER DEFAULT 0)",
 "CREATE TABLE IF NOT EXISTS polygons (id TEXT PRIMARY KEY, adm4 TEXT, scene_id TEXT, acquired_at TEXT, created_at TEXT NOT NULL, area_km2 REAL, confidence REAL, geom TEXT NOT NULL, seed TEXT, active INTEGER DEFAULT 1, method TEXT)",
 "CREATE INDEX IF NOT EXISTS idx_poly_created ON polygons(created_at)",
 "CREATE TABLE IF NOT EXISTS scenes (id TEXT PRIMARY KEY, acquired_at TEXT, orbit TEXT, polarization TEXT, fetched_at TEXT NOT NULL, source TEXT DEFAULT 'cdse-stac')",
 "CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, user_id TEXT, lat REAL, lon REAL, type TEXT, description TEXT, photo_url TEXT, status TEXT DEFAULT 'pending', sat INTEGER DEFAULT 0, polygon_id TEXT, confidence REAL DEFAULT 0.3, adm4 TEXT, created_at TEXT NOT NULL, verified_at TEXT, verified_by TEXT, ai TEXT, public_visible INTEGER DEFAULT 1)",
 "CREATE INDEX IF NOT EXISTS idx_rep_created ON reports(created_at)",
 "CREATE TABLE IF NOT EXISTS report_events (id TEXT PRIMARY KEY, report_id TEXT, from_status TEXT, to_status TEXT, actor TEXT, actor_id TEXT, note TEXT, created_at TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, level TEXT, hazard TEXT, title TEXT, message_short TEXT, message_long TEXT, adm4s TEXT, geom TEXT, starts_at TEXT, ends_at TEXT, source TEXT, sequence INTEGER DEFAULT 1, metadata TEXT, evac TEXT, created_at TEXT NOT NULL, recipients INTEGER DEFAULT 0)",
 "CREATE TABLE IF NOT EXISTS risk_scores (adm4 TEXT, score REAL, level TEXT, components TEXT, prediction TEXT, computed_at TEXT)",
 "CREATE INDEX IF NOT EXISTS idx_risk ON risk_scores(adm4, computed_at)",
 "CREATE TABLE IF NOT EXISTS forecasts (adm4 TEXT, forecast_at TEXT, weather_desc TEXT, rain_mm REAL, temp REAL, source TEXT, fetched_at TEXT, PRIMARY KEY (adm4, forecast_at))",
 "CREATE TABLE IF NOT EXISTS area_events (id TEXT PRIMARY KEY, adm4 TEXT, from_level TEXT, to_level TEXT, direction TEXT, reason TEXT, actor TEXT, message TEXT, created_at TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS prefs (user_id TEXT PRIMARY KEY, doc TEXT NOT NULL)",
 "CREATE TABLE IF NOT EXISTS locations (id TEXT PRIMARY KEY, user_id TEXT, adm4 TEXT, radius_m INTEGER, is_primary INTEGER, label TEXT, created_at TEXT)",
 "CREATE TABLE IF NOT EXISTS family (id TEXT PRIMARY KEY, user_id TEXT, name TEXT, phone_masked TEXT, opted_in INTEGER DEFAULT 0, token TEXT, created_at TEXT)",
 "CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT, created_at TEXT)",
 "CREATE TABLE IF NOT EXISTS recovery (adm4 TEXT, status TEXT, notes TEXT, updated_at TEXT)",
 "CREATE TABLE IF NOT EXISTS ai_overrides (adm4 TEXT, risk_level TEXT, note TEXT, created_at TEXT)",
 "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT, at TEXT)",
 "CREATE TABLE IF NOT EXISTS audit_log (id TEXT PRIMARY KEY, actor_id TEXT, role TEXT, action TEXT, target TEXT, details TEXT, created_at TEXT)",
 "CREATE TABLE IF NOT EXISTS proactive_runs (id TEXT PRIMARY KEY, started_at TEXT NOT NULL, finished_at TEXT, trigger_type TEXT, regions_scanned INTEGER, anomalies_detected INTEGER, validated_count INTEGER, notifications_emitted INTEGER, next_run_at TEXT, pipeline_trace_json TEXT, engine_mode TEXT, status TEXT)",
 "CREATE INDEX IF NOT EXISTS idx_prun ON proactive_runs(started_at)",
 "CREATE TABLE IF NOT EXISTS proactive_advisories (id TEXT PRIMARY KEY, run_id TEXT, region_name TEXT, province TEXT, lat REAL, lon REAL, severity TEXT, status TEXT, stage_summary_json TEXT, headline TEXT, preventive_action TEXT, evidence_sources_json TEXT, confidence_score INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, fingerprint TEXT, notified_at TEXT, corroboration TEXT)",
 "CREATE INDEX IF NOT EXISTS idx_padv ON proactive_advisories(fingerprint, updated_at)"
];
type Q = { sql: string; params: unknown[] };
const clean = (v: unknown) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);

export class MitiStore extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env as never);
    ctx.blockConcurrencyWhile(async () => { for (const s of SCHEMA) ctx.storage.sql.exec(s); });
  }
  q(sql: string, params: unknown[]) {
    const c = this.ctx.storage.sql.exec(sql, ...params.map(clean));
    const results = c.toArray();
    return { results, meta: { changes: c.rowsWritten } };
  }
  // ---- Proactive AI engine: autonomous every 15 min via storage alarm (no cron triggers) ----
  private running: Promise<any> | null = null;
  private localEnv() { const self = this; return { ...(this.env as any), DB: { prepare: (sql: string) => new LocalStmt(self, sql), batch: async (s: LocalStmt[]) => self.batch(s.map((x) => ({ sql: x.sql, params: x.params }))) } }; }
  async ensureAlarm() { const a = await this.ctx.storage.getAlarm(); if (a == null) { const at = Date.now() + 10_000; await this.ctx.storage.setAlarm(at); return at; } return a; }
  async alarmAt() { return await this.ctx.storage.getAlarm(); }
  async runProactive(trigger: string) {
    if (this.running) return { ok: true, joined: true, ...(await this.running) };
    const next = Date.now() + PERIOD_MS;
    this.running = (async () => { try { return await proactiveRun(this.localEnv(), { waitUntil: (p: Promise<unknown>) => this.ctx.waitUntil(p), passThroughOnException() {} }, trigger, next); } finally { this.running = null; } })();
    return await this.running;
  }
  async alarm() {
    const next = Date.now() + PERIOD_MS;
    try { await this.ctx.storage.setAlarm(next); } catch {}
    try { await this.runProactive("alarm"); } catch {}
    try { const a = await this.ctx.storage.getAlarm(); if (a == null || a < Date.now()) await this.ctx.storage.setAlarm(Date.now() + PERIOD_MS); } catch {}
  }
  batch(qs: Q[]) { return this.ctx.storage.transactionSync(() => qs.map((x) => this.q(x.sql, x.params))); }
}

class LocalStmt {
  constructor(private store: MitiStore, public sql: string, public params: unknown[] = []) {}
  bind(...p: unknown[]) { return new LocalStmt(this.store, this.sql, p); }
  async all() { return this.store.q(this.sql, this.params); }
  async first() { return this.store.q(this.sql, this.params).results[0] ?? null; }
  async run() { return { success: true, meta: this.store.q(this.sql, this.params).meta }; }
}
export function storeStub(ns: DurableObjectNamespace): any { return ns.get(ns.idFromName("mitigaze-main")); }
class Stmt {
  constructor(private stub: any, public sql: string, public params: unknown[] = []) {}
  bind(...p: unknown[]) { return new Stmt(this.stub, this.sql, p); }
  async all() { return await this.stub.q(this.sql, this.params); }
  async first() { const r = await this.stub.q(this.sql, this.params); return r.results[0] ?? null; }
  async run() { const r = await this.stub.q(this.sql, this.params); return { success: true, meta: r.meta }; }
}
export function shim(ns: DurableObjectNamespace): any {
  const stub: any = ns.get(ns.idFromName("mitigaze-main"));
  return { prepare: (sql: string) => new Stmt(stub, sql), batch: async (s: Stmt[]) => await stub.batch(s.map((x) => ({ sql: x.sql, params: x.params }))) };
}
