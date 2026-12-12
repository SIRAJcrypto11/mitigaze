// MitiGaze v4.0 — Hydro-Fusion Engine (pre-flood, upstream→downstream). 100% live upstream data:
// OpenStreetMap Overpass (hydrography), Open-Meteo Elevation / Forecast (rain + soil moisture), GloFAS (Open-Meteo Flood API).
// No synthetic values: when a source is down the field is null and listed in data_gaps.
import { Env, fetchJson, aiCfg, aiQuota, markQuota, aiStats, sanitize, now, HttpError } from "./core";
import { cached } from "./live";

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const r1 = (n: number) => Math.round(n * 10) / 10;
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const UA = { "User-Agent": "MitiGaze/0.4 (+https://mitigaze.pages.dev; disaster early warning)", "Content-Type": "application/x-www-form-urlencoded" };

// ---------------- rivers (OSM hydrography) ----------------
const riverMem = new Map<string, { at: number; v: any }>();
async function overpass(q: string): Promise<{ els: any[]; host: string }> {
  // Race the main instance and public mirrors: overpass-api.de often queues requests for 20+ s and some mirrors return XML error pages.
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 22000);
  try {
    return await Promise.any(OVERPASS.map(async (u) => {
      const r = await fetch(u, { method: "POST", headers: UA, body: "data=" + encodeURIComponent(q), signal: ctrl.signal });
      if (!r.ok) throw new Error(new URL(u).host + " " + r.status);
      const txt = await r.text(); if (!txt.trimStart().startsWith("{")) throw new Error(new URL(u).host + " non_json");
      const j: any = JSON.parse(txt);
      if (!Array.isArray(j?.elements)) throw new Error("overpass_bad");
      if (j.remark && /runtime error|timed out/i.test(j.remark) && !j.elements.length) throw new Error("overpass_timeout");
      return { els: j.elements, host: new URL(u).host };
    }));
  } catch (e: any) { throw new Error("overpass_busy: " + (e?.errors || [e]).map((x: any) => String(x?.message || x).slice(0, 40)).join(" | ")); }
  finally { clearTimeout(timer); ctrl.abort(); }
}
function toFeatures(els: any[]) {
  const out: any[] = [];
  for (const w of els) {
    if (w.type !== "way" || !Array.isArray(w.geometry) || w.geometry.length < 2) continue;
    const t = w.tags || {}; const wd = parseFloat(String(t.width || "").replace(",", "."));
    out.push({ type: "Feature", id: w.id, geometry: { type: "LineString", coordinates: w.geometry.map((g: any) => [r5(g.lon), r5(g.lat)]) },
      properties: { osm_id: w.id, name: t.name || t["name:id"] || null, waterway: t.waterway || null, width_m: Number.isFinite(wd) ? wd : null } });
  }
  return out;
}
export function parseBbox(s: string | null) {
  const p = String(s || "").split(",").map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isFinite(x))) throw new HttpError(422, "Parameter bbox wajib: south,west,north,east");
  let [so, we, no, ea] = p; if (so > no) [so, no] = [no, so]; if (we > ea) [we, ea] = [ea, we];
  const MAX = 0.35, cy = (so + no) / 2, cx = (we + ea) / 2;
  const hy = Math.min((no - so) / 2, MAX / 2), hx = Math.min((ea - we) / 2, MAX / 2);
  const f = (x: number) => Math.round(x * 100) / 100;
  const b = [f(clamp(cy - hy, -90, 90)), f(clamp(cx - hx, -180, 180)), f(clamp(cy + hy, -90, 90)), f(clamp(cx + hx, -180, 180))];
  if (b[0] === b[2]) b[2] = f(b[2] + 0.01); if (b[1] === b[3]) b[3] = f(b[3] + 0.01);
  return { bbox: b, clamped: no - so > MAX + 0.001 || ea - we > MAX + 0.001 };
}
export async function riversV4(env: Env, ctx: ExecutionContext, bboxParam: string | null): Promise<Response> {
  const { bbox, clamped } = parseBbox(bboxParam); const key = bbox.join(",");
  const headers = { "Content-Type": "application/geo+json; charset=utf-8" };
  const ok = (v: any, cache: string) => new Response(JSON.stringify({ ...v, clamped, cache }), { status: 200, headers: { ...headers, "Cache-Control": "public, max-age=3600, s-maxage=43200, stale-while-revalidate=86400" } });
  const m = riverMem.get(key);
  if (m && Date.now() - m.at < 12 * 3600_000) return ok(m.v, "mem");
  const cacheReq = new Request("https://mitigaze-api.snishop.workers.dev/__cache/v4/rivers/" + key);
  try { const c = await caches.default.match(cacheReq); if (c) { const v = await c.json(); riverMem.set(key, { at: Date.now(), v }); return ok(v, "edge"); } } catch {}
  try {
    const hit = await cached(env, ctx, "rivers:" + key, 12 * 3600_000, 7 * 86400_000, async () => {
      const [s, w, n, e] = bbox;
      let r = await overpass("[out:json][timeout:15];(way[\"waterway\"~\"^(river|canal)$\"](" + s + "," + w + "," + n + "," + e + "););out body geom qt 180;");
      let features = toFeatures(r.els), level = "river_canal";
      if (!features.length) { r = await overpass("[out:json][timeout:15];(way[\"waterway\"=\"stream\"](" + s + "," + w + "," + n + "," + e + "););out body geom qt 180;"); features = toFeatures(r.els); level = "stream"; }
      return { type: "FeatureCollection", features, bbox: [w, s, e, n], query_bbox: { south: s, west: w, north: n, east: e }, waterway_level: level, count: features.length,
        source: r.host === "overpass-api.de" ? "overpass" : "overpass_mirror", source_host: r.host, fetched_at: now(), attribution: "© OpenStreetMap contributors (ODbL) · Overpass API" };
    });
    riverMem.set(key, { at: hit.at, v: hit.data });
    try { ctx.waitUntil(caches.default.put(cacheReq, new Response(JSON.stringify(hit.data), { headers: { ...headers, "Cache-Control": "public, max-age=43200" } }))); } catch {}
    return ok(hit.data, hit.cache);
  } catch (e: any) {
    return new Response(JSON.stringify({ type: "FeatureCollection", features: [], source: "overpass_busy", bbox: [bbox[1], bbox[0], bbox[3], bbox[2]], clamped, count: 0, error: String(e?.message || e).slice(0, 80), fetched_at: now() }), { status: 200, headers: { ...headers, "Cache-Control": "no-store" } });
  }
}

