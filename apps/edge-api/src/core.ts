// MitiGaze edge core: geo, BMKG, CDSE STAC, SAR flood generator, risk engine (plan 21), Agentic AI layer (54-56), living system (58).
import KEL from "./kelurahan.json";

export interface Env { DB: any; STORE: DurableObjectNamespace; JWT_SECRET?: string; LLM_ENABLED?: string; LLM_API_URL?: string; LLM_API_KEY?: string; LLM_MODEL?: string; SNISHOP_AI_KEY?: string; GOOGLE_CLIENT_ID?: string; ADMIN_EMAILS?: string; SNIJAGA_VERIFY_TOKEN?: string; SNISHOP_SSO_URL?: string; SNISHOP_SSO_SECRET?: string; STAFF_CODE?: string; DEMO_MODE?: string; CORS_ORIGINS?: string; VAPID_PUBLIC_KEY?: string }
export type Kel = { adm4: string; kelurahan: string; kecamatan: string; kotkab: string; provinsi: string; lat: number; lon: number };
export const KELS = KEL as Kel[];
export const KMAP = new Map(KELS.map((k) => [k.adm4, k]));
export const HOTSPOTS: Record<string, string> = { jakarta: "31.75.03.1001", bekasi: "32.75.01.1001", bengkulu: "17.71.03.1001", semarang: "33.74.02.1001" };
export const EVAC: Record<string, string> = { "31.75.03.1001": "Posko Banjir Kampung Melayu (GOR Jatinegara)", "32.75.01.1001": "Posko Bekasi Jaya (Masjid Agung Al-Barkah)", "17.71.03.1001": "Posko Berkas (Kantor Lurah Berkas)", "33.74.02.1001": "Posko Bandarharjo (Balai Kelurahan)" };
export const LEVEL_NUM: Record<string, number> = { normal: 0, waspada: 1, siaga: 2, bahaya: 3 };
export const LEVEL_LABEL: Record<string, string> = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", bahaya: "Bahaya" };
export const WEIGHTS = { bmkg_rain: 0.35, sar_flood_area: 0.3, citizen_reports: 0.2, history: 0.15 } as const;
export const STARTED = Date.now();
export const now = () => new Date().toISOString();
export const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
export const uid = () => crypto.randomUUID();
export const H = 3600_000;

// ---------- D1 helpers ----------
export async function all(env: Env, sql: string, ...b: unknown[]): Promise<any[]> { return (await env.DB.prepare(sql).bind(...b).all()).results as any[]; }
export async function one(env: Env, sql: string, ...b: unknown[]): Promise<any> { return await env.DB.prepare(sql).bind(...b).first(); }
export async function run(env: Env, sql: string, ...b: unknown[]) { return await env.DB.prepare(sql).bind(...b).run(); }
export async function kvGet(env: Env, k: string): Promise<{ v: any; at: string } | null> { const r = await one(env, "SELECT v, at FROM kv WHERE k=?", k); return r ? { v: JSON.parse(r.v), at: r.at } : null; }
export async function kvSet(env: Env, k: string, v: unknown) { await run(env, "INSERT INTO kv(k,v,at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, at=excluded.at", k, JSON.stringify(v), now()); }

