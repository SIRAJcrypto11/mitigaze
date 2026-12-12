// MitiGaze edge API — Cloudflare Worker (free tier) implementing the apps/api /api/v1 contract on D1.
import {
  Env, KELS, KMAP, HOTSPOTS, EVAC, LEVEL_NUM, LEVEL_LABEL, STARTED, H, now, ago, uid, all, one, run, kvGet, kvSet, haversine, nearestKel, circle, pointInRing, minDistToRing, ringOf,
  quakes, weather, fetchJson, stacSearch, floodPolygon, seedHistory, activePolygons, computeRisk, areaStatus, deescalate, brief, compact, assessReport, dailyInsight, aiStatus, aiCfg, SNISHOP_GATEWAY_URL, syncQuota, breakers, HttpError, centroidOf,
} from "./core";
import { shim, storeStub } from "./db";
import { proactiveFeed, proactiveStatus } from "./proactive";
import { quakesV2, floodsV2, sentinelV2, searchV2, pointV2, listReportsV2, purgeSynthetic } from "./live";
import { RANK, ROLE_LABEL, hazards, briefing, crosscheck, repV3, triage, timeline, audit as audit3, auditList, migrate, migrate33, migrate34 } from "./ops";
import { riversV4, hydroFusion } from "./hydro";
import { verifyPhoto, decodeDataUrl, ORIGINAL_HEAD_MAX, PHOTO_MAX_DATAURL } from "./photo_verify";
export { MitiStore } from "./db";

const ATTR: Record<string, string> = { flood: "Citra banjir: Sentinel-1 (ESA/Copernicus)", bmkg: "Data cuaca & gempa: BMKG", osm: "Peta dasar: © OpenStreetMap contributors" };
const DISCLAIMER = "MitiGaze bukan pengganti peringatan resmi BMKG/BNPB/BPBD.";
const STATUS_LABEL: Record<string, string> = { menunggu: "Menunggu", terkonfirmasi_satelit: "Terkonfirmasi Satelit", terverifikasi_relawan: "Terverifikasi", ditolak: "Ditolak" };
const ERR: Record<number, string> = { 429: "Terlalu banyak percobaan. Tunggu sebentar.", 500: "Terjadi kesalahan. Coba lagi nanti." };
const TYPES = ["banjir", "genangan", "longsor", "gempa", "pohon_tumbang", "jalan_putus", "lainnya"];
const TYPE_ALIAS: Record<string, string> = { flood: "banjir", inundation: "genangan", road_blocked: "jalan_putus", jalan_terputus: "jalan_putus", other: "lainnya" };
const IMG = /^https:\/\/[^\s?#]+\.(jpe?g|png|webp)(\?[^\s#]*)?$/i;

// ---------- JWT (HS256, WebCrypto) ----------
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ub64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function key(env: Env) { return crypto.subtle.importKey("raw", new TextEncoder().encode(env.JWT_SECRET || "dev-only-change-me"), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
async function sign(env: Env, p: Record<string, unknown>) {
  const h = b64u(new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" }))), b = b64u(new TextEncoder().encode(JSON.stringify({ ...p, exp: Math.floor(Date.now() / 1000) + 7 * 86400 })));
  return h + "." + b + "." + b64u(await crypto.subtle.sign("HMAC", await key(env), new TextEncoder().encode(h + "." + b)));
}
async function principal(env: Env, req: Request): Promise<{ user_id: string | null; role: string }> {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!t) return { user_id: null, role: "public" };
  const [h, b, s] = t.split(".");
  try {
    if (!(await crypto.subtle.verify("HMAC", await key(env), ub64u(s), new TextEncoder().encode(h + "." + b)))) throw 0;
    const p = JSON.parse(new TextDecoder().decode(ub64u(b))); if (p.exp < Date.now() / 1000) throw 0;
    return { user_id: p.sub, role: p.role };
  } catch { throw new HttpError(401, "Sesi tidak valid. Silakan masuk lagi."); }
}
function need(p: { role: string }, role: string) { if (p.role === "public") throw new HttpError(401, "Silakan masuk dulu."); if (RANK[p.role] < RANK[role]) throw new HttpError(403, "Akses ditolak"); }
async function sha(s: string) { return b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))); }

// ---------- helpers ----------
const verStatus = (r: any) => (r.status === "rejected" ? "ditolak" : r.sat ? "terkonfirmasi_satelit" : r.status === "verified" ? "terverifikasi_relawan" : "menunggu");
function repOut(r: any) {
  const vs = verStatus(r);
  return { id: r.id, type: r.type, description: r.description, photo_url: r.photo_url, status: r.status, verified_by_satellite: !!r.sat, confidence: r.confidence, kelurahan_code: r.adm4, created_at: r.created_at, lat: r.lat, lon: r.lon,
    satellite_polygon_id: r.polygon_id, ai_assessment: r.ai ? JSON.parse(r.ai) : null, verification_status: vs, status_label: STATUS_LABEL[vs],
    verification_label: vs === "terkonfirmasi_satelit" ? "terkonfirmasi satelit" : vs === "terverifikasi_relawan" ? "terverifikasi" : vs === "ditolak" ? "ditolak" : "menunggu verifikasi" };
}
async function logEvent(env: Env, id: string, from: string | null, to: string, actor: string, actorId: string | null = null, note: string | null = null) { if (from !== to) await run(env, "INSERT INTO report_events(id, report_id, from_status, to_status, actor, actor_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)", uid(), id, from, to, actor, actorId, note, now()); }
async function matchPolygon(env: Env, lat: number, lon: number) {
  for (const p of (await activePolygons(env)).sort((a, b) => b.confidence - a.confidence)) { const ring = ringOf(p.geom); if (pointInRing(lon, lat, ring) || minDistToRing(lat, lon, ring) <= 150) return p; }
  return null;
}
async function markVerified(env: Env, r: any, p: any) {
  await logEvent(env, r.id, verStatus(r), "terkonfirmasi_satelit", "sentinel-1");
  const conf = Math.min(0.99, Math.max(r.confidence || 0.3, 0.5) + 0.4 * p.confidence);
  await run(env, "UPDATE reports SET sat=1, polygon_id=?, status='verified', confidence=?, verified_at=?, public_visible=1 WHERE id=?", p.id, conf, now(), r.id);
  return conf;
}
const feat = (id: string, geometry: any, properties: any) => ({ type: "Feature", id, geometry, properties: { id, ...properties } });
const fc = (features: any[], attr: string[]) => ({ type: "FeatureCollection", features, attribution: attr.map((a) => ATTR[a]).join(" · "), count: features.length });
async function audit(env: Env, p: any, action: string, target: string, details: unknown) { await run(env, "INSERT INTO audit_log(id, actor_id, role, action, target, details, created_at) VALUES (?,?,?,?,?,?,?)", uid(), p.user_id, p.role, action, target, JSON.stringify(details), now()); }