// ---------------- hydro-fusion ----------------
const DIRS: [string, number, number][] = [["Utara", 1, 0], ["Timur", 0, 1], ["Selatan", -1, 0], ["Barat", 0, -1]];
const OFFSET_KM = 14;
const DAY = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"], MON = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
// "2026-12-12T14:00" (already WIB) -> "Sab 12 Des 14:00 WIB"
function labelWib(t: string) { const d = new Date(t.slice(0, 10) + "T00:00:00Z"); return DAY[d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()] + " " + t.slice(11, 16) + " WIB"; }
const wibHourNow = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 13) + ":00";
const sum = (a: (number | null)[], i0: number, i1: number) => { let s = 0; for (let i = Math.max(0, i0); i < Math.min(a.length, i1); i++) s += a[i] || 0; return s; };
const STATUS = (s: number) => (s >= 70 ? "Awas" : s >= 50 ? "Siaga" : s >= 30 ? "Waspada" : "Aman");
const STATUS_KEY: Record<string, string> = { Aman: "normal", Waspada: "waspada", Siaga: "siaga", Awas: "bahaya" };

function soilNorm(sm: number | null) { return sm == null ? null : clamp((sm - 0.05) / (0.45 - 0.05)); }

export async function hydroFusion(env: Env, ctx: ExecutionContext, latIn: number, lonIn: number) {
  if (!Number.isFinite(latIn) || !Number.isFinite(lonIn) || Math.abs(latIn) > 90 || Math.abs(lonIn) > 180) throw new HttpError(422, "Parameter lat dan lon wajib, contoh ?lat=-3.766&lon=102.313");
  // v4.3: snap to the shared 0.02° (~2 km) grid so nearby users / small pans share one DO+edge cache entry (mirrors web snapCoord)
  const snap = (n: number) => Number((Math.round(n / 0.02) * 0.02).toFixed(2)); const lat = snap(latIn), lon = snap(lonIn), key = lat.toFixed(2) + "," + lon.toFixed(2);
  const hit = await cached(env, ctx, "hydro4b:" + key, 15 * 60_000, 3 * 3600_000, () => computeFusion(env, lat, lon));
  return { ...hit.data, cache: hit.cache, ...(hit.delayed ? { delayed: true } : {}) };
}