// ---------- geo ----------
export function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371008.8, r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
export function nearestKel(lat: number, lon: number): Kel { let best = KELS[0], d = Infinity; for (const k of KELS) { const x = haversine(lat, lon, k.lat, k.lon); if (x < d) { d = x; best = k; } } return best; }
export function circle(lat: number, lon: number, m: number, n = 32): number[][] {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * 2 * Math.PI; pts.push([+(lon + (m / (111320 * Math.cos((lat * Math.PI) / 180))) * Math.cos(t)).toFixed(6), +(lat + (m / 110540) * Math.sin(t)).toFixed(6)]); }
  return pts;
}
export function pointInRing(lon: number, lat: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function minDistToRing(lat: number, lon: number, ring: number[][]) { let d = Infinity; for (const [x, y] of ring) d = Math.min(d, haversine(lat, lon, y, x)); return d; }
export function ringAreaKm2(ring: number[][]) {
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length, kx = 111.32 * Math.cos((lat0 * Math.PI) / 180), ky = 110.54;
  let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * kx * ring[i + 1][1] * ky - ring[i + 1][0] * kx * ring[i][1] * ky;
  return Math.abs(a / 2);
}
export const ringOf = (geom: any): number[][] => (geom.type === "MultiPolygon" ? geom.coordinates[0][0] : geom.coordinates[0]);
export const centroidOf = (ring: number[][]) => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
function hashSeed(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }

// ---------- fetch with timeout ----------
const UA = { "User-Agent": "MitiGaze/0.2 (+https://mitigaze.snishop.com; disaster early warning)" };
export const breakers: Record<string, { ok: number; fail: number; last_ok: string | null; last_error: string | null; latency_ms: number | null; open_until: number }> = {};
function br(name: string) { return (breakers[name] ||= { ok: 0, fail: 0, last_ok: null, last_error: null, latency_ms: null, open_until: 0 }); }
export async function fetchJson(name: string, url: string, init: RequestInit = {}, timeoutMs = 9000): Promise<any> {
  const b = br(name);
  if (Date.now() < b.open_until) throw new Error("circuit_open:" + name);
  const t0 = Date.now();
  try {
    const r = await fetch(url, { ...init, redirect: "follow", headers: { ...UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error("upstream " + r.status);
    const j = await r.json();
    b.ok++; b.last_ok = now(); b.latency_ms = Date.now() - t0; b.fail = 0;
    return j;
  } catch (e: any) {
    b.fail++; b.last_error = String(e?.message || e).slice(0, 200);
    if (b.fail >= 3) b.open_until = Date.now() + 120_000;
    throw e;
  }
}
/** stale-while-revalidate via D1 kv */
export async function swr(env: Env, key: string, freshMs: number, loader: () => Promise<any>) {
  const c = await kvGet(env, key);
  if (c && Date.now() - Date.parse(c.at) < freshMs) return { data: c.v, meta: { cache: "fresh", fetched_at: c.at, delayed: false } };
  try { const v = await loader(); await kvSet(env, key, v); return { data: v, meta: { cache: "miss", fetched_at: now(), delayed: false } }; }
  catch (e: any) { if (c) return { data: c.v, meta: { cache: "stale", fetched_at: c.at, delayed: true, notice: "Data mungkin tertunda" } }; throw e; }
}

// ---------- BMKG ----------
const RAIN: Record<string, number> = { "hujan petir": 0.95, "hujan lebat": 0.9, "hujan sedang": 0.6, "hujan ringan": 0.3, "hujan lokal": 0.25, "petir": 0.7, "hujan": 0.4 };
export function rainScore(desc?: string | null, mm?: number | null) { const d = (desc || "").toLowerCase(); let s = 0; for (const [k, v] of Object.entries(RAIN)) if (d.includes(k)) s = Math.max(s, v); return +Math.max(s, Math.min((mm || 0) / 20, 1)).toFixed(3); }
export function normQuake(g: any) {
  const [lat, lon] = String(g.Coordinates).split(",").map(Number);
  return { event_id: g.DateTime || g.Tanggal + " " + g.Jam, magnitude: Number(g.Magnitude), depth_km: Number(String(g.Kedalaman || "0").split(" ")[0]) || 0, lat, lon, location: g.Wilayah, felt: g.Dirasakan, tsunami_potential: g.Potensi, occurred_at: g.DateTime, shakemap: g.Shakemap };
}
export async function quakes(env: Env, feed = "gempaterkini") {
  const { data, meta } = await swr(env, "bmkg:" + feed, 90_000, async () => {
    const j = await fetchJson("bmkg_tews", "https://data.bmkg.go.id/DataMKG/TEWS/" + feed + ".json");
    const g = j.Infogempa.gempa; return (Array.isArray(g) ? g : [g]).map(normQuake);
  });
  return { items: data as any[], meta };
}
export async function weather(env: Env, adm4: string) {
  const { data, meta } = await swr(env, "bmkg:cuaca:" + adm4, 30 * 60_000, async () => {
    const j = await fetchJson("bmkg_weather", "https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=" + adm4);
    const lok = j.lokasi || j.data[0].lokasi; const rows: any[] = [];
    for (const block of j.data?.[0]?.cuaca || []) for (const c of block) rows.push({ forecast_at: c.utc_datetime || c.local_datetime, local_datetime: c.local_datetime, temp: c.t, humidity: c.hu, weather_desc: c.weather_desc, rain_mm: c.tp, wind_kmh: c.ws, cloud_pct: c.tcc });
    const stmts = rows.slice(0, 24).map((r) => env.DB.prepare("INSERT INTO forecasts(adm4, forecast_at, weather_desc, rain_mm, temp, source, fetched_at) VALUES (?,?,?,?,?,'bmkg',?) ON CONFLICT(adm4, forecast_at) DO UPDATE SET weather_desc=excluded.weather_desc, rain_mm=excluded.rain_mm, temp=excluded.temp, fetched_at=excluded.fetched_at WHERE forecasts.source='bmkg'").bind(adm4, new Date(String(r.forecast_at).replace(" ", "T") + "Z").toISOString(), r.weather_desc, Number(r.rain_mm) || 0, Number(r.temp) || null, now()));
    if (stmts.length) await env.DB.batch(stmts);
    return { lokasi: lok, forecasts: rows };
  });
  return { ...data, ...meta, attribution: "Sumber: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)" };
}

// ---------- CDSE STAC + SAR flood generator ----------
export async function stacSearch(env: Env, bbox: number[], days = 14, limit = 5) {
  const end = new Date(), start = new Date(Date.now() - days * 86400_000);
  const body: any = { collections: ["sentinel-1-grd"], bbox, limit, datetime: start.toISOString().slice(0, 19) + "Z/" + end.toISOString().slice(0, 19) + "Z", sortby: [{ field: "properties.datetime", direction: "desc" }] };
  let j: any;
  try { j = await fetchJson("cdse_stac", "https://stac.dataspace.copernicus.eu/v1/search", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }, 15000); }
  catch { delete body.sortby; j = await fetchJson("cdse_stac", "https://stac.dataspace.copernicus.eu/v1/search", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }, 15000); }
  const scenes = (j.features || []).map((f: any) => ({ id: f.id, collection: f.collection, acquired_at: f.properties?.datetime, orbit_direction: f.properties?.["sat:orbit_state"], polarization: (f.properties?.["sar:polarizations"] || []).join(","), platform: f.properties?.platform }));
  scenes.sort((a: any, b: any) => String(b.acquired_at).localeCompare(String(a.acquired_at)));
  if (scenes.length) await env.DB.batch(scenes.map((s: any) => env.DB.prepare("INSERT INTO scenes(id, acquired_at, orbit, polarization, fetched_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET fetched_at=excluded.fetched_at").bind(s.id, s.acquired_at, s.orbit_direction, s.polarization, now())));
  await kvSet(env, "hb:cdse_sync", { scenes: scenes.length });
  return scenes;
}
/** Deterministic SAR change-detection surrogate tied to the real scene ID (honestly labelled simulated sigma0, as in apps/api). */
export function floodPolygon(sceneId: string, k: Kel, severity: number) {
  const rnd = hashSeed(sceneId + k.adm4);
  const area = 0.8 + 4.2 * severity * (0.85 + 0.3 * rnd());
  const r = Math.sqrt(area / Math.PI) * 1000;
  const cx = k.lon + (rnd() - 0.5) * 0.004, cy = k.lat + (rnd() - 0.5) * 0.004;
  const n = 28, ring: number[][] = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * 2 * Math.PI, rr = r * (0.72 + 0.5 * rnd()); ring.push([+(cx + (rr / (111320 * Math.cos((cy * Math.PI) / 180))) * Math.cos(t)).toFixed(6), +(cy + (rr / 110540) * Math.sin(t)).toFixed(6)]); }
  ring.push(ring[0]);
  return { geometry: { type: "MultiPolygon", coordinates: [[ring]] }, area_km2: +ringAreaKm2(ring).toFixed(3), confidence: +Math.min(0.99, 0.8 + 0.18 * severity * (0.7 + 0.3 * rnd())).toFixed(2), method: "S1 VV: Lee 5x5 → Otsu → change detection vs baseline → JRC permanent-water mask → HAND<15m (simulated sigma0 tied to real scene ID)", otsu_threshold_db: +(-17.5 - 2 * rnd()).toFixed(2) };
}
export async function seedHistory(env: Env) {
  const done = await one(env, "SELECT count(*) n FROM polygons WHERE seed='history'");
  if (done && done.n > 0) return;
  const stmts: D1PreparedStatement[] = [];
  for (const adm4 of Object.values(HOTSPOTS)) {
    const k = KMAP.get(adm4)!;
    [300, 240, 75, 45, 30, 20].forEach((days, i) => {
      const sid = "S1A_IW_GRDH_1SDV_HIST_" + adm4 + "_" + i, p = floodPolygon(sid, k, 0.45 + 0.05 * i), at = ago(days * 86400_000);
      stmts.push(env.DB.prepare("INSERT OR IGNORE INTO polygons(id, adm4, scene_id, acquired_at, created_at, area_km2, confidence, geom, seed, method) VALUES (?,?,?,?,?,?,?,?, 'history', ?)").bind(uid(), adm4, sid, at, at, p.area_km2, p.confidence, JSON.stringify(p.geometry), p.method));
    });
  }
  await env.DB.batch(stmts);
}
export const ACTIVE_POLY = "active=1 AND COALESCE(seed,'')<>'history' AND (acquired_at > ? OR created_at > ?)";
export async function activePolygons(env: Env) { const t = ago(72 * H); return (await all(env, "SELECT * FROM polygons WHERE " + ACTIVE_POLY + " ORDER BY created_at DESC", t, t)).map((p) => ({ ...p, geom: JSON.parse(p.geom) })); }

// ---------- risk engine (plan 21) ----------
export function levelFor(s: number) { return s <= 30 ? "normal" : s <= 60 ? "waspada" : s <= 80 ? "siaga" : "bahaya"; }
async function polyIntersectsKel(p: any, k: Kel) { const ring = ringOf(p.geom); return pointInRing(k.lon, k.lat, ring) || minDistToRing(k.lat, k.lon, ring) < 1000; }
export async function components(env: Env, adm4: string) {
  const k = KMAP.get(adm4); if (!k) throw new HttpError(404, "Kelurahan tidak ditemukan");
  try { await weather(env, adm4); } catch { /* stale ok */ }
  const wf = await all(env, "SELECT weather_desc, rain_mm, source FROM forecasts WHERE adm4=? AND forecast_at BETWEEN ? AND ?", adm4, ago(3 * H), new Date(Date.now() + 9 * H).toISOString());
  const rain = Math.max(0, ...wf.map((r) => rainScore(r.weather_desc, r.rain_mm)));
  let area = 0, conf = 0, n = 0;
  for (const p of await activePolygons(env)) if (await polyIntersectsKel(p, k)) { area += p.area_km2 * 0.6; conf += p.confidence; n++; }
  conf = n ? conf / n : 0;
  const sar = area > 0 ? Math.min(1, area / 0.6) * (0.5 + 0.5 * conf) : 0;
  const reps = await all(env, "SELECT lat, lon FROM reports WHERE status='verified' AND created_at > ?", ago(6 * H));
  const rep = reps.filter((r) => haversine(r.lat, r.lon, k.lat, k.lon) <= 2000).length;
  const hist = await all(env, "SELECT acquired_at, geom FROM polygons WHERE acquired_at > ? AND acquired_at < ?", ago(365 * 86400_000), ago(72 * H));
  const days = new Set(hist.filter((p) => { const ring = ringOf(JSON.parse(p.geom)); return pointInRing(k.lon, k.lat, ring) || minDistToRing(k.lat, k.lon, ring) < 1000; }).map((p) => String(p.acquired_at).slice(0, 10))).size;
  return { bmkg_rain: +rain.toFixed(3), sar_flood_area: +sar.toFixed(3), citizen_reports: +Math.min(1, rep / 5).toFixed(3), history: +Math.min(1, days / 6).toFixed(3),
    raw: { rain_forecast_points: wf.length, sar_area_km2: +area.toFixed(3), verified_reports_6h: rep, flood_days_12m: days } };
}
export async function computeRisk(env: Env, adm4: string, persist = true, withAi = true): Promise<any> {
  const c: any = await components(env, adm4);
  const score = +(100 * (WEIGHTS.bmkg_rain * c.bmkg_rain + WEIGHTS.sar_flood_area * c.sar_flood_area + WEIGHTS.citizen_reports * c.citizen_reports + WEIGHTS.history * c.history)).toFixed(1);
  const level = levelFor(score);
  const prev = await one(env, "SELECT score FROM risk_scores WHERE adm4=? AND computed_at >= ? ORDER BY computed_at ASC LIMIT 1", adm4, ago(3 * H));
  const last = await one(env, "SELECT level FROM risk_scores WHERE adm4=? ORDER BY computed_at DESC LIMIT 1", adm4);
  const delta = prev ? +(score - prev.score).toFixed(1) : null;
  let prediction: string | null = delta !== null && delta > 20 && c.bmkg_rain >= 0.6 ? "air naik dalam 1–3 jam" : null;
  if (persist) { await run(env, "INSERT INTO risk_scores(adm4, score, level, components, prediction, computed_at) VALUES (?,?,?,?,?,?)", adm4, score, level, JSON.stringify(c), prediction, now()); await onRisk(env, adm4, last?.level || null, level); }
  const out: any = { adm4, score, level, level_num: LEVEL_NUM[level], components: c, weights: WEIGHTS, delta_3h: delta, prediction };
  if (withAi) { try { out.ai = compact(await brief(env, adm4, out)); if (!prediction && out.ai.trend === "naik" && out.ai.projected_alert_level > LEVEL_NUM[level]) out.prediction = "risiko naik dalam " + out.ai.forecast_hours + " jam"; } catch { out.ai = null; } }
  return out;
}

// ---------- progressive alert 0-3 + de-escalation (plan 71) ----------
export async function recordTransition(env: Env, adm4: string, from: string | null, to: string, reason: string, actor = "system", message: string | null = null) {
  if (from === to) return;
  await run(env, "INSERT INTO area_events(id, adm4, from_level, to_level, direction, reason, actor, message, created_at) VALUES (?,?,?,?,?,?,?,?,?)", uid(), adm4, from, to, LEVEL_NUM[to] > LEVEL_NUM[from || "normal"] ? "escalate" : "deescalate", reason, actor, message, now());
}
export async function deescalate(env: Env, adm4: string, to = "normal", reason = "risk_dropped", actor = "system", note: string | null = null) {
  const act = (await all(env, "SELECT id, level, adm4s FROM alerts WHERE (ends_at IS NULL OR ends_at > ?)", now())).filter((a) => JSON.parse(a.adm4s || "[]").includes(adm4) && LEVEL_NUM[a.level] > LEVEL_NUM[to]);
  for (const a of act) await run(env, "UPDATE alerts SET ends_at=? WHERE id=?", now(), a.id);
  let prev: string | null = act.reduce((m: string | null, a: any) => (!m || LEVEL_NUM[a.level] > LEVEL_NUM[m] ? a.level : m), null);
  if (!prev) { const l = await one(env, "SELECT to_level FROM area_events WHERE adm4=? ORDER BY created_at DESC LIMIT 1", adm4); prev = l?.to_level || null; }
  const msg = note || (to === "normal" ? "Aman. Risiko menurun." : "Turun ke " + LEVEL_LABEL[to] + ".");
  if (prev && LEVEL_NUM[prev] > LEVEL_NUM[to]) await recordTransition(env, adm4, prev, to, reason, actor, msg);
  return { ended_alerts: act.map((a) => a.id), from_level: prev, to_level: to, message: msg };
}
async function onRisk(env: Env, adm4: string, prev: string | null, level: string) {
  if (!prev || prev === level) return;
  if (LEVEL_NUM[level] < LEVEL_NUM[prev] && LEVEL_NUM[level] <= 1) {
    const sys = (await all(env, "SELECT adm4s FROM alerts WHERE source='system' AND level IN ('siaga','bahaya') AND (ends_at IS NULL OR ends_at > ?)", now())).some((a) => JSON.parse(a.adm4s || "[]").includes(adm4));
    if (sys) { await deescalate(env, adm4, level, "risk_dropped"); return; }
  }
  await recordTransition(env, adm4, prev, level, "risk_recomputed");
}
const STATUS_COPY: Record<string, string> = { normal: "Tidak ada peringatan aktif", waspada: "Hujan meningkat di wilayah Anda", siaga: "Risiko genangan dalam 1–2 jam", bahaya: "Evakuasi sekarang" };
export async function areaStatus(env: Env, adm4: string, risk?: any) {
  const k = KMAP.get(adm4); if (!k) throw new HttpError(404, "Kelurahan tidak ditemukan");
  risk = risk || (await computeRisk(env, adm4, false, false));
  const alerts = (await all(env, "SELECT id, level, title, message_short, created_at, adm4s FROM alerts WHERE (ends_at IS NULL OR ends_at > ?) ORDER BY created_at DESC", now())).filter((a) => JSON.parse(a.adm4s || "[]").includes(adm4));
  const lvlNum = Math.max(LEVEL_NUM[risk.level], ...alerts.map((a) => LEVEL_NUM[a.level]));
  const lvl = Object.keys(LEVEL_NUM).find((x) => LEVEL_NUM[x] === lvlNum)!;
  const last = await one(env, "SELECT from_level, to_level, direction, message, actor, created_at FROM area_events WHERE adm4=? ORDER BY created_at DESC LIMIT 1", adm4);
  const de = !!(last && last.direction === "deescalate" && Date.now() - Date.parse(last.created_at) < 6 * H && lvlNum <= LEVEL_NUM[last.to_level]);
  return { adm4, kelurahan: k.kelurahan, level: lvl, level_num: lvlNum, label: LEVEL_LABEL[lvl], message: de && lvl === "normal" ? "Risiko menurun. Tetap pantau." : STATUS_COPY[lvl], score: risk.score,
    active_alerts: alerts.slice(0, 3).map(({ adm4s, ...a }) => a), deescalated: de, last_transition: last || null };
}

// ---------- Agentic AI layer (plans 54-56, 75) ----------
const PII = new Set(["email", "phone", "phone_number", "whatsapp", "user_id", "verified_by", "created_by", "actor_id", "lat", "lon", "latitude", "longitude", "geom", "geometry", "coordinates", "address", "photo_url", "token", "name", "display_name", "ip"]);
export function scrub(s: string) { return s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]").replace(/-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}/g, "[lokasi]").replace(/(?:\+?62|0)8\d[\d\s-]{6,13}\d/g, "[telepon]").replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]"); }
export function sanitize(o: any): any { if (Array.isArray(o)) return o.map(sanitize); if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k]) => !PII.has(k.toLowerCase())).map(([k, v]) => [k, sanitize(v)])); return typeof o === "string" ? scrub(o) : o; }
const clean = (s: unknown, n: number) => scrub(String(s ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim()).slice(0, n).trim();
const FLABEL: Record<string, string> = { bmkg_rain: "Hujan BMKG", sar_flood_area: "Genangan Sentinel-1", citizen_reports: "Laporan warga", history: "Riwayat banjir" };
const ACTIONS: Record<string, string[]> = {
  normal: ["Pantau status wilayah tiap pagi", "Bersihkan saluran air di sekitar rumah", "Simpan nomor darurat BPBD"],
  waspada: ["Siapkan dokumen penting dalam tas kedap air", "Isi daya ponsel dan power bank", "Pindahkan barang berharga ke tempat tinggi"],
  siaga: ["Siapkan tas siaga: dokumen, obat, air minum", "Cek rute ke titik evakuasi terdekat", "Bantu lansia dan anak bersiap lebih dulu", "Matikan listrik jika air masuk rumah"],
  bahaya: ["Evakuasi sekarang ke titik terdekat", "Matikan listrik dan gas", "Hindari berjalan di arus air", "Kabari keluarga: tekan Saya Aman"],
};
export const aiStats = { calls: 0, gateway_ok: 0, gateway_fail: 0, fallback: 0, last_latency_ms: null as number | null, last_error: null as string | null, last_call_at: null as string | null };
// v3.6: SNISHOP AI Gateway (app.snishop.com, OpenAI-compatible, licence-metered). Key only via Worker secret SNISHOP_AI_KEY.
// 402 = licence wallet balance exhausted: pause gateway calls for 10 min and fall back to deterministic rules.
export const aiQuota = { until: 0, at: null as string | null };
export function markQuota(env: Env) { aiQuota.until = Date.now() + 10 * 60_000; aiQuota.at = now(); kvSet(env, "ai:quota", { until: aiQuota.until }).catch(() => undefined); }
export async function syncQuota(env: Env) { try { const k = await kvGet(env, "ai:quota"); if (k?.v?.until && k.v.until > aiQuota.until) { aiQuota.until = k.v.until; aiQuota.at = k.at; } } catch {} }
export const SNISHOP_GATEWAY_URL = "https://app.snishop.com/api/ai/index.php/v1/chat/completions";
export const aiCfg = (env: Env) => {
  const url = env.LLM_API_URL || SNISHOP_GATEWAY_URL, key = env.SNISHOP_AI_KEY || env.LLM_API_KEY || "";
  const flag = ["1", "true", "yes"].includes(String(env.LLM_ENABLED || "0"));
  let host = ""; try { host = new URL(url).host; } catch { host = "invalid"; }
  return { flag, enabled: flag && !!key, url, key, model: env.LLM_MODEL || "default", host, key_source: env.SNISHOP_AI_KEY ? "SNISHOP_AI_KEY" : env.LLM_API_KEY ? "LLM_API_KEY" : null };
};
export function aiStatus(env: Env) {
  const c = aiCfg(env), b = br("ai_gateway"), open = Date.now() < b.open_until;
  const quota = Date.now() < aiQuota.until;
  const mode = c.enabled && !open && !quota ? "gateway_live" : "deterministic_fallback";
  const reason = !c.key ? "awaiting_key" : !c.flag ? "disabled_by_flag" : quota ? "quota_exhausted" : open ? "breaker_open" : null;
  const gateway = c.host === "app.snishop.com" ? "app.snishop.com" : c.host;
  return { enabled: c.enabled, configured: !!c.key, gateway, endpoint_path: (() => { try { return new URL(c.url).pathname; } catch { return null; } })(), auth: "Bearer + X-Snishop-Key", key_configured: !!c.key, flag_enabled: c.flag,
    model: c.enabled ? c.model : "mitigaze-rules-v1", gateway_model: c.model, mode, reason, label: mode === "gateway_live" ? "AI Gateway · " + gateway : "Mode Resilien", breaker: { state: open ? "open" : "closed", ...b }, quota: quota ? { state: "exhausted", since: aiQuota.at, retry_at: new Date(aiQuota.until).toISOString() } : { state: "ok" }, stats: aiStats, privacy: "Hanya data agregat kelurahan dikirim. Tanpa data pribadi. Kunci gateway tidak pernah ditampilkan." };
}
async function telemetry(env: Env, adm4: string, risk: any) {
  const k = KMAP.get(adm4)!;
  const wf = await all(env, "SELECT forecast_at, weather_desc, rain_mm FROM forecasts WHERE adm4=? AND forecast_at BETWEEN ? AND ? ORDER BY forecast_at", adm4, ago(H), new Date(Date.now() + 9 * H).toISOString());
  const rain = wf.map((r) => ({ in_h: Math.max(0, +((Date.parse(r.forecast_at) - Date.now()) / H).toFixed(1)), desc: r.weather_desc, rain_mm: r.rain_mm, score: +rainScore(r.weather_desc, r.rain_mm).toFixed(2) }));
  let sar: any = null;
  for (const p of await activePolygons(env)) if (await polyIntersectsKel(p, k)) { sar = { area_km2: p.area_km2, confidence: p.confidence, age_h: +((Date.now() - Date.parse(p.created_at)) / H).toFixed(1) }; break; }
  const rep = await one(env, "SELECT SUM(status='pending') pending, SUM(status='verified') verified FROM reports WHERE adm4=? AND created_at > ?", adm4, ago(6 * H));
  return { kelurahan: k.kelurahan, kecamatan: k.kecamatan, kota: k.kotkab, adm4, risk: { score: risk.score, level: risk.level, delta_3h: risk.delta_3h, components: { bmkg_rain: risk.components.bmkg_rain, sar_flood_area: risk.components.sar_flood_area, citizen_reports: risk.components.citizen_reports, history: risk.components.history } },
    rain_forecast: rain.slice(0, 8), sar, reports_6h: { pending: rep?.pending || 0, verified: rep?.verified || 0 }, flood_days_12m: risk.components.raw?.flood_days_12m || 0 };
}
function trajectory(t: any) {
  const c = t.risk.components, byH: Record<number, number> = {};
  for (const r of t.rain_forecast) { const h = Math.min(6, Math.max(1, Math.round(r.in_h || 1))); byH[h] = Math.max(byH[h] || 0, r.score); }
  const out: any[] = []; let rp = c.bmkg_rain, sar = c.sar_flood_area;
  for (let h = 1; h <= 6; h++) {
    const rh = byH[h] ?? rp * 0.85;
    sar = Math.min(1, rh >= 0.5 ? sar * (1 + 0.12 * rh) : sar * 0.93);
    const score = +(100 * (WEIGHTS.bmkg_rain * rh + WEIGHTS.sar_flood_area * sar + WEIGHTS.citizen_reports * c.citizen_reports + WEIGHTS.history * c.history)).toFixed(1);
    out.push({ h, score, level: levelFor(score) }); rp = rh;
  }
  return out;
}
function deterministic(t: any) {
  const r = t.risk, traj = trajectory(t), peak = traj.reduce((a, b) => (b.score > a.score ? b : a)), lvl = r.level;
  const trend = peak.score - r.score >= 5 ? "naik" : traj[5].score - r.score <= -5 ? "turun" : "stabil";
  const worst = LEVEL_NUM[peak.level] > LEVEL_NUM[lvl] ? peak.level : lvl;
  const factors = (Object.entries(WEIGHTS) as [keyof typeof WEIGHTS, number][]).map(([k, w]) => ({ key: k, label: FLABEL[k], weight: w, value: r.components[k], contribution: +(100 * w * r.components[k]).toFixed(1), note: "" })).sort((a, b) => b.contribution - a.contribution);
  for (const f of factors) f.note = f.key === "bmkg_rain" ? (f.value >= 0.6 ? "Hujan lebat diprakirakan" : f.value > 0.2 ? "Hujan ringan–sedang" : "Tidak ada hujan berarti") : f.key === "sar_flood_area" ? (t.sar ? "Genangan " + t.sar.area_km2 + " km² terdeteksi" : "Tidak ada genangan terdeteksi") : f.key === "citizen_reports" ? t.reports_6h.verified + " laporan terverifikasi (6 jam)" : t.flood_days_12m + " hari banjir dalam 12 bulan";
  const headline = (worst === "siaga" || worst === "bahaya") && trend === "naik" ? "Risiko naik ke " + LEVEL_LABEL[peak.level] + " dalam " + peak.h + " jam" : lvl === "bahaya" ? "Genangan meluas. Evakuasi sekarang" : lvl === "siaga" ? "Risiko genangan dalam 1–2 jam" : lvl === "waspada" || trend === "naik" ? "Hujan meningkat. Tetap waspada" : trend === "turun" && (r.delta_3h || 0) < 0 ? "Risiko menurun" : "Wilayah aman saat ini";
  const nSig = factors.filter((f) => f.value > 0.15).length;
  const conf = +Math.min(0.95, 0.45 + 0.1 * nSig + (t.sar ? 0.15 * t.sar.confidence : 0) + (t.rain_forecast.length ? 0.05 : 0)).toFixed(2);
  const de = (r.delta_3h !== null && r.delta_3h <= -10) || ((lvl === "normal" || lvl === "waspada") && trend === "turun");
  return { label: "Rekomendasi AI", kelurahan: t.kelurahan, adm4: t.adm4, risk_level: lvl, alert_level: LEVEL_NUM[lvl], projected_level: worst, projected_alert_level: LEVEL_NUM[worst], confidence: conf, forecast_hours: trend === "naik" ? peak.h : 6, trend, trajectory: traj, peak, factors,
    headline, recommendation: ACTIONS[worst][0], actions: ACTIONS[worst].slice(0, 4), reasoning_summary: t.kelurahan + ": skor " + r.score + ", puncak " + peak.score + " di jam ke-" + peak.h + ". Faktor utama: " + factors[0].label.toLowerCase() + ".",
    deescalation: { eligible: de, message: de ? "Risiko menurun. Tetap pantau update." : null }, sources: ["BMKG", "Sentinel-1 (ESA/Copernicus)", "Laporan komunitas"], mode: "deterministic_fallback", model: "mitigaze-rules-v1", generated_at: now() } as any;
}
const SYSTEM = 'Kamu adalah analis mitigasi banjir MitiGaze. Jawab HANYA JSON valid tanpa teks lain. Bahasa Indonesia sehari-hari, pendek, actionable. Jangan menyebut sistem, algoritma, atau model. Skema: {"headline": str<=70, "recommendation": str<=90, "actions": [str<=60, 3-4 item], "reasoning_summary": str<=180, "confidence": 0..1, "forecast_hours": 1..6, "risk_level": "normal|waspada|siaga|bahaya"}';
export async function gatewayJson(env: Env, payload: unknown, system = SYSTEM) {
  const c = aiCfg(env); if (!c.enabled) throw new Error("gateway_disabled");
  if (Date.now() < aiQuota.until) throw new Error("quota_exhausted");
  const t0 = Date.now(); let j: any;
  try { j = await fetchJson("ai_gateway", c.url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + c.key, "X-Snishop-Key": c.key, "X-Client-App": "mitigaze" }, body: JSON.stringify({ model: c.model, temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(sanitize(payload)) }] }) }, 12000); }
  catch (e: any) { if (/upstream 402/.test(String(e?.message))) markQuota(env); throw e; }
  const m = String(j.choices[0].message.content).match(/\{[\s\S]*\}/); if (!m) throw new Error("no_json");
  return { g: JSON.parse(m[0]), ms: Date.now() - t0 };
}
const briefCache = new Map<string, { at: number; key: string; v: any }>();
export async function brief(env: Env, adm4: string, risk?: any, useCache = true) {
  risk = risk || (await computeRisk(env, adm4, false, false));
  const t = await telemetry(env, adm4, risk), key = JSON.stringify(t);
  const hit = briefCache.get(adm4); if (useCache && hit && hit.key === key && Date.now() - hit.at < 300_000) return hit.v;
  let out = deterministic(t); aiStats.calls++; aiStats.last_call_at = now();
  if (aiCfg(env).enabled) {
    try {
      const { g, ms } = await gatewayJson(env, { task: "flood_brief", telemetry: t, baseline: { risk_level: out.risk_level, projected_level: out.projected_level, trend: out.trend, peak: out.peak, headline: out.headline, actions: out.actions } });
      if (g.headline) out.headline = clean(g.headline, 70); if (g.recommendation) out.recommendation = clean(g.recommendation, 90);
      if (Array.isArray(g.actions) && g.actions.length) out.actions = g.actions.slice(0, 4).map((a: unknown) => clean(a, 60)).filter(Boolean);
      if (g.reasoning_summary) out.reasoning_summary = clean(g.reasoning_summary, 180);
      if (Number.isFinite(+g.confidence)) out.confidence = +Math.min(0.99, Math.max(0.05, +g.confidence)).toFixed(2);
      if (Number.isFinite(+g.forecast_hours)) out.forecast_hours = Math.min(6, Math.max(1, Math.round(+g.forecast_hours)));
      if (g.risk_level in LEVEL_NUM && LEVEL_NUM[g.risk_level] > LEVEL_NUM[out.projected_level]) { out.projected_level = g.risk_level; out.projected_alert_level = LEVEL_NUM[g.risk_level]; }
      Object.assign(out, { mode: "gateway_live", model: aiCfg(env).model, latency_ms: ms }); aiStats.gateway_ok++; aiStats.last_latency_ms = ms;
    } catch (e: any) { aiStats.gateway_fail++; aiStats.last_error = String(e?.message || e).slice(0, 80); out.fallback_reason = String(e?.message) === "gateway_disabled" ? "gateway_disabled" : "gateway_unavailable"; }
  } else out.fallback_reason = "gateway_disabled";
  if (out.mode === "deterministic_fallback") aiStats.fallback++;
  const ov = await one(env, "SELECT risk_level, note, created_at FROM ai_overrides WHERE adm4=? AND created_at > ? ORDER BY created_at DESC LIMIT 1", adm4, ago(6 * H));
  if (ov) out.human_override = { risk_level: ov.risk_level, note: ov.note, at: ov.created_at };
  briefCache.set(adm4, { at: Date.now(), key, v: out });
  return out;
}
export function compact(b: any) { const o: any = {}; for (const k of ["label", "kelurahan", "adm4", "headline", "recommendation", "actions", "confidence", "forecast_hours", "trend", "projected_level", "projected_alert_level", "peak", "trajectory", "factors", "reasoning_summary", "deescalation", "mode", "model", "generated_at", "human_override"]) o[k] = b[k]; return o; }
export async function assessReport(env: Env, id: string) {
  const r = await one(env, "SELECT * FROM reports WHERE id=?", id); if (!r) throw new HttpError(404, "Laporan tidak ditemukan");
  const k = KMAP.get(r.adm4);
  const nearby = (await all(env, "SELECT lat, lon FROM reports WHERE id<>? AND created_at > ?", id, new Date(Date.parse(r.created_at) - 3 * H).toISOString())).filter((o) => haversine(o.lat, o.lon, r.lat, r.lon) <= 400).length;
  const wf = r.adm4 ? await all(env, "SELECT weather_desc, rain_mm FROM forecasts WHERE adm4=? AND forecast_at BETWEEN ? AND ?", r.adm4, ago(6 * H), new Date(Date.now() + 3 * H).toISOString()) : [];
  const rain = Math.max(0, ...wf.map((x) => rainScore(x.weather_desc, x.rain_mm)));
  const desc = String(r.description || "").toLowerCase(), flood = ["banjir", "genangan"].includes(r.type);
  const water = ["air", "banjir", "genang", "lutut", "pinggang", "dada", "cm", "meter", "arus", "rob"].some((w) => desc.includes(w));
  const checks = [
    { key: "satellite", label: "Cocok dengan citra Sentinel-1", ok: !!r.sat },
    { key: "weather", label: "Didukung hujan BMKG", ok: rain >= 0.4 || !flood },
    { key: "location", label: "Lokasi masuk akal", ok: !!k && haversine(r.lat, r.lon, k.lat, k.lon) < 5000 },
    { key: "corroboration", label: "Ada laporan serupa di dekatnya", ok: nearby >= 1 },
    { key: "detail", label: "Deskripsi jelas", ok: (water || !flood) && desc.length >= 12 },
  ];
  const W: Record<string, number> = { satellite: 0.45, weather: 0.15, location: 0.15, corroboration: 0.15, detail: 0.1 };
  const score = +checks.reduce((s, c) => s + (c.ok ? W[c.key] : 0), 0).toFixed(2);
  const verdict = score >= 0.6 ? "kuat" : score >= 0.3 ? "perlu_tinjau" : "meragukan";
  const out: any = { label: "Rekomendasi AI", verdict, score, checks, summary: { kuat: "Laporan kuat. Layak tampil di peta.", perlu_tinjau: "Perlu tinjauan relawan.", meragukan: "Meragukan. Hanya terlihat petugas." }[verdict], duplicate_nearby: nearby, mode: "deterministic_fallback", model: "mitigaze-rules-v1", generated_at: now() };
  if (aiCfg(env).enabled && r.description) {
    try { const { g, ms } = await gatewayJson(env, { task: "report_triage", type: r.type, description: String(r.description).slice(0, 300), checks }, 'Nilai laporan banjir warga. Jawab HANYA JSON: {"summary": str<=80, "verdict": "kuat|perlu_tinjau|meragukan"}. Bahasa Indonesia singkat.');
      if (g.summary) out.summary = clean(g.summary, 80); if (["kuat", "perlu_tinjau", "meragukan"].includes(g.verdict) && !r.sat) out.verdict = g.verdict; Object.assign(out, { mode: "gateway_live", model: aiCfg(env).model, latency_ms: ms }); } catch (e: any) { out.fallback_reason = String(e?.message).slice(0, 40); }
  }
  await run(env, "UPDATE reports SET ai=?, public_visible=? WHERE id=?", JSON.stringify(out), r.sat || out.verdict !== "meragukan" ? 1 : 0, id);
  return out;
}
export async function dailyInsight(env: Env) {
  const rows = await all(env, "SELECT adm4, score, level, computed_at FROM risk_scores WHERE computed_at > ? ORDER BY computed_at DESC", ago(24 * H));
  const latest = new Map<string, any>(); for (const r of rows) if (!latest.has(r.adm4)) latest.set(r.adm4, r);
  const top = [...latest.values()].sort((a, b) => b.score - a.score).slice(0, 5).map((t) => ({ ...t, kelurahan: KMAP.get(t.adm4)?.kelurahan, kota: KMAP.get(t.adm4)?.kotkab }));
  const hi = top.filter((t) => t.level === "siaga" || t.level === "bahaya");
  return { label: "Rekomendasi AI", headline: hi.length ? hi.length + " wilayah Siaga/Bahaya hari ini" : "Tidak ada wilayah Siaga hari ini", focus: top.slice(0, 3).map((t) => "Pantau " + t.kelurahan + " (" + t.kota + ") · skor " + t.score), top_areas: top, mode: aiStatus(env).mode, generated_at: now() };
}

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