async function recipientsFor(env: Env, adm4s: string[], geom: any) {
  const locs = await all(env, "SELECT user_id, adm4, radius_m FROM locations");
  const ring = geom ? ringOf(geom) : null; const users = new Set<string>();
  for (const l of locs) { const k = KMAP.get(l.adm4); if (!k) continue; if (adm4s.includes(l.adm4) || (ring && (pointInRing(k.lon, k.lat, ring) || minDistToRing(k.lat, k.lon, ring) <= (l.radius_m || 2000)))) users.add(l.user_id); }
  return users.size;
}
async function createAlert(env: Env, a: { level: string; hazard: string; title: string; message_short: string; message_long: string; adm4s: string[]; geom: any; source: string; metadata: any; hours?: number }) {
  const id = uid(), evacAdm = a.adm4s.find((x) => EVAC[x]);
  const evac = evacAdm ? { name: EVAC[evacAdm], lat: KMAP.get(evacAdm)!.lat + 0.003, lon: KMAP.get(evacAdm)!.lon + 0.004 } : null;
  const recipients = await recipientsFor(env, a.adm4s, a.geom);
  await run(env, "INSERT INTO alerts(id, level, hazard, title, message_short, message_long, adm4s, geom, starts_at, ends_at, source, metadata, evac, created_at, recipients) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id, a.level, a.hazard, a.title, a.message_short, a.message_long, JSON.stringify(a.adm4s), JSON.stringify(a.geom), now(), new Date(Date.now() + (a.hours || 6) * H).toISOString(), a.source, JSON.stringify(a.metadata), evac ? JSON.stringify(evac) : null, now(), recipients);
  return { alert_id: id, level: a.level, delivery: { recipients, channels: { push: { status: "queued", note: "Web Push dikirim oleh worker VAPID di apps/api" }, whatsapp: { status: "provider_not_configured" }, email: { status: "provider_not_configured" } } } };
}
async function autoAlertFromRisk(env: Env, adm4: string, risk: any, poly: any) {
  const k = KMAP.get(adm4)!, level = risk.level, ai = risk.ai || {};
  const [short, title] = level === "waspada" ? [k.kelurahan ? "Waspada · " + k.kelurahan + ": hujan meningkat." : "", "Waspada — " + k.kelurahan] : level === "siaga" ? ["Siaga · " + k.kelurahan + ": genangan terdeteksi satelit.", "Genangan terdeteksi — " + k.kelurahan] : ["Bahaya · " + k.kelurahan + ": evakuasi sekarang.", "Bahaya — " + k.kelurahan];
  const parts = [poly ? (Math.round(poly.area_km2 * 10) / 10) + " km² · Confidence " + Math.round(poly.confidence * 100) + "% · Sentinel-1." : "", ai.headline ? ai.headline + "." : "", (ai.recommendation || (level === "bahaya" ? "Evakuasi ke titik terdekat" : "Siapkan dokumen penting")) + "."].filter(Boolean);
  return createAlert(env, { level, hazard: "flood", title, message_short: short, message_long: parts.join(" "), adm4s: [adm4], geom: poly ? poly.geometry || poly.geom : { type: "Polygon", coordinates: [circle(k.lat, k.lon, 1000)] }, source: "system",
    metadata: { risk_score: risk.score, polygon_id: poly?.id, trigger: "flood.polygon.created", kelurahan: k.kelurahan, area_km2: poly?.area_km2, confidence: poly?.confidence, level_num: LEVEL_NUM[level], ai: ai.headline ? { headline: ai.headline, recommendation: ai.recommendation, actions: ai.actions, forecast_hours: ai.forecast_hours, trend: ai.trend, mode: ai.mode, generated_at: ai.generated_at } : null } });
}

async function livingSnapshot(env: Env) {
  const bm = await one(env, "SELECT max(fetched_at) t FROM forecasts WHERE source='bmkg'"), q = await kvGet(env, "v2:quakes");
  const bmkgLast = [bm?.t, q?.at].filter(Boolean).sort().pop() || null;
  const sc = await one(env, "SELECT max(at) t FROM kv WHERE k LIKE 'v2:stac%'"); let latest: any = null;
  try { for (const r of await all(env, "SELECT v FROM kv WHERE k LIKE 'v2:stac%' ORDER BY at DESC LIMIT 12")) { const v = JSON.parse(r.v); for (const f of v?.features || []) { const d = f.properties?.datetime; if (d && (!latest || d > latest.acquired_at)) latest = { id: f.id, acquired_at: d, mission: f.properties.mission || (/sentinel-1|^S1/i.test(String(f.collection || f.id)) ? "S1" : "S2"), platform: f.properties.platform || null }; } } } catch {}
  const loop = await kvGet(env, "hb:living_loop");
  const act = await all(env, "SELECT level, count(*) n FROM alerts WHERE ends_at IS NULL OR ends_at > ? GROUP BY level", now());
  const ver = await one(env, "SELECT count(*) n FROM reports WHERE status='verified' AND created_at > ?", ago(24 * H)), pend = await one(env, "SELECT count(*) n FROM reports WHERE status='pending'");
  const fl = await activePolygons(env), ai = aiStatus(env);
  const state = (t: string | null, warn: number, bad: number, name: string) => (breakers[name] && Date.now() < breakers[name].open_until ? "merah" : !t ? "kuning" : Date.now() - Date.parse(t) <= warn ? "hijau" : Date.now() - Date.parse(t) <= bad ? "kuning" : "merah");
  return { latest_sentinel_scene: latest, heartbeat_at: now(), uptime_s: Math.floor((Date.now() - (bootAt || Date.now())) / 1000), runtime: "cloudflare-worker", loop: loop ? { last_run: loop.at, last_ok: loop.v.ok ? loop.at : null, details: loop.v } : null,
    sources: [{ key: "bmkg", label: "BMKG", last_sync: bmkgLast, state: state(bmkgLast, 3 * H, 24 * H, "bmkg_tews") },
      { key: "sentinel", label: "Sentinel-1/2", last_sync: sc?.t || null, latest_scene: latest?.id || null, latest_acquired: latest?.acquired_at || null, state: state(sc?.t || null, 12 * H, 48 * H, "cdse_stac") },
      { key: "ai", label: "AI", last_sync: ai.stats.last_call_at, mode: ai.mode, state: ai.mode === "gateway_live" ? "hijau" : "kuning", note: ai.label }],
    ai: { mode: ai.mode, label: ai.label, model: ai.model }, active_alerts: Object.fromEntries(act.map((r) => [r.level, r.n])), active_alerts_total: act.reduce((s, r) => s + r.n, 0),
    verified_reports_24h: ver?.n || 0, pending_reports: pend?.n || 0, flood_polygons_72h: { n: fl.length, area_km2: +fl.reduce((s, p) => s + p.area_km2, 0).toFixed(2) }, delivery_success_24h: null, dlq_size: 0,
    breakers: Object.entries(breakers).map(([name, b]) => ({ name, state: Date.now() < b.open_until ? "open" : "closed", last_success: b.last_ok, last_error: b.last_error, latency_ms: b.latency_ms })) };
}

async function livingLoop(env: Env) {
  const det: any = { ok: true };
  try { await purgeSynthetic(env); await migrate(env); const t = await quakes(env, "autogempa"); det.bmkg = t.meta.cache; } catch (e: any) { det.ok = false; det.error = String(e?.message).slice(0, 80); }
  await kvSet(env, "hb:living_loop", det);
}

// ---------- router ----------
type Ctx = { ctx: ExecutionContext; env: Env; req: Request; url: URL; p: { user_id: string | null; role: string }; m: RegExpMatchArray; body: () => Promise<any> };
const routes: [string, RegExp, (c: Ctx) => Promise<any>][] = [];
const on = (method: string, path: string, h: (c: Ctx) => Promise<any>) => routes.push([method, new RegExp("^" + path.replace(/\{(\w+)\}/g, "([^/]+)") + "/?$"), h]);

on("GET", "/health", async () => ({ status: "ok", service: "mitigaze-api", runtime: "cloudflare-worker", time: now() }));
on("GET", "/health/deep", async ({ env }) => {
  const check = async (name: string, f: () => Promise<unknown>) => { const t0 = Date.now(); try { const detail = await f(); return { name, ok: true, latency_ms: Date.now() - t0, detail }; } catch (e: any) { return { name, ok: false, latency_ms: Date.now() - t0, error: String(e?.message || e).slice(0, 120) }; } };
  const checks = await Promise.all([
    check("d1", async () => (await one(env, "SELECT count(*) n FROM reports")).n + " laporan warga"),
    check("geofence", async () => haversine(-6.2088, 106.8456, -6.2088, 106.8456 + 0.0179) < 2000),
    check("bmkg", async () => { const q = await quakes(env, "autogempa"); return q.meta.cache + " · M" + q.items[0]?.magnitude; }),
    check("cdse_stac", async () => { const k = await one(env, "SELECT max(at) t, count(*) n FROM kv WHERE k LIKE 'v2:stac:%'"); if (!k?.t) throw new Error("belum ada scene"); return k.t + " · " + k.n + " cache area"; }),
    check("ai_layer", async () => { await syncQuota(env); const a = aiStatus(env); return a.label + " · gateway " + a.gateway + " · " + (a.key_configured ? "kunci terpasang" : "menunggu kunci") + (a.reason ? " · " + a.reason : ""); }),
    check("open_meteo", async () => { const k = await one(env, "SELECT max(at) t FROM kv WHERE k LIKE 'v2:om%'"); if (!k?.t) throw new Error("belum ada data"); return "sinkron " + k.t; }),
    check("glofas", async () => { const k = await one(env, "SELECT max(at) t FROM kv WHERE k LIKE 'v2:g%'"); if (!k?.t) throw new Error("belum ada data"); return "sinkron " + k.t; }),
    check("petabencana", async () => { const k = await kvGet(env, "v2:petabencana"); if (!k) throw new Error("belum ada data"); return (k.v?.reports?.features?.length ?? 0) + " laporan 7 hari · " + k.at; }),
  ]);
  const crit = checks.filter((c) => ["d1", "geofence"].includes(c.name)); checks.forEach((c: any) => { if (c.name === "d1") c.label = "Data store (SQLite DO)"; });
  const ai = aiStatus(env);
  return { status: crit.every((c) => c.ok) ? (checks.every((c) => c.ok) ? "ok" : "degraded") : "down", checks, ai: { gateway: ai.gateway, mode: ai.mode, key_configured: ai.key_configured, flag_enabled: ai.flag_enabled, reason: ai.reason },
    security: { headers: "snijaga-baseline", snijaga_verify: !!env.SNIJAGA_VERIFY_TOKEN }, time: now() };
});

// auth
on("POST", "/api/v1/auth/demo-login", async ({ env, body }) => {
  if (env.DEMO_MODE !== "true") throw new HttpError(403, "Mode uji peran nonaktif");
  const b = await body(); const role = ["citizen", "volunteer", "official", "admin", "owner"].includes(b.role) ? b.role : "citizen";
  if (RANK[role] >= RANK.official && (env as any).STAFF_CODE && String(b.code || "") !== (env as any).STAFF_CODE) throw new HttpError(403, "Kode akses petugas salah.");
  const names: Record<string, string> = { citizen: "Warga Uji", volunteer: "Relawan Uji", official: "Petugas BPBD Uji", admin: "Admin BPBD Uji", owner: "Owner MitiGaze" };
  const name = String(b.name || names[role]).replace(/<[^>]*>/g, "").slice(0, 60);
  let u = await one(env, "SELECT id FROM users WHERE display_name=? AND role=?", name, role);
  if (!u) { u = { id: uid() }; await run(env, "INSERT INTO users(id, role, display_name, created_at) VALUES (?,?,?,?)", u.id, role, name, now()); }
  await audit3(env, { user_id: u.id, role }, "auth.login", role, { name });
  return { access_token: await sign(env, { sub: u.id, role }), token_type: "bearer", role, role_label: ROLE_LABEL[role], display_name: name, demo: true };
});
on("POST", "/api/v1/auth/magic-link", async ({ env, body }) => {
  const b = await body(); const email = String(b.email || "").trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(422, "Email tidak valid");
  const token = uid().replace(/-/g, ""); await run(env, "INSERT INTO magic_links(token, email_hash, expires_at) VALUES (?,?,?)", token, await sha(email), new Date(Date.now() + 15 * 60_000).toISOString());
  return { sent: false, demo: true, token, to: email.replace(/^(.).*(@.*)$/, "$1***$2"), note: "Penyedia email belum dikonfigurasi — token ditampilkan (mode demo)." };
});
on("POST", "/api/v1/auth/verify", async ({ env, body }) => {
  const b = await body(); const ml = await one(env, "SELECT * FROM magic_links WHERE token=? AND used=0 AND expires_at > ?", String(b.token || ""), now());
  if (!ml) throw new HttpError(400, "Tautan tidak valid atau kedaluwarsa");
  await run(env, "UPDATE magic_links SET used=1 WHERE token=?", ml.token);
  let u = await one(env, "SELECT id, role FROM users WHERE email_hash=?", ml.email_hash);
  if (!u) { u = { id: uid(), role: "citizen" }; await run(env, "INSERT INTO users(id, role, display_name, email_hash, created_at) VALUES (?,?,?,?,?)", u.id, "citizen", "Warga", ml.email_hash, now()); }
  return { access_token: await sign(env, { sub: u.id, role: u.role }), token_type: "bearer", role: u.role };
});
on("GET", "/api/v1/auth/me", async ({ env, p }) => { need(p, "citizen"); await migrateUsers(env); const u = await one(env, "SELECT id, role, display_name, created_at, email, picture, provider FROM users WHERE id=?", p.user_id); if (!u) throw new HttpError(401, "Sesi tidak valid. Silakan masuk lagi."); return { ...u, user_id: u.id }; });
on("DELETE", "/api/v1/auth/me", async ({ env, p }) => { need(p, "citizen"); for (const t of ["locations", "prefs", "family", "push_subs"]) await run(env, "DELETE FROM " + t + " WHERE user_id=?", p.user_id); await run(env, "UPDATE reports SET user_id=NULL WHERE user_id=?", p.user_id); await run(env, "DELETE FROM users WHERE id=?", p.user_id); return { deleted: true }; });

// locations
on("GET", "/api/v1/locations/search", async ({ url }) => {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase(); if (q.length < 2) return { items: [], count: 0 };
  const items = KELS.filter((k) => (k.kelurahan + " " + k.kecamatan + " " + k.kotkab + " " + k.provinsi).toLowerCase().includes(q)).sort((a, b) => Number(!a.kelurahan.toLowerCase().startsWith(q)) - Number(!b.kelurahan.toLowerCase().startsWith(q))).slice(0, 20);
  return { items, count: items.length, empty_message: items.length ? null : "Lokasi tidak ditemukan" };
});
on("GET", "/api/v1/locations/me", async ({ env, p }) => { need(p, "citizen"); const rows = await all(env, "SELECT * FROM locations WHERE user_id=? ORDER BY is_primary DESC, created_at", p.user_id); return { items: rows.map((l) => ({ id: l.id, kelurahan_code: l.adm4, kelurahan: KMAP.get(l.adm4)?.kelurahan || null, kotkab: KMAP.get(l.adm4)?.kotkab || null, radius_m: l.radius_m, is_primary: !!l.is_primary, label: l.label })) }; });
on("POST", "/api/v1/locations", async ({ env, p, body }) => {
  need(p, "citizen"); const b = await body(); if (!KMAP.has(b.kelurahan_code)) throw new HttpError(404, "Kelurahan tidak ditemukan");
  const r = Math.max(100, Math.min(50000, Number(b.radius_m) || 2000)), first = !(await one(env, "SELECT 1 x FROM locations WHERE user_id=?", p.user_id));
  if ((await one(env, "SELECT count(*) n FROM locations WHERE user_id=?", p.user_id)).n >= 5) throw new HttpError(409, "Maksimal 5 lokasi");
  const id = uid(); await run(env, "INSERT INTO locations(id, user_id, adm4, radius_m, is_primary, label, created_at) VALUES (?,?,?,?,?,?,?)", id, p.user_id, b.kelurahan_code, r, first ? 1 : 0, b.label || null, now());
  return { id, kelurahan_code: b.kelurahan_code, radius_m: r, is_primary: first };
});
on("PATCH", "/api/v1/locations/{id}", async ({ env, p, m, body }) => { need(p, "citizen"); const b = await body(); await run(env, "UPDATE locations SET radius_m=COALESCE(?, radius_m), label=COALESCE(?, label) WHERE id=? AND user_id=?", b.radius_m ? Math.max(100, Math.min(50000, +b.radius_m)) : null, b.label ?? null, m[1], p.user_id); return { ok: true }; });
on("DELETE", "/api/v1/locations/{id}", async ({ env, p, m }) => { need(p, "citizen"); await run(env, "DELETE FROM locations WHERE id=? AND user_id=?", m[1], p.user_id); return { deleted: true }; });

// BMKG
on("GET", "/api/v1/bmkg/earthquakes", async ({ env, url }) => { const feed = url.searchParams.get("feed") || "gempaterkini"; try { const { items, meta } = await quakes(env, ["autogempa", "gempaterkini", "gempadirasakan"].includes(feed) ? feed : "gempaterkini"); return { attribution: ATTR.bmkg, ...meta, items: items.slice(0, 15) }; } catch { return { attribution: ATTR.bmkg, delayed: true, notice: "Data gempa BMKG tertunda", items: [] }; } });
on("GET", "/api/v1/bmkg/weather/{adm4}", async ({ env, m }) => { if (!KMAP.has(m[1])) throw new HttpError(404, "Kelurahan tidak ditemukan"); try { return await weather(env, m[1]); } catch { return { delayed: true, notice: "Prakiraan cuaca BMKG tertunda", forecasts: [] }; } });
on("GET", "/api/v1/bmkg/nowcast", async () => { try { const j = await fetchJson("bmkg_nowcast", "https://bmkg-api.dhanypedia.com/v1/nowcast/warnings", {}, 6000); return { attribution: ATTR.bmkg, items: (j.data || j.items || j || []).slice?.(0, 100) || [] }; } catch { return { attribution: ATTR.bmkg, delayed: true, notice: "Peringatan dini BMKG tertunda", items: [] }; } });

// satellite
on("GET", "/api/v1/satellite/scenes", async ({ env, url }) => {
  const bb = (url.searchParams.get("bbox") || "95,-11,141,6").split(",").map(Number);
  try { const scenes = await stacSearch(env, bb, Math.min(30, Number(url.searchParams.get("days")) || 12), 20); return { source: "cdse-stac-live", count: scenes.length, scenes, attribution: "Contains modified Copernicus Sentinel data (ESA/Copernicus)" }; }
  catch (e: any) { const rows = await all(env, "SELECT id, acquired_at, orbit orbit_direction, polarization FROM scenes ORDER BY acquired_at DESC LIMIT 20"); return { source: "cache", delayed: true, notice: "Data satelit tertunda", error: String(e?.message).slice(0, 60), count: rows.length, scenes: rows }; }
});
on("POST", "/api/v1/satellite/trigger-demo-scene", async () => { throw new HttpError(410, "Simulasi dinonaktifkan. MitiGaze kini hanya menampilkan data live."); });
on("POST", "/api/v1/satellite/trigger-demo-scene-legacy", async ({ env, body }) => {
  const t0 = Date.now(); const b = await body();
  const adm4 = b.adm4 || HOTSPOTS[String(b.hotspot || "jakarta").toLowerCase()]; const k = adm4 && KMAP.get(adm4);
  if (!k) throw new HttpError(422, "hotspot tidak dikenal; pilih " + Object.keys(HOTSPOTS).join(", ") + " atau kirim adm4");
  await seedHistory(env);
  if (b.simulate_heavy_rain !== false) { const at = new Date(Math.ceil(Date.now() / H) * H).toISOString(); await run(env, "INSERT INTO forecasts(adm4, forecast_at, weather_desc, rain_mm, source, fetched_at) VALUES (?,?,'Hujan Lebat (skenario demo)',25,'demo-scenario',?) ON CONFLICT(adm4, forecast_at) DO UPDATE SET weather_desc=excluded.weather_desc, rain_mm=25, source='demo-scenario'", adm4, at, now()); }
  let scene: any, source = "live";
  try { scene = (await stacSearch(env, [k.lon - 0.05, k.lat - 0.05, k.lon + 0.05, k.lat + 0.05], 14, 5))[0]; } catch { /* fall through */ }
  if (!scene) { const r = await one(env, "SELECT id, acquired_at FROM scenes ORDER BY acquired_at DESC LIMIT 1"); scene = r || { id: "S1A_IW_GRDH_1SDV_DEMO_" + adm4, acquired_at: now() }; source = r ? "cache" : "synthetic"; }
  const tScene = Date.now();
  const sev = Math.max(0.1, Math.min(1, Number(b.severity) || 0.75)), res = floodPolygon(scene.id + ":" + Date.now(), k, sev), pid = uid();
  await run(env, "INSERT INTO polygons(id, adm4, scene_id, acquired_at, created_at, area_km2, confidence, geom, method) VALUES (?,?,?,?,?,?,?,?,?)", pid, adm4, scene.id, scene.acquired_at, now(), res.area_km2, res.confidence, JSON.stringify(res.geometry), res.method);
  const poly = { id: pid, ...res, geom: res.geometry };
  // silent verification of reports already inside the new polygon
  const ring = ringOf(res.geometry); let silent = 0;
  for (const r of await all(env, "SELECT * FROM reports WHERE sat=0 AND status<>'rejected' AND type IN ('banjir','genangan') AND created_at > ?", ago(72 * H))) if (pointInRing(r.lon, r.lat, ring) || minDistToRing(r.lat, r.lon, ring) <= 150) { await markVerified(env, r, poly); silent++; }
  const risk = await computeRisk(env, adm4, true, true);
  const alerts = risk.level === "siaga" || risk.level === "bahaya" ? [await autoAlertFromRisk(env, adm4, risk, poly)] : [];
  return { status: "flood_detected", polygon_id: pid, area_km2: res.area_km2, confidence: res.confidence, method: res.method, adm4, kelurahan: k.kelurahan, scene_source: source, scene: { id: scene.id, acquired_at: scene.acquired_at },
    timings_ms: { scene: tScene - t0, total: Date.now() - t0 }, event: { risk: [risk], alerts, silent_verified_reports: silent }, scenario_inputs: { simulate_heavy_rain: b.simulate_heavy_rain !== false }, attribution: "Contains modified Copernicus Sentinel data (ESA/Copernicus)" };
});

// risk / ai / living / area
on("GET", "/api/v1/risk/{adm4}", async ({ env, m }) => computeRisk(env, decodeURIComponent(m[1])));
on("GET", "/api/v1/risk/{adm4}/history", async ({ env, m }) => ({ adm4: m[1], scores: (await all(env, "SELECT score, level, components, prediction, computed_at FROM risk_scores WHERE adm4=? ORDER BY computed_at DESC LIMIT 100", m[1])).map((r) => ({ ...r, components: JSON.parse(r.components) })) }));
on("GET", "/api/v1/ai/status", async ({ env }) => { await syncQuota(env); return aiStatus(env); });
on("GET", "/api/v1/ai/brief/{adm4}", async ({ env, m }) => { if (!KMAP.has(m[1])) throw new HttpError(404, "Kelurahan tidak ditemukan"); return brief(env, m[1]); });
on("POST", "/api/v1/ai/analyze", async ({ env, body }) => { const b = await body(); if (!KMAP.has(b.adm4)) throw new HttpError(404, "Kelurahan tidak ditemukan"); return brief(env, b.adm4, undefined, false); });
on("GET", "/api/v1/ai/insight/daily", async ({ env }) => { const d = await dailyInsight(env); if (!d.focus.length) d.focus = ["Lanjutkan pemantauan rutin hotspot"]; return d; });
on("GET", "/api/v1/ai/report/{id}", async ({ env, p, m }) => { need(p, "volunteer"); return assessReport(env, m[1]); });
on("POST", "/api/v1/ai/override", async ({ env, p, body }) => { need(p, "official"); const b = await body(); if (!(b.risk_level in LEVEL_NUM)) throw new HttpError(422, "Level tidak valid"); const note = String(b.note || "").replace(/<[^>]*>/g, "").slice(0, 200); await run(env, "INSERT INTO ai_overrides(adm4, risk_level, note, created_at) VALUES (?,?,?,?)", b.adm4, b.risk_level, note, now()); await audit(env, p, "ai.override", b.adm4, { risk_level: b.risk_level }); return { ok: true, risk_level: b.risk_level, note }; });
on("GET", "/api/v1/living/status", async ({ env }) => livingSnapshot(env));

// ---------- v4.4 public "Sistem Hidup" telemetry: real upstream probes (latency + HTTP status), pipeline runs, report counts. No PII, no secrets. ----------
const PROBES: { key: string; label: string; url: string; role: string; docs: string }[] = [
  { key: "bmkg", label: "BMKG TEWS", url: "https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json", role: "Gempa & peringatan", docs: "https://data.bmkg.go.id/gempabumi/" },
  { key: "open_meteo", label: "Open-Meteo", url: "https://api.open-meteo.com/v1/forecast?latitude=-3.8&longitude=102.27&current=precipitation", role: "Prakiraan hujan & kelembapan tanah", docs: "https://open-meteo.com/" },
  { key: "glofas", label: "GloFAS v4", url: "https://flood-api.open-meteo.com/v1/flood?latitude=-3.8&longitude=102.27&daily=river_discharge&forecast_days=1", role: "Debit sungai", docs: "https://global-flood.emergency.copernicus.eu/" },
  { key: "sentinel", label: "Copernicus CDSE", url: "https://stac.dataspace.copernicus.eu/v1/", role: "Citra Sentinel-1/2", docs: "https://dataspace.copernicus.eu/" },
  { key: "rainviewer", label: "RainViewer", url: "https://api.rainviewer.com/public/weather-maps.json", role: "Radar hujan", docs: "https://www.rainviewer.com/api.html" },
  { key: "petabencana", label: "PetaBencana.id", url: "https://data.petabencana.id/floods?admin=ID-JK&minimum_state=1", role: "Laporan banjir", docs: "https://petabencana.id/" },
  { key: "openfreemap", label: "OpenFreeMap", url: "https://tiles.openfreemap.org/styles/liberty", role: "Peta dasar & jaringan sungai", docs: "https://openfreemap.org/" },
];
async function probe(u: string): Promise<{ ok: boolean; status: number; ms: number }> {
  const t0 = Date.now();
  try { const r = await fetch(u, { headers: { "User-Agent": "MitiGaze-Status/4.4 (+https://mitigaze.id)", Accept: "application/json" }, signal: AbortSignal.timeout(4500) }); try { await r.body?.cancel(); } catch {} return { ok: r.ok, status: r.status, ms: Date.now() - t0 }; }
  catch { return { ok: false, status: 0, ms: Date.now() - t0 }; }
}
on("GET", "/api/v4/status", async ({ env }) => {
  const t0 = Date.now(); const checked = new Date().toISOString();
  const [probes, living, runs, runs24, rep, adv] = await Promise.all([
    Promise.all(PROBES.map(async (p) => { const r = await probe(p.url); return { key: p.key, label: p.label, role: p.role, docs: p.docs, ok: r.ok, http: r.status, latency_ms: r.ms, state: r.ok ? (r.ms > 2500 ? "lambat" : "hijau") : "merah" }; })),
    livingSnapshot(env).catch(() => null),
    all(env, "SELECT started_at, finished_at, trigger_type, regions_scanned, anomalies_detected, validated_count, notifications_emitted, engine_mode, status FROM proactive_runs ORDER BY started_at DESC LIMIT 8").catch(() => []),
    one(env, "SELECT count(*) n FROM proactive_runs WHERE started_at > ?", ago(24 * H)).catch(() => null),
    all(env, "SELECT status, count(*) n FROM reports WHERE created_at > ? GROUP BY status", ago(7 * 86400_000)).catch(() => []),
    all(env, "SELECT severity, count(*) n FROM proactive_advisories WHERE status<>'selesai' GROUP BY severity").catch(() => []),
  ]);
  const ai = aiStatus(env) as any;
  const up = probes.filter((p) => p.ok).length;
  return {
    version: "4.4", checked_at: checked, edge_ms: Date.now() - t0, runtime: "Cloudflare Workers + Durable Object (SQLite)",
    summary: { upstream_ok: up, upstream_total: probes.length, state: up === probes.length ? "hijau" : up >= probes.length - 2 ? "kuning" : "merah" },
    upstreams: probes,
    ai: { mode: ai?.mode ?? null, label: ai?.label ?? null, breaker: ai?.breaker?.state ?? null },
    heartbeat_at: (living as any)?.heartbeat_at ?? null, loop: (living as any)?.loop ?? null, latest_scene: (living as any)?.latest_sentinel_scene ?? null,
    pipeline: { runs_24h: Number((runs24 as any)?.n || 0), recent: runs },
    reports_7d: Object.fromEntries((rep as any[]).map((r) => [r.status, Number(r.n)])),
    advisories_active: Object.fromEntries((adv as any[]).map((r) => [r.severity, Number(r.n)])),
  };
});

on("GET", "/api/v1/area/{adm4}/status", async ({ env, m }) => areaStatus(env, m[1]));
on("GET", "/api/v1/area/{adm4}/history", async ({ env, m }) => ({ items: await all(env, "SELECT from_level, to_level, direction, reason, actor, message, created_at FROM area_events WHERE adm4=? ORDER BY created_at DESC LIMIT 30", m[1]) }));
on("POST", "/api/v1/area/{adm4}/deescalate", async ({ env, p, m, body }) => {
  need(p, "official"); if (!KMAP.has(m[1])) throw new HttpError(404, "Kelurahan tidak ditemukan"); const b = await body();
  const to = ["normal", "waspada", "siaga"].includes(b.to_level) ? b.to_level : "normal";
  const out = await deescalate(env, m[1], to, "official_deescalation", "official", b.note ? String(b.note).slice(0, 160) : null);
  await audit(env, p, "alert.deescalate", m[1], { to_level: to, ended: out.ended_alerts.length });
  return { ...out, status: await areaStatus(env, m[1]) };
});
on("GET", "/api/v1/status", async ({ env, url }) => { const s = await areaStatus(env, url.searchParams.get("adm4") || HOTSPOTS.jakarta); return { area: s.kelurahan, adm4: s.adm4, level: s.level, level_num: s.level_num, label: s.label, message: s.level !== "normal" || s.deescalated ? s.message : "Tidak ada peringatan aktif", last_updated: now() }; });

// reports
on("POST", "/api/v1/reports", async ({ env, p, body }) => {
  need(p, "citizen"); const b = await body();
  const type = TYPE_ALIAS[b.type] || b.type; if (!TYPES.includes(type)) throw new HttpError(422, "jenis laporan tidak dikenal");
  const lat = Number(b.lat), lon = Number(b.lon); if (!(lat >= -11.5 && lat <= 6.5 && lon >= 94.5 && lon <= 141.5)) throw new HttpError(422, "Lokasi di luar Indonesia");
  const photos: string[] = Array.isArray(b.photo_urls) ? b.photo_urls.slice(0, 3) : []; if (b.photo_url) photos.unshift(b.photo_url);
  if (photos.some((u) => !IMG.test(String(u)))) throw new HttpError(422, "Hanya foto jpg, png, atau webp via https");
  if ((await one(env, "SELECT count(*) n FROM reports WHERE user_id=? AND created_at > ?", p.user_id, ago(600_000))).n >= 10) throw new HttpError(429, ERR[429]);
  const id = uid(), k = nearestKel(lat, lon), desc = b.description ? String(b.description).slice(0, 500) : null;
  await run(env, "INSERT INTO reports(id, user_id, lat, lon, type, description, photo_url, adm4, created_at) VALUES (?,?,?,?,?,?,?,?,?)", id, p.user_id, lat, lon, type, desc, photos[0] || null, k.adm4, now());
  await logEvent(env, id, null, "menunggu", "citizen", p.user_id);
  let row = await one(env, "SELECT * FROM reports WHERE id=?", id); const out: any = {};
  if (type === "banjir" || type === "genangan") { const poly = await matchPolygon(env, lat, lon); if (poly) { await markVerified(env, row, poly); row = await one(env, "SELECT * FROM reports WHERE id=?", id); out.risk = await computeRisk(env, k.adm4); } }
  try { out.ai_assessment = await assessReport(env, id); } catch { out.ai_assessment = null; }
  row = await one(env, "SELECT * FROM reports WHERE id=?", id);
  return { ...repOut(row), ...out, message: "Laporan diterima", detail_message: row.sat ? "Terkonfirmasi satelit." : "Menunggu verifikasi." };
});
on("GET", "/api/v1/reports", async ({ env, p, url }) => {
  const st = url.searchParams.get("status"), lim = Math.min(200, Number(url.searchParams.get("limit")) || 100), staff = RANK[p.role] >= RANK.volunteer;
  const rows = await all(env, "SELECT * FROM reports WHERE created_at > ? AND (? IS NULL OR status=?) AND ((status<>'rejected' AND public_visible=1) OR ?) ORDER BY created_at DESC LIMIT ?", ago(7 * 86400_000), st, st, staff ? 1 : 0, lim);
  return { items: rows.map(repOut), count: rows.length, empty_message: rows.length ? null : "Belum ada laporan" };
});
on("GET", "/api/v1/reports/mine", async ({ env, p }) => { need(p, "citizen"); const rows = await all(env, "SELECT * FROM reports WHERE user_id=? ORDER BY created_at DESC LIMIT 100", p.user_id); return { items: rows.map(repOut), count: rows.length, empty_message: rows.length ? null : "Belum ada laporan" }; });
on("GET", "/api/v1/reports/{id}/timeline", async ({ env, p, m }) => {
  need(p, "citizen"); const r = await one(env, "SELECT user_id FROM reports WHERE id=?", m[1]); if (!r) throw new HttpError(404, "Laporan tidak ditemukan");
  if (r.user_id !== p.user_id && RANK[p.role] < RANK.volunteer) throw new HttpError(403, "Akses ditolak");
  return { items: (await all(env, "SELECT from_status, to_status, actor, note, created_at FROM report_events WHERE report_id=? ORDER BY created_at", m[1])).map((e) => ({ ...e, label: STATUS_LABEL[e.to_status] || e.to_status })) };
});
on("PATCH", "/api/v1/reports/{id}/verify", async ({ env, p, m, body }) => {
  need(p, "volunteer"); const b = await body(); if (!["verified", "rejected"].includes(b.status)) throw new HttpError(422, "Status tidak valid");
  const prev = await one(env, "SELECT * FROM reports WHERE id=?", m[1]); if (!prev) throw new HttpError(404, "Laporan tidak ditemukan");
  await run(env, "UPDATE reports SET status=?, verified_by=?, verified_at=?, confidence=?, public_visible=CASE WHEN ?='verified' THEN 1 ELSE public_visible END WHERE id=?", b.status, p.user_id, now(), b.status === "verified" ? Math.max(prev.confidence, 0.7) : 0, b.status, m[1]);
  await logEvent(env, m[1], verStatus(prev), b.status === "rejected" ? "ditolak" : "terverifikasi_relawan", p.role, p.user_id, b.note || null);
  await audit(env, p, "report.verify", m[1], { status: b.status });
  const row = await one(env, "SELECT * FROM reports WHERE id=?", m[1]); const out: any = repOut(row);
  if (b.status === "verified" && row.adm4) out.risk = await computeRisk(env, row.adm4);
  return out;
});

// alerts
on("GET", "/api/v1/alerts", async ({ env, url }) => {
  const kel = url.searchParams.get("kelurahan"), lat = url.searchParams.get("lat"), lon = url.searchParams.get("lon"), active = url.searchParams.get("active") !== "false";
  let rows = await all(env, "SELECT * FROM alerts WHERE (? = 0 OR ends_at IS NULL OR ends_at > ?) ORDER BY created_at DESC LIMIT 200", active ? 1 : 0, now());
  const items = rows.map((a) => {
    const md = JSON.parse(a.metadata || "{}"), geom = JSON.parse(a.geom || "null"), adm4s = JSON.parse(a.adm4s || "[]"), ev = a.evac ? JSON.parse(a.evac) : null;
    let distance_m: number | null = null; if (lat && lon && geom) { const ring = ringOf(geom); distance_m = pointInRing(+lon, +lat, ring) ? 0 : Math.round(minDistToRing(+lat, +lon, ring)); }
    return { id: a.id, level: a.level, level_num: LEVEL_NUM[a.level], hazard: a.hazard, title: a.title, body: a.message_long, message_short: a.message_short, message_long: a.message_long, kelurahan_codes: adm4s, starts_at: a.starts_at, ends_at: a.ends_at, source: a.source, sequence: a.sequence, metadata: md, geometry: geom, distance_m, ...(ev ? { evacuation_point: ev } : {}), _recipients: a.recipients };
  }).filter((a) => !kel || a.kelurahan_codes.includes(kel)).sort((x, y) => y.level_num - x.level_num || (x.distance_m ?? 1e12) - (y.distance_m ?? 1e12)).slice(0, Math.min(200, Number(url.searchParams.get("limit")) || 50));
  items.forEach((i: any) => delete i._recipients);
  const alerts = items.map((d: any) => ({ id: d.id, level: d.level, level_num: d.level_num, title: d.title, area_km2: d.metadata.area_km2 ?? null, confidence: d.metadata.confidence ?? null, kelurahan: d.metadata.kelurahan ?? null, detected_at: d.starts_at, source: d.metadata.polygon_id ? "sentinel-1" : d.hazard === "earthquake" ? "bmkg" : d.source }));
  return { alerts, items, count: items.length, disclaimer: DISCLAIMER, empty_message: items.length ? null : "Tidak ada peringatan aktif" };
});
on("GET", "/api/v1/alerts/vapid-public-key", async ({ env }) => ({ publicKey: env.VAPID_PUBLIC_KEY || "" }));
on("POST", "/api/v1/alerts/push-subscription", async ({ env, p, body }) => { need(p, "citizen"); const b = await body(); if (!/^https:\/\//.test(b.endpoint || "")) throw new HttpError(422, "Endpoint tidak valid"); await run(env, "INSERT INTO push_subs(endpoint, user_id, created_at) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id", b.endpoint, p.user_id, now()); return { ok: true }; });
on("GET", "/api/v1/alerts/subscribe", async ({ env, p }) => {
  need(p, "citizen"); const d = await one(env, "SELECT doc FROM prefs WHERE user_id=?", p.user_id); const pr = d ? JSON.parse(d.doc) : null;
  const loc = await one(env, "SELECT adm4 FROM locations WHERE user_id=? ORDER BY is_primary DESC LIMIT 1", p.user_id);
  const fam = await all(env, "SELECT id, name, phone_masked phone, opted_in FROM family WHERE user_id=?", p.user_id);
  const dev = await one(env, "SELECT count(*) n FROM push_subs WHERE user_id=?", p.user_id);
  return { subscribed: !!pr, ...(pr || {}), kelurahan_code: loc?.adm4 || null, push_devices: dev.n, family: fam.map((f) => ({ ...f, opted_in: !!f.opted_in })) };
});
on("POST", "/api/v1/alerts/subscribe", async ({ env, p, body }) => {
  need(p, "citizen"); const b = await body();
  const doc = { channels: { push: !!b.channels?.push, whatsapp: !!b.channels?.whatsapp, email: !!b.channels?.email }, min_level: ["waspada", "siaga", "bahaya"].includes(b.min_level) ? b.min_level : "waspada", quiet_start: b.quiet_start || null, quiet_end: b.quiet_end || null, phone_set: !!b.phone };
  await run(env, "INSERT INTO prefs(user_id, doc) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET doc=excluded.doc", p.user_id, JSON.stringify(doc)); return { subscribed: true, ...doc };
});
on("DELETE", "/api/v1/alerts/subscribe", async ({ env, p }) => { need(p, "citizen"); await run(env, "DELETE FROM prefs WHERE user_id=?", p.user_id); return { subscribed: false }; });
on("POST", "/api/v1/alerts/family", async ({ env, p, body }) => {
  need(p, "citizen"); const b = await body(); if ((await one(env, "SELECT count(*) n FROM family WHERE user_id=?", p.user_id)).n >= 3) throw new HttpError(409, "Maksimal 3 kontak keluarga");
  const phone = String(b.phone || "").replace(/\D/g, ""); if (phone.length < 9) throw new HttpError(422, "Nomor tidak valid");
  const id = uid(), token = uid().replace(/-/g, ""); await run(env, "INSERT INTO family(id, user_id, name, phone_masked, token, created_at) VALUES (?,?,?,?,?,?)", id, p.user_id, String(b.name || "Keluarga").slice(0, 40), phone.slice(0, 4) + "****" + phone.slice(-3), token, now());
  return { id, opted_in: false, confirm_token: token, note: "Kontak harus menyetujui (opt-in) sebelum menerima peringatan." };
});
on("POST", "/api/v1/alerts/family/confirm/{token}", async ({ env, m }) => { const r = await run(env, "UPDATE family SET opted_in=1 WHERE token=?", m[1]); return { confirmed: (r.meta?.changes || 0) > 0 }; });
on("DELETE", "/api/v1/alerts/family/{id}", async ({ env, p, m }) => { need(p, "citizen"); await run(env, "DELETE FROM family WHERE id=? AND user_id=?", m[1], p.user_id); return { deleted: true }; });

// layers
on("GET", "/api/v1/layers/flood", async ({ env }) => fc((await activePolygons(env)).map((p) => feat(p.id, p.geom, { scene_id: p.scene_id, acquired_at: p.acquired_at, area_km2: p.area_km2, confidence: p.confidence, source: "sentinel-1", method: p.method, kelurahan_code: p.adm4 })), ["flood", "osm"]));
on("GET", "/api/v1/layers/reports", async ({ env, p }) => { const staff = RANK[p.role] >= RANK.volunteer; const rows = await all(env, "SELECT * FROM reports WHERE created_at > ? AND ((status<>'rejected' AND public_visible=1) OR ?) ORDER BY created_at DESC LIMIT 500", ago(72 * H), staff ? 1 : 0); return fc(rows.map((r) => { const o = repOut(r); return feat(r.id, { type: "Point", coordinates: [r.lon, r.lat] }, { type: o.type, status: o.status, verified_by_satellite: o.verified_by_satellite, confidence: o.confidence, created_at: o.created_at, label: o.verification_label }); }), ["osm"]); });
on("GET", "/api/v1/layers/earthquakes", async ({ env }) => { try { const { items } = await quakes(env, "gempaterkini"); return fc(items.map((q: any) => feat(q.event_id, { type: "Point", coordinates: [q.lon, q.lat] }, { magnitude: q.magnitude, depth_km: q.depth_km, location: q.location, occurred_at: q.occurred_at, tsunami_potential: q.tsunami_potential })), ["bmkg"]); } catch { return { ...fc([], ["bmkg"]), delayed: true }; } });
on("GET", "/api/v1/layers/evacuation", async () => fc(Object.entries(EVAC).map(([a, name]) => { const k = KMAP.get(a)!; return feat("evac-" + a, { type: "Point", coordinates: [+(k.lon + 0.004).toFixed(6), +(k.lat + 0.003).toFixed(6)] }, { name, type: "posko", capacity: 300, kelurahan_code: a }); }), ["osm"]));
on("GET", "/api/v1/layers/risk-zones", async ({ env }) => { const rows = await all(env, "SELECT adm4, score, level, computed_at FROM risk_scores WHERE computed_at > ? ORDER BY computed_at DESC", ago(24 * H)); const seen = new Map<string, any>(); for (const r of rows) if (!seen.has(r.adm4)) seen.set(r.adm4, r); return fc([...seen.values()].map((r) => { const k = KMAP.get(r.adm4)!; return feat(r.adm4, { type: "Polygon", coordinates: [circle(k.lat, k.lon, 1000)] }, { kelurahan: k.kelurahan, score: r.score, level: r.level, computed_at: r.computed_at, boundary: "approx-buffer-1km" }); }), ["osm"]); });

// official / admin
on("GET", "/api/v1/official/verification-queue", async ({ env, p }) => { need(p, "volunteer"); const rows = await all(env, "SELECT * FROM reports WHERE status='pending' ORDER BY created_at LIMIT 200"); return { items: rows.map(repOut), count: rows.length }; });
on("GET", "/api/v1/official/overview", async ({ env, p }) => {
  need(p, "official"); const fl = await activePolygons(env);
  const latest = new Map<string, any>(); for (const r of await all(env, "SELECT adm4 kelurahan_code, score, level, prediction, computed_at FROM risk_scores ORDER BY computed_at DESC LIMIT 400")) if (!latest.has(r.kelurahan_code)) latest.set(r.kelurahan_code, r);
  return { active_alerts: await all(env, "SELECT level, count(*) n FROM alerts WHERE ends_at IS NULL OR ends_at > ? GROUP BY level", now()),
    reports_24h: (await all(env, "SELECT status, sat, count(*) n FROM reports WHERE created_at > ? GROUP BY status, sat", ago(24 * H))).map((r) => ({ status: r.status, verified_by_satellite: !!r.sat, n: r.n })),
    flood_polygons_72h: { n: fl.length, area_km2: +fl.reduce((s, x) => s + x.area_km2, 0).toFixed(2) }, top_risk: [...latest.values()],
    recovery: await all(env, "SELECT adm4 kelurahan_code, status, notes, max(updated_at) updated_at FROM recovery GROUP BY adm4") };
});
on("POST", "/api/v1/official/alerts", async ({ env, p, body }) => {
  need(p, "official"); const b = await body(); if (!["waspada", "siaga", "bahaya"].includes(b.level)) throw new HttpError(422, "Level tidak valid");
  const adm4s = (b.kelurahan_codes || []).filter((x: string) => KMAP.has(x)); if (!adm4s.length && !b.geometry) throw new HttpError(422, "Geofence wajib. Tidak ada blast nasional.");
  const k = KMAP.get(adm4s[0]); const geom = b.geometry || (k ? { type: "Polygon", coordinates: [circle(k.lat, k.lon, 1000)] } : null);
  const out = await createAlert(env, { level: b.level, hazard: b.hazard || "flood", title: String(b.title || "").slice(0, 120), message_short: String(b.message_short || "").slice(0, 200), message_long: String(b.message_long || "").slice(0, 1000), adm4s, geom, source: "official", metadata: { kelurahan: k?.kelurahan, published_by: p.role }, hours: Math.min(72, Number(b.hours) || 6) });
  await audit(env, p, "alert.publish", adm4s.join(","), { level: b.level }); return out;
});
on("GET", "/api/v1/official/recovery", async ({ env, p }) => { need(p, "official"); return { items: await all(env, "SELECT adm4 kelurahan_code, status, notes, max(updated_at) updated_at FROM recovery GROUP BY adm4 ORDER BY updated_at DESC") }; });
on("POST", "/api/v1/official/recovery", async ({ env, p, body }) => { need(p, "official"); const b = await body(); if (!["terdampak", "tanggap_darurat", "pemulihan", "pulih"].includes(b.status) || !KMAP.has(b.kelurahan_code)) throw new HttpError(422, "Input tidak valid"); await run(env, "INSERT INTO recovery(adm4, status, notes, updated_at) VALUES (?,?,?,?)", b.kelurahan_code, b.status, b.notes || null, now()); return { ok: true }; });
on("GET", "/api/v1/official/metrics", async ({ env, p }) => { need(p, "official"); return { delivery_success_24h: {}, dlq_size: 0, cache: { hit_ratio: 0 }, breakers: (await livingSnapshot(env)).breakers }; });
on("GET", "/api/v1/official/evacuation-points", async () => ({ items: Object.entries(EVAC).map(([a, name]) => ({ name, kelurahan_code: a, capacity: 300 })) }));
on("GET", "/api/v1/official/dlq", async ({ p }) => { need(p, "official"); return { items: [], count: 0 }; });
on("GET", "/api/v1/admin/users", async ({ env, p }) => { need(p, "admin"); return { items: await all(env, "SELECT id, role, display_name, created_at FROM users ORDER BY created_at DESC LIMIT 200") }; });


// ---------- v2: live-only data ----------
on("GET", "/api/v2/quakes", async ({ env, ctx }) => { const h = await quakesV2(env, ctx); return { items: h.data, fetched_at: new Date(h.at).toISOString(), cache: h.cache, source: "BMKG (autogempa, gempaterkini, gempadirasakan)" }; });
on("GET", "/api/v2/earthquakes", async ({ env, ctx }) => { const h = await quakesV2(env, ctx); return { items: h.data, fetched_at: new Date(h.at).toISOString(), cache: h.cache, source: "BMKG (autogempa, gempaterkini, gempadirasakan)" }; });
on("GET", "/api/v2/floods", async ({ env, ctx }) => { const h = await floodsV2(env, ctx); return { ...h.data, fetched_at: new Date(h.at).toISOString(), cache: h.cache, source: "PetaBencana.id (CC BY-NC-SA)" }; });
on("GET", "/api/v2/sentinel", async ({ env, ctx, url }) => { const b = (url.searchParams.get("bbox") || "104,-8,108,-4").split(",").map(Number); if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) throw new HttpError(422, "bbox tidak valid"); const h = await sentinelV2(env, ctx, b); return { ...h.data, fetched_at: new Date(h.at).toISOString(), cache: h.cache, source: "Copernicus Data Space Ecosystem STAC" }; });
on("GET", "/api/v2/search", async ({ env, ctx, url }) => searchV2(env, ctx, url.searchParams.get("q") || ""));
on("GET", "/api/v2/point", async ({ env, ctx, url }) => pointV2(env, ctx, Number(url.searchParams.get("lat")), Number(url.searchParams.get("lon"))));
on("GET", "/api/v2/reports", async ({ env }) => { await migrate33(env); await migrate34(env); return listReportsV2(env); });
// v3.3 photo: public only once verified/resolved and visible; otherwise volunteer+ token required
on("GET", "/api/v2/reports/{id}/photo", async ({ env, p, m }) => {
  await migrate33(env); const r = await one(env, "SELECT id, status, public_visible FROM reports WHERE id=?", m[1]); if (!r) throw new HttpError(404, "Foto tidak ditemukan");
  const isPublic = !!r.public_visible && (r.status === "verified" || r.status === "resolved"); if (!isPublic && (RANK[p.role] ?? 0) < RANK.volunteer) throw new HttpError(404, "Foto tidak ditemukan");
  const ph = await one(env, "SELECT photo_data, mime FROM report_photos WHERE report_id=?", r.id); if (!ph) throw new HttpError(404, "Foto tidak ditemukan");
  const dec = decodeDataUrl(ph.photo_data); if (!dec) throw new HttpError(404, "Foto tidak ditemukan");
  return new Response(dec.bytes, { headers: { "Content-Type": dec.mime, "Cache-Control": isPublic ? "public, max-age=86400, immutable" : "private, max-age=300", "X-Content-Type-Options": "nosniff" } });
});
// v3.3 read-only forensic dry run: nothing is written to the database
const rlPv = new Map<string, number[]>();
on("POST", "/api/v2/photo/verify-preview", async ({ env, req, body }) => {
  const ip = req.headers.get("cf-connecting-ip") || "x"; const hits = (rlPv.get(ip) || []).filter((t) => Date.now() - t < 600_000);
  if (hits.length >= 20) throw new HttpError(429, "Terlalu banyak percobaan. Tunggu sebentar."); hits.push(Date.now()); rlPv.set(ip, hits);
  const b: any = await body(); await migrate33(env);
  const lat = Number(b.lat), lon = Number(b.lon);
  try { const v = await verifyPhoto(env, { dataUrl: String(b.photo || ""), attestation: b.photo_attestation || null, originalHead: b.photo_original_head || null, reportPos: Number.isFinite(lat) && Number.isFinite(lon) && lat ? { lat, lon } : null }, (sha) => one(env, "SELECT id, created_at FROM reports WHERE photo_sha256=? LIMIT 1", sha));
    return { dry_run: true, saved: false, ...v, would_be_public: v.status !== "flagged_synthetic" }; }
  catch (e: any) { throw new HttpError(422, e?.message || "Foto tidak valid."); }
});
on("POST", "/api/v2/reports", async ({ env, req, ctx, p, body }) => createReport3(env, req, ctx, p, await body()));

// ---------- v3: operations (roles, triage, audit, hazards, AI briefing) ----------
const rl3 = new Map<string, number[]>();
const AID_CATS = ["evakuasi", "air_bersih", "makanan", "medis", "pengungsian"];
const RTYPES = ["banjir", "genangan", "longsor", "gempa", "pohon_tumbang", "jalan_putus", "lainnya"];
async function createReport3(env: Env, req: Request, ctx: ExecutionContext, p: { user_id: string | null; role: string }, b: any) {
  await migrate(env);
  const cid = String(b.client_id || "").slice(0, 64) || null;
  if (cid) { const ex = await one(env, "SELECT * FROM reports WHERE client_id=?", cid); if (ex) return { ...repV3(ex), duplicate_submit: true }; }
  const ip = req.headers.get("cf-connecting-ip") || "x"; const hits = (rl3.get(ip) || []).filter((t) => Date.now() - t < 600_000);
  if (hits.length >= (RANK[p.role] >= RANK.official ? 30 : 5)) throw new HttpError(429, "Terlalu banyak percobaan. Tunggu sebentar."); hits.push(Date.now()); rl3.set(ip, hits);
  const lat = Number(b.lat), lon = Number(b.lon); if (!(lat > -12 && lat < 7 && lon > 94 && lon < 142)) throw new HttpError(422, "Lokasi harus di Indonesia. Aktifkan GPS atau pilih titik di peta.");
  await migrate34(env);
  const kind = b.report_kind === "aid" ? "aid" : "hazard";
  const aidCat = kind === "aid" ? (AID_CATS.includes(b.aid_category) ? b.aid_category : null) : null; if (kind === "aid" && !aidCat) throw new HttpError(422, "Pilih jenis bantuan yang dibutuhkan.");
  const people = kind === "aid" && b.people_count != null && b.people_count !== "" && Number.isFinite(Number(b.people_count)) ? Math.max(1, Math.min(100000, Math.round(Number(b.people_count)))) : null;
  const type = RTYPES.includes(b.type) ? b.type : kind === "aid" ? "lainnya" : null; if (!type) throw new HttpError(422, "Pilih jenis kejadian.");
  const depth = b.depth_cm == null || b.depth_cm === "" ? null : Math.max(0, Math.min(500, Math.round(Number(b.depth_cm))));
  const desc = String(b.description || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 280) || null;
  const id = uid(), at = now();
  await migrate33(env);
  let pv: any = null;
  if (b.photo) {
    if (String(b.photo).length > PHOTO_MAX_DATAURL) throw new HttpError(413, "Foto terlalu besar (maks 260 KB setelah kompresi).");
    try { pv = await verifyPhoto(env, { dataUrl: String(b.photo), attestation: b.photo_attestation || null, originalHead: b.photo_original_head ? String(b.photo_original_head).slice(0, Math.ceil(ORIGINAL_HEAD_MAX * 1.37)) : null, reportPos: { lat, lon }, queuedAt: b.queued_at || null }, (sha) => one(env, "SELECT id, created_at FROM reports WHERE photo_sha256=? LIMIT 1", sha)); }
    catch (e: any) { throw new HttpError(422, e?.message || "Foto tidak valid."); }
  }
  const pub = pv?.status === "flagged_synthetic" ? 0 : 1;
  await run(env, "INSERT INTO reports(id, user_id, lat, lon, type, description, status, sat, confidence, created_at, public_visible, depth_cm, reporter_role, client_id, photo_sha256, photo_auth_score, photo_auth_status, photo_auth_signals_json, report_kind, aid_category, people_count) VALUES (?,?,?,?,?,?, 'pending', 0, 0.3, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, p.user_id, +lat.toFixed(5), +lon.toFixed(5), type, desc, at, pub, depth, p.role, cid,
    pv?.sha256 ?? null, pv?.score ?? null, pv?.status ?? null, pv ? JSON.stringify({ signals: pv.signals, reasons: pv.reasons, width: pv.width, height: pv.height, format: pv.format, bytes: pv.bytes, engine: pv.engine, checked_at: pv.checked_at, source: b.photo_attestation?.source || null }) : null, kind, aidCat, people);
  if (pv) { const dec = decodeDataUrl(String(b.photo)); await run(env, "INSERT OR REPLACE INTO report_photos(report_id, photo_data, mime, sha256, bytes, created_at) VALUES (?,?,?,?,?,?)", id, String(b.photo), dec?.mime || pv.mime, pv.sha256, pv.bytes, at);
    if (pv.status !== "verified_live") await audit3(env, p, "photo." + pv.status, id, { score: pv.score, reasons: pv.reasons }); }
  await run(env, "INSERT INTO report_events(id, report_id, from_status, to_status, actor, actor_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)", uid(), id, null, "pending", p.role === "public" ? "warga" : p.role, p.user_id, b.queued_at ? "dikirim dari antrean offline (" + String(b.queued_at).slice(0, 19) + ")" : null, at);
  await audit3(env, p, kind === "aid" ? "aid.request" : "report.create", id, { type, kind, aid: aidCat, people, lat: +lat.toFixed(3), lon: +lon.toFixed(3), offline: !!b.queued_at });
  const row = await one(env, "SELECT * FROM reports WHERE id=?", id);
  let check: any = null; try { check = await crosscheck(env, ctx, row); } catch {}
  return { ...repV3({ ...row, ai: check ? JSON.stringify(check) : null }), text: desc, status_text: kind === "aid" ? "masuk antrean prioritas petugas" : "menunggu verifikasi" };
}
// ---------- v3.1 proactive AI engine ----------
on("GET", "/api/v2/proactive/feed", async ({ env, url }) => { const st = storeStub(env.STORE); const at = await st.ensureAlarm(); let f = await proactiveFeed(env, url.searchParams.get("since"), at);
  if (!f.latest_run) { await st.runProactive("bootstrap"); f = await proactiveFeed(env, url.searchParams.get("since"), await st.alarmAt()); } return f; });
on("GET", "/api/v2/proactive/status", async ({ env }) => { const st = storeStub(env.STORE); return proactiveStatus(env, await st.ensureAlarm()); });
const runRL = { at: 0 };
on("POST", "/api/v2/proactive/run", async ({ env, p }) => {
  const st = storeStub(env.STORE); const staff = (RANK[p.role] ?? 0) >= RANK.official;
  const last = await one(env, "SELECT started_at FROM proactive_runs ORDER BY started_at DESC LIMIT 1");
  const age = last ? Date.now() - Date.parse(last.started_at) : Infinity;
  if (!staff && age < 10 * 60_000) throw new HttpError(429, "Pemindaian terakhir " + Math.round(age / 60000) + " menit lalu. Pemindaian manual publik dibatasi 1 per 10 menit; mesin tetap berjalan otomatis tiap 15 menit.");
  if (staff && Date.now() - runRL.at < 60_000) throw new HttpError(429, "Tunggu 1 menit antar pemindaian manual.");
  runRL.at = Date.now(); await st.ensureAlarm();
  const r = await st.runProactive(staff ? "manual:" + p.role : "manual:publik");
  if (staff) await audit3(env, p, "proactive.run", r.id || "-", { anomalies: r.anomalies_detected, validated: r.validated_count, emitted: r.notifications_emitted });
  return { ...r, next_run_at: (await st.alarmAt()) ? new Date(await st.alarmAt()).toISOString() : null };
});
on("GET", "/api/v3/hazards", async ({ env, ctx }) => hazards(env, ctx));
on("GET", "/api/v3/briefing", async ({ env, ctx }) => briefing(env, ctx));
on("GET", "/api/v3/reports", async ({ env, p, url }) => { need(p, "volunteer"); await migrate(env); await migrate33(env); await migrate34(env); const st = url.searchParams.get("status");
  // open aid requests first (urgent), then everything by recency
  const rows = await all(env, "SELECT * FROM reports WHERE created_at > ? " + (st ? "AND status=? " : "") + "ORDER BY CASE WHEN report_kind='aid' AND status IN ('pending','field_confirmed','flagged') THEN 0 ELSE 1 END, created_at DESC LIMIT 200", ...(st ? [ago(14 * 24 * H), st] : [ago(14 * 24 * H)]));
  const counts = await all(env, "SELECT status, count(*) n FROM reports GROUP BY status"); const aidOpen = await one(env, "SELECT count(*) n FROM reports WHERE report_kind='aid' AND status IN ('pending','field_confirmed','flagged')"); return { items: rows.map(repV3), counts: Object.fromEntries(counts.map((c: any) => [c.status, c.n])), aid_open: aidOpen?.n || 0 }; });
on("GET", "/api/v3/reports/lookup", async ({ env, url }) => { await migrate(env); await migrate34(env); const ids = (url.searchParams.get("ids") || "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 20); if (!ids.length) return { items: [] };
  const rows = await all(env, "SELECT * FROM reports WHERE id IN (" + ids.map(() => "?").join(",") + ")", ...ids); return { items: rows.map((r: any) => ({ ...repV3(r), lat: +r.lat.toFixed(3), lon: +r.lon.toFixed(3) })) }; });
on("GET", "/api/v3/reports/{id}", async ({ env, p, m }) => { await migrate(env); const r = await one(env, "SELECT * FROM reports WHERE id=?", m[1]); if (!r) throw new HttpError(404, "Laporan tidak ditemukan");
  if (!r.public_visible && (RANK[p.role] ?? 0) < RANK.volunteer) throw new HttpError(404, "Laporan tidak ditemukan"); return { ...repV3(r), timeline: await timeline(env, r.id) }; });
on("POST", "/api/v3/reports/{id}/crosscheck", async ({ env, ctx, p, m }) => { need(p, "volunteer"); const r = await one(env, "SELECT * FROM reports WHERE id=?", m[1]); if (!r) throw new HttpError(404, "Laporan tidak ditemukan");
  const c = await crosscheck(env, ctx, r); await audit3(env, p, "report.crosscheck", r.id, { score: c.score, verdict: c.verdict }); return c; });
on("PATCH", "/api/v3/reports/{id}", async ({ env, p, m, body }) => { need(p, "volunteer"); await migrate(env); return triage(env, p, m[1], await body()); });
on("GET", "/api/v3/audit", async ({ env, p }) => { need(p, "official"); return { items: await auditList(env, 80) }; });
on("GET", "/api/v3/admin/overview", async ({ env, p }) => { need(p, "admin"); await migrate(env);
  const [users, reps, aud, au24] = await Promise.all([all(env, "SELECT role, count(*) n FROM users GROUP BY role"), all(env, "SELECT status, count(*) n FROM reports GROUP BY status"), one(env, "SELECT count(*) n FROM audit_log"), one(env, "SELECT count(*) n FROM audit_log WHERE created_at > ?", ago(24 * H))]);
  return { users: Object.fromEntries(users.map((u: any) => [u.role, u.n])), reports: Object.fromEntries(reps.map((r: any) => [r.status, r.n])), audit_total: aud?.n || 0, audit_24h: au24?.n || 0, ai: aiStatus(env), living: await livingSnapshot(env), roles: ROLE_LABEL }; });


// ---------- v3.6 accounts: Google Sign-In now, SNISHOP satellite SSO when app.snishop.com activates it ----------
let migU = false;
async function migrateUsers(env: Env) {
  if (migU) return; const done = await kvGet(env, "mig:v36users").catch(() => null); if (done) { migU = true; return; }
  for (const s of ["ALTER TABLE users ADD COLUMN email TEXT", "ALTER TABLE users ADD COLUMN name TEXT", "ALTER TABLE users ADD COLUMN picture TEXT", "ALTER TABLE users ADD COLUMN provider TEXT", "ALTER TABLE users ADD COLUMN provider_sub TEXT", "ALTER TABLE users ADD COLUMN last_login_at TEXT", "CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)"]) { try { await run(env, s); } catch {} }
  await kvSet(env, "mig:v36users", { at: now() }); migU = true;
}
const adminEmails = (env: Env) => String(env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const authRate = new Map<string, { n: number; at: number }>();
const SSO_AUTHORIZE = "https://app.snishop.com/sso_satellite", SSO_EXCHANGE = "https://app.snishop.com/api/sso/exchange/", SSO_CALLBACK = "/auth/snishop/callback";
const SSO_REDIRECTS = new Set(["https://mitigaze.id/auth/snishop/callback", "https://www.mitigaze.id/auth/snishop/callback", "https://mitigaze.pages.dev/auth/snishop/callback", "https://mitigaze.snishop.com/auth/snishop/callback", "http://localhost:3000/auth/snishop/callback"]);
on("GET", "/api/v3/auth/sso-status", async ({ env }) => {
  const gid = String(env.GOOGLE_CLIENT_ID || "").trim(), ssoOn = !!String(env.SNISHOP_SSO_SECRET || "").trim();
  return {
    snishop_sso: { enabled: ssoOn, authorize_url: SSO_AUTHORIZE, app: "mitigaze", callback_path: SSO_CALLBACK, pkce: "S256" },
    methods: {
    google: { active: !!gid, client_id: gid || null, note: gid ? "Google Identity Services" : "Menunggu GOOGLE_CLIENT_ID" },
    snishop_sso: { active: ssoOn, url: SSO_AUTHORIZE, provider: "app.snishop.com", note: ssoOn ? "SSO satelit SNISHOP.COM (PKCE S256)" : "Menunggu aktivasi secret SSO" },
    staff_code: { active: !!env.STAFF_CODE, note: "Kode akses petugas / admin" },
    guest: { active: true, note: "Warga tanpa akun" } }, session: { type: "HS256", ttl_days: 7 }, time: now() };
});
const ssoErr = (status: number, error: string, detail: string) => new Response(JSON.stringify({ ok: false, error, detail, message: detail }), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...(status === 429 ? { "Retry-After": "60" } : {}) } });
const ssoRate = new Map<string, { n: number; at: number }>();
on("POST", "/api/v3/auth/snishop/exchange", async ({ env, req, body }) => {
  const ip = req.headers.get("cf-connecting-ip") || "x"; const t = Date.now(); const rl = ssoRate.get(ip);
  if (rl && t - rl.at < 60_000 && rl.n >= 15) return ssoErr(429, "rate_limited", "Terlalu banyak percobaan. Tunggu sebentar.");
  ssoRate.set(ip, rl && t - rl.at < 60_000 ? { n: rl.n + 1, at: rl.at } : { n: 1, at: t });
  if (ssoRate.size > 5000) ssoRate.clear();
  let b: any; try { b = await body(); } catch { b = null; }
  if (!b || typeof b !== "object") return ssoErr(400, "invalid_request", "Permintaan tidak valid.");
  const code = String(b.code || ""), redirect_uri = String(b.redirect_uri || ""), code_verifier = String(b.code_verifier || "");
  if (!/^[0-9a-f]{64}$/i.test(code)) return ssoErr(400, "invalid_request", "Kode login tidak valid.");
  if (!SSO_REDIRECTS.has(redirect_uri)) return ssoErr(400, "invalid_request", "Alamat kembali (redirect_uri) tidak diizinkan.");
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(code_verifier)) return ssoErr(400, "invalid_request", "Verifier PKCE tidak valid.");
  const secret = String(env.SNISHOP_SSO_SECRET || "").trim();
  if (!secret) return ssoErr(503, "sso_not_configured", "Login SNISHOP.COM menunggu aktivasi secret SSO.");
  let up: Response, data: any;
  try {
    up = await fetch(SSO_EXCHANGE, { method: "POST", headers: { Authorization: "Bearer " + secret, "X-Sso-Secret": secret, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ app: "mitigaze", code, redirect_uri, code_verifier }), signal: AbortSignal.timeout(10_000) });
    data = await up.json().catch(() => null);
  } catch { return ssoErr(502, "sso_unreachable", "Server SNISHOP.COM tidak dapat dihubungi. Coba lagi sebentar lagi."); }
  if (!up.ok || !data?.ok || !data.user) {
    const e = String(data?.error || "");
    if (e === "invalid_client" || up.status === 401) return ssoErr(502, "sso_client_rejected", "Konfigurasi SSO MitiGaze ditolak SNISHOP.COM. Hubungi admin.");
    if (e === "not_configured") return ssoErr(503, "sso_not_configured", "SSO SNISHOP.COM belum aktif di app.snishop.com.");
    if (up.status === 400 || e === "invalid_grant") return ssoErr(400, e === "invalid_request" ? "invalid_request" : "invalid_grant", "Kode login kedaluwarsa atau sudah dipakai. Silakan masuk lagi.");
    if (up.status === 429) return ssoErr(429, "rate_limited", "Terlalu banyak percobaan. Tunggu sebentar.");
    if (up.status === 503) return ssoErr(503, "sso_not_configured", "SSO SNISHOP.COM belum aktif di app.snishop.com.");
    return ssoErr(502, "sso_upstream_error", "SNISHOP.COM mengembalikan respons tidak terduga. Coba lagi.");
  }
  if (data.app && data.app !== "mitigaze") return ssoErr(502, "sso_app_mismatch", "Respons SSO bukan untuk MitiGaze.");
  const su = data.user, sub = String(su.id ?? "").slice(0, 64);
  if (!sub) return ssoErr(502, "sso_upstream_error", "Profil SNISHOP.COM tidak lengkap.");
  await migrateUsers(env);
  const email = /^[^@s]+@[^@s]+.[^@s]+$/.test(String(su.email || "")) ? String(su.email).toLowerCase().slice(0, 200) : null;
  const name = String(su.username || (email ? email.split("@")[0] : "Pengguna SNISHOP")).replace(/<[^>]*>/g, "").slice(0, 80);
  const sr = String(su.role || "").toLowerCase();
  let role = sr === "owner" ? "owner" : sr === "admin" ? "admin" : ["petugas", "staff", "official"].includes(sr) ? "official" : "citizen";
  if (email && role === "citizen" && adminEmails(env).includes(email)) role = "admin";
  let u = await one(env, "SELECT id, role FROM users WHERE (provider='snishop_sso' AND provider_sub=?)" + (email ? " OR email=?" : "") + " ORDER BY CASE WHEN provider='snishop_sso' THEN 0 ELSE 1 END LIMIT 1", ...(email ? [sub, email] : [sub]));
  if (u && role === "citizen" && u.role === "volunteer") role = "volunteer";
  if (!u) { u = { id: uid() }; await run(env, "INSERT INTO users(id, role, display_name, email_hash, created_at, email, name, picture, provider, provider_sub, last_login_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", u.id, role, name, email ? await sha(email) : null, now(), email, name, null, "snishop_sso", sub, now()); }
  else await run(env, "UPDATE users SET role=?, display_name=?, name=?, email=COALESCE(?, email), provider='snishop_sso', provider_sub=?, last_login_at=? WHERE id=?", role, name, name, email, sub, now(), u.id);
  await audit3(env, { user_id: u.id, role }, "auth.login.snishop_sso", role, { snishop_role: sr || null, email_domain: email ? email.split("@")[1] : null });
  const access_token = await sign(env, { sub: u.id, role, amr: "snishop_sso" });
  return { ok: true, access_token, token_type: "bearer", expires_in: 7 * 86400, role, role_label: ROLE_LABEL[role], display_name: name, email, provider: "snishop_sso",
    user: { id: u.id, display_name: name, email, role, role_label: ROLE_LABEL[role], provider: "snishop_sso", snishop_user_id: sub } };
});
on("POST", "/api/v3/auth/google", async ({ env, req, body }) => {
  const gid = String(env.GOOGLE_CLIENT_ID || "").trim();
  if (!gid) throw new HttpError(503, "Masuk dengan Google belum diaktifkan (GOOGLE_CLIENT_ID belum diset).");
  const ip = req.headers.get("cf-connecting-ip") || "x"; const rl = authRate.get(ip); const t = Date.now();
  if (rl && t - rl.at < 60_000 && rl.n >= 12) throw new HttpError(429, "Terlalu banyak percobaan. Tunggu sebentar.");
  authRate.set(ip, rl && t - rl.at < 60_000 ? { n: rl.n + 1, at: rl.at } : { n: 1, at: t });
  const b = await body(); const cred = String(b.credential || "");
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cred) || cred.length > 4096) throw new HttpError(422, "Kredensial Google tidak valid.");
  let info: any;
  try { const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(cred), { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error("tokeninfo " + r.status); info = await r.json(); }
  catch { throw new HttpError(401, "Token Google ditolak atau kedaluwarsa. Coba masuk lagi."); }
  if (info.aud !== gid) throw new HttpError(401, "Token Google bukan untuk aplikasi ini.");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(info.iss)) throw new HttpError(401, "Penerbit token tidak dikenal.");
  if (String(info.email_verified) !== "true" || !info.email) throw new HttpError(401, "Email Google belum terverifikasi.");
  if (Number(info.exp) * 1000 < Date.now()) throw new HttpError(401, "Token Google kedaluwarsa.");
  await migrateUsers(env);
  const email = String(info.email).toLowerCase(), name = String(info.name || email.split("@")[0]).replace(/<[^>]*>/g, "").slice(0, 80);
  const picture = /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com\//i.test(String(info.picture || "")) ? String(info.picture).slice(0, 500) : null;
  const isAdmin = adminEmails(env).includes(email);
  let u = await one(env, "SELECT id, role FROM users WHERE email=? OR (provider='google' AND provider_sub=?) LIMIT 1", email, String(info.sub));
  const role = isAdmin ? "admin" : u && ["citizen", "volunteer"].includes(u.role) ? u.role : "citizen";
  if (!u) { u = { id: uid() }; await run(env, "INSERT INTO users(id, role, display_name, email_hash, created_at, email, name, picture, provider, provider_sub, last_login_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", u.id, role, name, await sha(email), now(), email, name, picture, "google", String(info.sub), now()); }
  else await run(env, "UPDATE users SET role=?, display_name=?, name=?, picture=?, provider='google', provider_sub=?, last_login_at=? WHERE id=?", role, name, name, picture, String(info.sub), now(), u.id);
  await audit3(env, { user_id: u.id, role }, "auth.login.google", role, { email_domain: email.split("@")[1] });
  return { access_token: await sign(env, { sub: u.id, role, amr: "google" }), token_type: "bearer", role, role_label: ROLE_LABEL[role], display_name: name, picture, email, provider: "google" };
});