async function computeFusion(env: Env, lat: number, lon: number) {
  const t0 = Date.now(); const gaps: string[] = [];
  // Step A: upslope catchment point from ONE batched elevation call (5 points)
  const dLat = OFFSET_KM / 111.32, dLon = OFFSET_KM / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const pts = [[lat, lon], ...DIRS.map(([, a, b]) => [+(lat + a * dLat).toFixed(4), +(lon + b * dLon).toFixed(4)])];
  let up = { lat: pts[2][0], lon: pts[2][1], dir: "Timur", elevation_m: null as number | null }, localElev: number | null = null, elevAll: (number | null)[] = [];
  try {
    const E = await fetchJson("open_meteo", "https://api.open-meteo.com/v1/elevation?latitude=" + pts.map((p) => p[0]).join(",") + "&longitude=" + pts.map((p) => p[1]).join(","), {}, 6000);
    elevAll = (E.elevation || []).map((x: any) => (Number.isFinite(x) ? Number(x) : null)); localElev = elevAll[0];
    let bi = -1; for (let i = 1; i < 5; i++) if (elevAll[i] != null && (bi < 0 || (elevAll[i] as number) > (elevAll[bi] as number))) bi = i;
    if (bi > 0) up = { lat: pts[bi][0], lon: pts[bi][1], dir: DIRS[bi - 1][0], elevation_m: elevAll[bi] };
  } catch { gaps.push("elevation"); }
  const drop = localElev != null && up.elevation_m != null ? Math.max(0, up.elevation_m - localElev) : null;

  // Step B: live hydro-met data in parallel
  const [L, U, G] = await Promise.allSettled([
    fetchJson("open_meteo", "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon + "&hourly=precipitation,soil_moisture_0_to_7cm,soil_moisture_7_to_28cm&past_days=7&forecast_days=3&timezone=Asia%2FJakarta", {}, 8000),
    fetchJson("open_meteo", "https://api.open-meteo.com/v1/forecast?latitude=" + up.lat + "&longitude=" + up.lon + "&hourly=precipitation&past_days=3&forecast_days=3&timezone=Asia%2FJakarta", {}, 8000),
    fetchJson("glofas", "https://flood-api.open-meteo.com/v1/flood?latitude=" + lat + "&longitude=" + lon + "&daily=river_discharge&past_days=7&forecast_days=7", {}, 9000),
  ]);
  if (L.status !== "fulfilled" || !L.value?.hourly?.time?.length) throw new Error("open_meteo_local_unavailable");
  const lh = L.value.hourly, lt: string[] = lh.time, lp: (number | null)[] = lh.precipitation || [];
  const nowH = wibHourNow(); let li = lt.indexOf(nowH); if (li < 0) { li = 0; for (let i = 0; i < lt.length; i++) if (lt[i] <= nowH) li = i; }
  // upstream aligned to the local hourly clock by timestamp
  let upP: (number | null)[] | null = null;
  if (U.status === "fulfilled" && U.value?.hourly?.time) { const m = new Map<string, number | null>(); U.value.hourly.time.forEach((t: string, i: number) => m.set(t, U.value.hourly.precipitation?.[i] ?? null)); upP = lt.map((t) => (m.has(t) ? m.get(t)! : null)); } else gaps.push("upstream_rain");

  const local_rain_24h_mm = r1(sum(lp, li - 23, li + 1)), local_rain_7d_mm = r1(sum(lp, li - 167, li + 1));
  const upstream_rain_24h_mm = upP ? r1(sum(upP, li - 23, li + 1)) : null;
  const upstream_rain_next_48h_mm = upP ? r1(sum(upP, li + 1, li + 49)) : null;
  let upstream_peak_mmh: number | null = null; if (upP) { upstream_peak_mmh = 0; for (let i = li + 1; i < Math.min(upP.length, li + 49); i++) upstream_peak_mmh = Math.max(upstream_peak_mmh, upP[i] || 0); upstream_peak_mmh = r1(upstream_peak_mmh); }

  // soil moisture (latest real hourly value at/before now)
  const s0: (number | null)[] = lh.soil_moisture_0_to_7cm || [], s1: (number | null)[] = lh.soil_moisture_7_to_28cm || [];
  const at = (a: (number | null)[], i: number) => { for (let k = Math.min(i, a.length - 1); k >= 0; k--) if (a[k] != null) return a[k] as number; return null; };
  const sm0 = at(s0, li), sm1 = at(s1, li);
  const blendSm = (a: number | null, b: number | null) => (a != null && b != null ? 0.6 * a + 0.4 * b : a ?? b);
  const satAt = (i: number) => { const n = soilNorm(blendSm(at(s0, i), at(s1, i))); const rf = clamp(sum(lp, i - 167, i + 1) / 150); return n == null ? null : 100 * clamp(0.8 * n + 0.2 * rf); };
  const soil_saturation_pct = satAt(li); if (soil_saturation_pct == null) gaps.push("soil_moisture");

  // GloFAS discharge (daily, UTC dates)
  let river_now_m3s: number | null = null, river_peak_48h_m3s: number | null = null, river_rise_pct: number | null = null, river_mean7_m3s: number | null = null, riverByDate = new Map<string, number>();
  if (G.status === "fulfilled" && G.value?.daily?.time) {
    const dt: string[] = G.value.daily.time, dq: (number | null)[] = G.value.daily.river_discharge || [];
    dt.forEach((t, i) => { if (dq[i] != null) riverByDate.set(t, dq[i] as number); });
    const today = new Date().toISOString().slice(0, 10), d1 = new Date(Date.now() + 86400_000).toISOString().slice(0, 10), d2 = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
    const past = dt.filter((t) => t < today).map((t) => riverByDate.get(t)).filter((x): x is number => x != null);
    if (riverByDate.has(today)) {
      river_now_m3s = r1(riverByDate.get(today)!);
      river_peak_48h_m3s = r1(Math.max(...[today, d1, d2].map((t) => riverByDate.get(t) ?? -Infinity)));
      river_rise_pct = r1(((river_peak_48h_m3s - river_now_m3s) / Math.max(river_now_m3s, 0.5)) * 100);
      if (past.length) river_mean7_m3s = r1(past.reduce((a, b) => a + b, 0) / past.length);
    } else gaps.push("river_discharge");
  } else gaps.push("river_discharge");
  const riverFactor = (q: number | null) => {
    if (q == null || river_now_m3s == null) return 0;
    const rise = clamp(((q - river_now_m3s) / Math.max(river_now_m3s, 0.5)) / 0.5); // +50% within 48h = full
    const anom = river_mean7_m3s ? clamp((q / river_mean7_m3s - 1) / 1) : 0; // 2x the 7-day mean = full
    return clamp(0.55 * rise + 0.45 * anom);
  };

  // Step C: 16 × 3h buckets, upstream rain lagged 3–6 h
  const slopeK = drop == null ? 0.85 : 0.7 + 0.3 * clamp(drop / 100);
  const timeline_48h: any[] = [];
  for (let b = 0; b < 16; b++) {
    const h0 = li + b * 3, t = lt[h0];
    if (!t) break;
    const local3 = sum(lp, h0, h0 + 3), up3 = upP ? sum(upP, h0, h0 + 3) : null, upLag = upP ? sum(upP, h0 - 6, h0) / 2 : 0; // 6 h of arrivals folded into a 3 h window
    const sat = satAt(h0) ?? satAt(li) ?? 0, soil = sat / 100;
    const ante = clamp(sum(lp, h0 - 24, h0) / 60);
    const utcDate = new Date(Date.parse(t + ":00+07:00")).toISOString().slice(0, 10);
    const q = riverByDate.get(utcDate) ?? null;
    const c = { soil: 0.12 * soil, ante: 0.13 * ante, local: 0.30 * clamp(local3 / 30) * (0.4 + 0.6 * soil), up: 0.25 * clamp(upLag / 30) * slopeK * (0.4 + 0.6 * soil), river: 0.20 * riverFactor(q) };
    const risk = Math.round(100 * clamp(c.soil + c.ante + c.local + c.up + c.river));
    timeline_48h.push({ offset_h: b * 3, time_wib: t, label_wib: labelWib(t), local_rain_mm: r1(local3), upstream_rain_mm: up3 == null ? null : r1(up3), upstream_arriving_mm: upP ? r1(upLag * 2) : null, soil_sat_pct: Math.round(sat), river_m3s: q == null ? null : r1(q), composite_risk: risk,
      _c: c });
  }
  const peakB = timeline_48h.reduce((a, b) => (b.composite_risk > a.composite_risk ? b : a), timeline_48h[0]);
  const nowRisk = timeline_48h[0]?.composite_risk ?? 0;
  const fusion_score = Math.round(0.6 * peakB.composite_risk + 0.4 * nowRisk);
  const status = STATUS(fusion_score);
  const pc = peakB._c, wet = (soil_saturation_pct ?? 0) >= 70;
  const parts: [string, number][] = [["local", pc.local], ["up", pc.up], ["soil", pc.soil + pc.ante], ["river", pc.river]];
  const top = parts.sort((a, b) => b[1] - a[1])[0][0];
  const primary_driver = peakB.composite_risk < 20 && top !== "soil" ? "Tidak ada pemicu dominan" : top === "up" ? (wet ? "Hujan hulu + tanah jenuh" : "Hujan hulu " + up.dir.toLowerCase()) : top === "local" ? (wet ? "Hujan lokal + tanah jenuh" : "Hujan lokal deras") : top === "river" ? "Debit sungai meningkat" : "Tanah jenuh air";
  const driver_key = top;
  const peak_window = { offset_h: peakB.offset_h, time_wib: peakB.time_wib, label_wib: peakB.label_wib, peak_risk: peakB.composite_risk, lead_time_hours: peakB.offset_h };
  for (const b of timeline_48h) delete b._c;

  const facts = { lat, lon, status, fusion_score, primary_driver, peak_label: peak_window.label_wib, lead_h: peak_window.lead_time_hours, soil_saturation_pct: soil_saturation_pct == null ? null : Math.round(soil_saturation_pct),
    local_rain_24h_mm, local_rain_7d_mm, upstream_dir: up.dir, upstream_km: OFFSET_KM, elevation_drop_m: drop, upstream_rain_24h_mm, upstream_rain_next_48h_mm, river_now_m3s, river_peak_48h_m3s, river_rise_pct };
  const guidance = await makeGuidance(env, facts, driver_key);

  return {
    location: { lat, lon, elevation_m: localElev }, generated_at: now(),
    upstream: { lat: up.lat, lon: up.lon, dir: up.dir, distance_km: OFFSET_KM, elevation_m: up.elevation_m, elevation_drop_m: drop, candidates: DIRS.map(([d], i) => ({ dir: d, lat: pts[i + 1][0], lon: pts[i + 1][1], elevation_m: elevAll[i + 1] ?? null })) },
    upstream_lat: up.lat, upstream_lon: up.lon, upstream_dir: up.dir, elevation_drop_m: drop,
    local_rain_24h_mm, local_rain_7d_mm, upstream_rain_24h_mm, upstream_rain_next_48h_mm, upstream_peak_mmh,
    soil_moisture_m3: { "0_7cm": sm0, "7_28cm": sm1 }, soil_saturation_pct: soil_saturation_pct == null ? null : Math.round(soil_saturation_pct),
    river_now_m3s, river_peak_48h_m3s, river_rise_pct, river_mean7_m3s,
    timeline_48h, peak_window, fusion_score, status, status_key: STATUS_KEY[status], primary_driver, guidance,
    method: "Hydro-Fusion v4.0: risiko komposit per 3 jam = kejenuhan tanah (12) + hujan anteseden 24 jam (13) + hujan lokal × faktor tanah (30) + hujan hulu tertunda 3–6 jam × lereng × faktor tanah (25) + anomali/kenaikan debit GloFAS (20). Titik hulu = titik tertinggi dari 4 arah ±14 km (DEM Copernicus 90 m).",
    sources: ["Open-Meteo Elevation (Copernicus DEM GLO-90)", "Open-Meteo Forecast & Soil Moisture", "GloFAS v4 (Copernicus EMS) via Open-Meteo Flood API", "OpenStreetMap Hydrography"],
    data_gaps: gaps, timings_ms: Date.now() - t0,
  };
}

const G_SYSTEM = 'Kamu analis mitigasi banjir MitiGaze. Jawab HANYA JSON valid: {"citizen": str<=150, "bpbd": str<=150}. "citizen" = 1 aksi konkret warga SEBELUM jendela puncak (sebut jam puncaknya). "bpbd" = 1 catatan struktural/operasional untuk BPBD/Pemda berbasis pemicu utama. Bahasa Indonesia, lugas, tanpa menyebut AI/model. Jangan mengarang angka di luar data.';
function deterministicGuidance(f: any, driver: string) {
  const when = "sebelum " + f.peak_label + (f.lead_h > 0 ? " (±" + f.lead_h + " jam lagi)" : "");
  const citizen = f.status === "Aman" ? "Tidak ada lonjakan risiko 48 jam ke depan; manfaatkan untuk membersihkan saluran depan rumah dan cek tas siaga."
    : f.status === "Waspada" ? "Simpan dokumen penting dalam tas kedap air dan pindahkan barang berharga ke tempat tinggi " + when + "."
    : "Pindahkan kendaraan, lansia, dan anak ke lokasi lebih tinggi serta siapkan tas siaga " + when + ".";
  const bpbd = f.status === "Aman" ? "Risiko rendah: waktu tepat untuk normalisasi saluran, pemeliharaan tanggul, dan uji pompa sebelum hujan berikutnya."
    : driver === "up" ? "Pantau muka air di hulu arah " + f.upstream_dir.toLowerCase() + " (~" + f.upstream_km + " km" + (f.elevation_drop_m ? ", +" + f.elevation_drop_m + " m" : "") + "); siagakan pompa & pintu air " + when + "."
    : driver === "river" ? "Debit " + f.river_now_m3s + "→" + f.river_peak_48h_m3s + " m³/s: periksa tanggul dan titik sempit bantaran, siapkan karung pasir " + when + "."
    : driver === "local" ? "Hujan lokal deras diprakirakan: bersihkan sumbatan drainase utama dan siagakan pompa mobile di titik genangan langganan."
    : "Tanah " + f.soil_saturation_pct + "% jenuh sehingga resapan minim: prioritaskan pembersihan drainase dan kosongkan kolam retensi lebih awal.";
  return { citizen, bpbd };
}
async function makeGuidance(env: Env, f: any, driver: string) {
  const det = deterministicGuidance(f, driver);
  const c = aiCfg(env);
  if (!c.enabled || Date.now() < aiQuota.until) return { ...det, mode: "deterministic", model: "mitigaze-hydro-rules-v1", reason: !c.enabled ? "gateway_disabled" : "quota_exhausted" };
  const t0 = Date.now(); aiStats.calls++;
  try {
    const r = await fetch(c.url, { method: "POST", signal: AbortSignal.timeout(3500), headers: { "Content-Type": "application/json", Authorization: "Bearer " + c.key, "X-Snishop-Key": c.key, "X-Client-App": "mitigaze" },
      body: JSON.stringify({ model: c.model, temperature: 0.2, max_tokens: 220, messages: [{ role: "system", content: G_SYSTEM }, { role: "user", content: JSON.stringify(sanitize(f)) }] }) });
    if (r.status === 402) { markQuota(env); throw new Error("quota_exhausted"); }
    if (!r.ok) throw new Error("upstream " + r.status);
    const j: any = await r.json(); const m = String(j?.choices?.[0]?.message?.content || "").match(/\{[\s\S]*\}/); if (!m) throw new Error("no_json");
    const g = JSON.parse(m[0]); const ok = (s: any) => typeof s === "string" && s.trim().length >= 12 && s.length <= 220;
    if (!ok(g.citizen) || !ok(g.bpbd)) throw new Error("bad_schema");
    aiStats.gateway_ok++; aiStats.last_latency_ms = Date.now() - t0; aiStats.last_call_at = now();
    return { citizen: g.citizen.trim(), bpbd: g.bpbd.trim(), mode: "ai_gateway", model: String(j?.model || c.model), gateway: c.host, latency_ms: Date.now() - t0 };
  } catch (e: any) {
    aiStats.gateway_fail++; aiStats.fallback++; aiStats.last_error = String(e?.message || e).slice(0, 120);
    return { ...det, mode: "deterministic", model: "mitigaze-hydro-rules-v1", reason: String(e?.name === "TimeoutError" ? "timeout_3500ms" : e?.message || e).slice(0, 60) };
  }
}