// ---------- v3.5 external integration (public, read-only, CORS *) ----------
const PUBLIC_API = new Set(["/api/v4/rivers", "/api/v4/hydro-fusion", "/api/v3/export/geojson", "/api/v3/proactive/advisories", "/api/v2/risk", "/health/deep", "/api/v1/ai/probe"]);
const r3 = (n: number) => Math.round(n * 1000) / 1000;
on("GET", "/api/v3/export/geojson", async ({ env, ctx }) => {
  await migrate(env); await migrate33(env); await migrate34(env);
  const [reps, feed, hz] = await Promise.all([
    all(env, "SELECT id, lat, lon, type, status, report_kind, aid_category, people_count, depth_cm, photo_auth_status, created_at FROM reports WHERE public_visible=1 AND status IN ('verified','field_confirmed','resolved') AND created_at > ? ORDER BY created_at DESC LIMIT 300", ago(14 * 24 * H)),
    proactiveFeed(env, null, null).catch(() => null),
    hazards(env, ctx).catch(() => null) as Promise<any>,
  ]);
  const features: any[] = [];
  for (const r of reps) features.push({ type: "Feature", id: "report-" + r.id, geometry: { type: "Point", coordinates: [r3(r.lon), r3(r.lat)] },
    properties: { kind: "citizen_report", report_kind: r.report_kind || "hazard", type: r.type, aid_category: r.aid_category || null, people_count: r.people_count ?? null, depth_cm: r.depth_cm ?? null, status: r.status, photo_authenticity: r.photo_auth_status || null, created_at: r.created_at, precision_m: 100, source: "MitiGaze · laporan warga terverifikasi" } });
  for (const a of feed?.advisories || []) if (Number.isFinite(a.lat) && Number.isFinite(a.lon)) features.push({ type: "Feature", id: "advisory-" + a.id, geometry: { type: "Point", coordinates: [r3(a.lon), r3(a.lat)] },
    properties: { kind: "proactive_advisory", region: a.region_name, province: a.province, severity: a.severity, severity_label: a.severity_label, status: a.status, confidence_score: a.confidence_score, headline: a.headline, preventive_action: a.preventive_action, corroboration: a.corroboration, evidence_sources: (a.evidence_sources || []).map((e: any) => (typeof e === "string" ? e : e?.source || e?.name || e?.label)).filter(Boolean), updated_at: a.updated_at, source: "MitiGaze · AI proaktif" } });
  for (const a of hz?.active || []) features.push({ type: "Feature", id: "area-" + a.key, geometry: { type: "Point", coordinates: [r3(a.lon), r3(a.lat)] },
    properties: { kind: "risk_area", name: a.name, level: a.level, label: a.label, score: a.score, trend: a.trend, since: a.since, rain_next24_mm: a.rain_next24_mm, river_pct: a.river_pct, reports_48h: a.reports_48h, why: a.why, source: a.source } });
  const body = { type: "FeatureCollection", name: "mitigaze-live", generated_at: now(),
    counts: { citizen_report: reps.length, proactive_advisory: feed?.advisories?.length || 0, risk_area: hz?.active?.length || 0 },
    attribution: "MitiGaze oleh SNISHOP.COM (PT SNISHOP Network Indonesia). Data: BMKG, Open-Meteo, GloFAS, PetaBencana.id, Copernicus Sentinel, laporan warga.",
    disclaimer: "Bukan pengganti peringatan resmi BMKG/BNPB/BPBD. Koordinat laporan dibulatkan ±100 m.", features };
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/geo+json; charset=utf-8", "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300", "X-Content-Type-Options": "nosniff" } });
});
on("GET", "/api/v3/proactive/advisories", async ({ env }) => { const f = await proactiveFeed(env, null, null);
  return { generated_at: f.generated_at, engine: f.engine, count: f.advisories.length, advisories: f.advisories.map((a: any) => ({ id: a.id, region: a.region_name, province: a.province, lat: r3(a.lat), lon: r3(a.lon), severity: a.severity, severity_label: a.severity_label, status: a.status, confidence_score: a.confidence_score, headline: a.headline, preventive_action: a.preventive_action, corroboration: a.corroboration, evidence_sources: a.evidence_sources, updated_at: a.updated_at })) }; });
on("GET", "/api/v2/risk", async ({ env, ctx, url }) => { const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new HttpError(422, "Parameter lat dan lon wajib, contoh ?lat=-6.2&lon=106.8");
  const pt: any = await pointV2(env, ctx, lat, lon); return { location: pt.location, risk: pt.risk, weather: pt.weather ?? null, river: pt.river ?? null, ai: pt.ai ? { headline: pt.ai.headline, actions: pt.ai.actions, mode: pt.ai.mode } : null, generated_at: now() }; });
// ---------- v4.0 Hydro-Fusion Engine (public, read-only, CORS *) ----------
on("GET", "/api/v4/rivers", async ({ env, ctx, url }) => riversV4(env, ctx, url.searchParams.get("bbox")));
on("GET", "/api/v4/hydro-fusion", async ({ env, ctx, url }) => {
  const d = await hydroFusion(env, ctx, Number(url.searchParams.get("lat")), Number(url.searchParams.get("lon")));
  return new Response(JSON.stringify(d), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=120, s-maxage=600, stale-while-revalidate=1800" } });
});
const probeCache = { at: 0, v: null as any };
on("GET", "/api/v1/ai/probe", async ({ env }) => {
  if (probeCache.v && Date.now() - probeCache.at < 60_000) return { ...probeCache.v, cached: true };
  const cfg = aiCfg(env); let target: URL; try { target = new URL(cfg.url); } catch { target = new URL(SNISHOP_GATEWAY_URL); }
  const modelsUrl = target.origin + target.pathname.replace(/\/chat\/completions\/?$/, "") + "/models";
  const t0 = Date.now(); let v: any;
  try { const r = await fetch(modelsUrl, { method: "GET", signal: AbortSignal.timeout(6000), redirect: "manual", headers: { Accept: "application/json" } });
    let code: string | null = null; try { const j: any = await r.json(); code = j?.error?.code || j?.error?.type || j?.code || null; } catch {}
    v = { host: target.host, reachable: true, http_status: r.status, error_code: code, gateway_alive: r.status === 401 || r.status === 200, server: r.headers.get("server") || null }; }
  catch (e: any) { v = { host: target.host, reachable: false, http_status: null, error: String(e?.message || e).slice(0, 120) }; }
  if (cfg.key) { try { const r = await fetch(modelsUrl, { method: "GET", signal: AbortSignal.timeout(6000), headers: { Accept: "application/json", Authorization: "Bearer " + cfg.key, "X-Snishop-Key": cfg.key, "X-Client-App": "mitigaze" } });
      let j: any = null; try { j = await r.json(); } catch {}
      v.licensed = { http_status: r.status, ok: r.ok, error_code: r.ok ? null : (j?.error?.code || j?.error?.type || null), models: Array.isArray(j?.data) ? j.data.map((m: any) => String(m?.id || "")).filter(Boolean).slice(0, 8) : [] }; }
    catch (e: any) { v.licensed = { http_status: null, ok: false, error_code: String(e?.message || e).slice(0, 80) }; } }
  v = { ...v, latency_ms: Date.now() - t0, configured: cfg.key_source !== null, key_source: cfg.key_source, enabled: cfg.enabled, mode: aiStatus(env).mode, checked_at: now(), note: "Probe dari jaringan Cloudflare: /models tanpa kredensial lalu dengan kunci lisensi (kunci tidak pernah ditampilkan). Tidak mengirim data warga." };
  probeCache.at = Date.now(); probeCache.v = v; return v;
});


// ---------- fetch / CORS / errors ----------
function corsHeaders(env: Env, req: Request): Record<string, string> {
  const o = req.headers.get("origin") || ""; const list = (env.CORS_ORIGINS || "").split(",").map((s) => s.trim());
  const okO = list.includes(o) || /^https:\/\/([a-z0-9-]+\.)?mitigaze\.pages\.dev$/.test(o);
  if (!okO && PUBLIC_API.has(new URL(req.url).pathname)) return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,HEAD,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,X-Request-ID,X-Correlation-ID", "Access-Control-Expose-Headers": "X-Correlation-ID" };
  return okO ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Credentials": "true", "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,X-Request-ID,X-Correlation-ID", "Access-Control-Expose-Headers": "X-Correlation-ID", "Vary": "Origin" } : { "Vary": "Origin" };
}
// SNIJaga baseline security headers on every API response
const SEC: Record<string, string> = { "Strict-Transport-Security": "max-age=63072000; includeSubDomains", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin", "Cross-Origin-Resource-Policy": "cross-origin", "Permissions-Policy": "camera=(), geolocation=(), microphone=()" };
function respond(env: Env, req: Request, data: unknown, status = 200, extra: Record<string, string> = {}) {
  const cid = req.headers.get("x-correlation-id") || req.headers.get("x-request-id") || crypto.randomUUID().slice(0, 16);
  return new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Correlation-ID": cid, "X-Request-ID": cid, ...SEC, ...corsHeaders(env, req), ...extra } });
}


// ---------- v4.3 request budget: edge response cache + 2 km grid + no-store guard ----------
type Pol = { maxAge: number; sMax: number; swr?: number; snap?: boolean; anyHeader?: boolean };
const EDGE_RULES: [RegExp, Pol][] = [
  [/^\/api\/v1\/living\/status$/, { maxAge: 120, sMax: 180, swr: 300 }],
  [/^\/api\/v1\/alerts$/, { maxAge: 120, sMax: 180, swr: 300 }],
  [/^\/api\/v2\/(quakes|earthquakes|floods)$/, { maxAge: 120, sMax: 180, swr: 300 }],
  [/^\/api\/v2\/sentinel$/, { maxAge: 300, sMax: 600, swr: 900 }],
  [/^\/api\/v2\/(point|risk)$/, { maxAge: 180, sMax: 300, swr: 600, snap: true }],
  [/^\/api\/v4\/hydro-fusion$/, { maxAge: 180, sMax: 300, swr: 600, snap: true }],
  [/^\/api\/v3\/export\/geojson$/, { maxAge: 120, sMax: 180 }],
  [/^\/api\/v3\/auth\/sso-status$/, { maxAge: 600, sMax: 900 }],
  [/^\/api\/v3\/(hazards|briefing)$/, { maxAge: 120, sMax: 180, swr: 300 }],
  [/^\/api\/v2\/proactive\/(feed|status)$/, { maxAge: 60, sMax: 90, swr: 180 }],
  [/^\/api\/v4\/status$/, { maxAge: 60, sMax: 90, swr: 180 }],
  [/^\/api\/v2\/search$/, { maxAge: 3600, sMax: 86400, swr: 86400 }],
];
const edgePolicy = (path: string): Pol | null => { for (const [re, p] of EDGE_RULES) if (re.test(path)) return p; return null; };
/** ~2 km grid: 0.02° steps (same function as the web client's snapCoord). */
const snapC = (n: number, step = 0.02) => Number((Math.round(n / step) * step).toFixed(2));
// Strictly private / mutation / officer paths: never cacheable by browser, CDN or proxies.
const NO_STORE = /^\/(api\/v1\/(auth|reports|locations|official|admin)|api\/v1\/alerts\/(subscribe|family|push-subscription)|api\/v2\/photo|api\/v2\/reports\/[^/]+\/photo|api\/v3\/(auth\/(me|snishop|google)|reports|audit|admin))(\/|$)/;
function finalize(res: Response, path: string): Response {
  if (!NO_STORE.test(path) && !(res.status >= 400)) return res;
  const hd = new Headers(res.headers); hd.set("Cache-Control", "no-store"); return new Response(res.body, { status: res.status, statusText: res.statusText, headers: hd });
}
type Ent = { status: number; ct: string; body: string; at: number; retry?: string; ok: boolean };
const edgeMem = new Map<string, Ent>(); const edgeFlight = new Map<string, Promise<Ent>>();
const EDGE_ORIGIN = "https://mitigaze-api.snishop.workers.dev/__edge";
function edgeOut(env: Env, req: Request, pol: Pol, e: Ent, state: string, layer: string, grid?: string): Response {
  const cc = "public, max-age=" + pol.maxAge + ", s-maxage=" + pol.sMax + (pol.swr ? ", stale-while-revalidate=" + pol.swr : "");
  const cid = req.headers.get("x-correlation-id") || req.headers.get("x-request-id") || crypto.randomUUID().slice(0, 16);
  const cors = corsHeaders(env, req);
  const hd: Record<string, string> = { "Content-Type": e.ct, "Cache-Control": e.ok ? cc : "no-store", "X-Correlation-ID": cid, "X-Request-ID": cid, "X-MitiGaze-Cache": e.ok ? state : "BYPASS", "X-MitiGaze-Cache-Layer": layer, "Age": String(Math.max(0, Math.floor((Date.now() - e.at) / 1000))), "Vary": "Origin", ...SEC, ...cors };
  if (grid) hd["X-MitiGaze-Grid"] = grid;
  if (e.retry) hd["Retry-After"] = e.retry;
  hd["Access-Control-Expose-Headers"] = [(cors["Access-Control-Expose-Headers"] || "X-Correlation-ID"), "X-MitiGaze-Cache", "X-MitiGaze-Cache-Layer", "X-MitiGaze-Grid", "Age", "Cache-Control"].join(", ");
  return new Response(e.body, { status: e.status, headers: hd });
}
async function edgeCached(req: Request, env: Env, ctx: ExecutionContext, url: URL, pol: Pol): Promise<Response> {
  const u = new URL(url.toString()); let grid: string | undefined;
  if (pol.snap && u.searchParams.get("lat") && u.searchParams.get("lon")) {
    const la = Number(u.searchParams.get("lat")), lo = Number(u.searchParams.get("lon"));
    if (Number.isFinite(la) && Number.isFinite(lo)) { u.searchParams.set("lat", snapC(la).toFixed(2)); u.searchParams.set("lon", snapC(lo).toFixed(2)); grid = "0.02deg"; }
  }
  u.searchParams.sort(); const key = u.pathname + u.search, ttl = pol.sMax * 1000, swr = (pol.swr || 0) * 1000;
  const refresh = (): Promise<Ent> => {
    let f = edgeFlight.get(key); if (f) return f;
    f = (async () => {
      try {
        const r = await handle(new Request(u.toString(), req), env, ctx, u);
        const body = await r.text(); const ct = r.headers.get("content-type") || "application/json; charset=utf-8";
        const ok = r.status === 200 && !/"delayed":\s*true/.test(body.slice(0, 4000)) && body.length < 1_500_000;
        const e: Ent = { status: r.status, ct, body, at: Date.now(), retry: r.headers.get("retry-after") || undefined, ok: r.status === 200 && ok };
        if (e.ok) {
          if (edgeMem.size >= 250) { const old = edgeMem.keys().next().value; if (old) edgeMem.delete(old); }
          edgeMem.delete(key); edgeMem.set(key, e);
          try { ctx.waitUntil(caches.default.put(new Request(EDGE_ORIGIN + key), new Response(body, { headers: { "Content-Type": ct, "Cache-Control": "public, max-age=" + pol.sMax, "X-Mg-At": String(e.at) } }))); } catch { /* cache API unavailable */ }
        }
        return e;
      } finally { edgeFlight.delete(key); }
    })();
    edgeFlight.set(key, f); return f;
  };
  const m = edgeMem.get(key);
  if (m) { const age = Date.now() - m.at; if (age < ttl) return edgeOut(env, req, pol, m, "HIT", "isolate-memory", grid); if (age < ttl + swr) { ctx.waitUntil(refresh().catch(() => undefined)); return edgeOut(env, req, pol, m, "STALE", "isolate-memory", grid); } }
  try {
    const c = await caches.default.match(new Request(EDGE_ORIGIN + key));
    if (c) { const body = await c.text(); const e: Ent = { status: 200, ct: c.headers.get("content-type") || "application/json; charset=utf-8", body, at: Number(c.headers.get("x-mg-at")) || Date.now(), ok: true }; edgeMem.set(key, e); return edgeOut(env, req, pol, e, "HIT", "cloudflare-edge", grid); }
  } catch { /* cache API unavailable (e.g. workers.dev) → fall through */ }
  const e = await refresh();
  return edgeOut(env, req, pol, e, "MISS", "origin", grid);
}

async function handle(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
    const isHead = req.method === "HEAD";
    for (const [method, re, h] of routes) {
      if (method !== (isHead ? "GET" : req.method)) continue;
      const m = url.pathname.match(re); if (!m) continue;
      try {
        const p = await principal(env, req);
        let cached: any; const body = async () => (cached ??= await req.json().catch(() => ({})));
        const data = await h({ ctx, env, req, url, p, m, body });
        if (data instanceof Response) { const hd = new Headers(data.headers); for (const [k, v] of Object.entries({ ...SEC, ...corsHeaders(env, req) })) hd.set(k, v); return new Response(data.body, { status: data.status, headers: hd }); }
        if (Date.now() - lastLoop > 15 * 60_000) { lastLoop = Date.now(); ctx.waitUntil(livingLoop(env).catch(() => undefined)); }
        const v2get = req.method === "GET" && url.pathname.startsWith("/api/v2/") && !url.pathname.startsWith("/api/v2/proactive");
        return respond(env, req, data, req.method === "POST" && /reports$|family$|locations$|override$/.test(url.pathname) ? 201 : 200, v2get ? { "Cache-Control": url.pathname.endsWith("/reports") ? "no-store" : "public, max-age=20, stale-while-revalidate=120" } : {});
      } catch (e: any) {
        if (e instanceof HttpError) return respond(env, req, { detail: ERR[e.status] && e.status === 500 ? ERR[500] : e.message, message: e.message }, e.status, e.status === 429 ? { "Retry-After": "60" } : {});
        console.error("unhandled", url.pathname, String(e?.message || e).slice(0, 200));
        return respond(env, req, { detail: ERR[500], message: ERR[500] }, 500);
      }
    }
    return respond(env, req, { detail: "Tidak ditemukan", message: "Tidak ditemukan" }, 404);
}

let lastLoop = 0, bootAt = 0, alarmChecked = false;
export default {
  async fetch(req: Request, env0: Env, ctx: ExecutionContext) {
    const env: Env = { ...env0, DB: shim(env0.STORE) };
    if (!bootAt) bootAt = Date.now();
    if (!alarmChecked) { alarmChecked = true; ctx.waitUntil(storeStub(env0.STORE).ensureAlarm().catch(() => { alarmChecked = false; })); }
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return respond(env, req, null, 204);
    const sj = url.pathname.match(/^\/\.well-known\/snijaga-([0-9a-f]{32})\.txt$/);
    if (sj || url.pathname.startsWith("/.well-known/snijaga-")) {
      const tok = String(env.SNIJAGA_VERIFY_TOKEN || "").trim().toLowerCase();
      const okTok = !!sj && /^[0-9a-f]{32}$/.test(tok) && sj[1] === tok;
      return new Response(okTok ? tok : "Not found", { status: okTok ? 200 : 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": okTok ? "public, max-age=300" : "no-store", ...SEC } });
    }
    if (url.pathname === "/") return respond(env, req, { service: "MitiGaze edge API", docs: "/health/deep", contract: "/api/v1/*" });
    if (req.method === "GET") { const pol = edgePolicy(url.pathname); if (pol) return edgeCached(req, env, ctx, url, pol); }
    return finalize(await handle(req, env, ctx, url), url.pathname);
  },
  async scheduled(_e: ScheduledEvent, env0: Env, ctx: ExecutionContext) { ctx.waitUntil(livingLoop({ ...env0, DB: shim(env0.STORE) })); },
};
