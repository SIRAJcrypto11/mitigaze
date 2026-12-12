// MitiGaze v2 live layer: 100% real upstream data (BMKG, Open-Meteo, GloFAS, PetaBencana, Copernicus CDSE STAC, Nominatim).
// Two-tier stale-while-revalidate cache: isolate memory -> Durable Object kv -> upstream. No synthetic data anywhere.
import { mitigationProfile } from "./mitigation";
import { Env, KELS, haversine, fetchJson, kvGet, kvSet, all, run, uid, aiCfg, gatewayJson, HttpError } from "./core";

type Hit = { data: any; at: number; cache: string; delayed?: boolean };
const mem = new Map<string, { v: any; at: number }>();
const inflight = new Map<string, Promise<any>>();
export async function cached(env: Env, ctx: ExecutionContext, key: string, freshMs: number, maxStaleMs: number, loader: () => Promise<any>): Promise<Hit> {
  const refresh = () => {
    let p = inflight.get(key);
    if (!p) { p = loader().then(async (v) => { mem.set(key, { v, at: Date.now() }); try { await kvSet(env, "v2:" + key, v); } catch {} return v; }).finally(() => inflight.delete(key)); inflight.set(key, p); }
    return p;
  };
  const m = mem.get(key); const age = m ? Date.now() - m.at : Infinity;
  if (m && age < freshMs) return { data: m.v, at: m.at, cache: "mem" };
  if (m && age < maxStaleMs) { ctx.waitUntil(refresh().catch(() => undefined)); return { data: m.v, at: m.at, cache: "swr" }; }
  const k = await kvGet(env, "v2:" + key).catch(() => null);
  if (k) {
    const at = Date.parse(k.at); mem.set(key, { v: k.v, at });
    if (Date.now() - at < freshMs) return { data: k.v, at, cache: "kv" };
    if (Date.now() - at < maxStaleMs) { ctx.waitUntil(refresh().catch(() => undefined)); return { data: k.v, at, cache: "kv-swr" }; }
  }
  try { const v = await refresh(); return { data: v, at: Date.now(), cache: "miss" }; }
  catch (e) { if (k) return { data: k.v, at: Date.parse(k.at), cache: "stale-error", delayed: true }; throw e; }
}
const iso = (t: number) => new Date(t).toISOString();
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// ---------- BMKG earthquakes (autogempa + gempaterkini + gempadirasakan) ----------
const TEWS = "https://data.bmkg.go.id/DataMKG/TEWS/";
function q(g: any, feed: string) {
  const [lat, lon] = String(g.Coordinates).split(",").map(Number);
  return { id: g.DateTime, magnitude: Number(g.Magnitude), depth_km: Number(String(g.Kedalaman || "0").split(" ")[0]) || 0, lat, lon, location: g.Wilayah,
    felt: g.Dirasakan || null, tsunami: g.Potensi || null, occurred_at: g.DateTime, shakemap_url: g.Shakemap ? TEWS + g.Shakemap : null, feeds: [feed] };
}
export async function quakesV2(env: Env, ctx: ExecutionContext) {
  return cached(env, ctx, "quakes", 60_000, 6 * 3600_000, async () => {
    const feeds = ["autogempa", "gempaterkini", "gempadirasakan"];
    const res = await Promise.allSettled(feeds.map((f) => fetchJson("bmkg_tews", TEWS + f + ".json", {}, 8000)));
    const byId = new Map<string, any>();
    res.forEach((r, i) => {
      if (r.status !== "fulfilled") return;
      const g = r.value?.Infogempa?.gempa; for (const x of Array.isArray(g) ? g : g ? [g] : []) {
        const e = q(x, feeds[i]); const prev = byId.get(e.id);
        byId.set(e.id, prev ? { ...prev, felt: prev.felt || e.felt, tsunami: prev.tsunami || e.tsunami, shakemap_url: prev.shakemap_url || e.shakemap_url, feeds: [...prev.feeds, feeds[i]] } : e);
      }
    });
    if (!byId.size) throw new Error("bmkg_empty");
    return [...byId.values()].sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)));
  });
}

// ---------- PetaBencana (floods + reports) ----------
export async function floodsV2(env: Env, ctx: ExecutionContext) {
  return cached(env, ctx, "petabencana", 120_000, 6 * 3600_000, async () => {
    const [f, r] = await Promise.all([
      fetchJson("petabencana", "https://data.petabencana.id/floods?minimum_state=1&geoformat=geojson", {}, 10000),
      fetchJson("petabencana", "https://data.petabencana.id/reports?timeperiod=604800&geoformat=geojson", {}, 10000),
    ]);
    const cutoff = Date.now() - 7 * 86400_000;
    const allF = f?.result?.features || [];
    const floods = allF.filter((x: any) => Date.parse(x.properties?.last_updated) > cutoff).map((x: any) => ({ type: "Feature", geometry: x.geometry,
      properties: { id: x.properties.area_id, name: x.properties.area_name, parent: x.properties.parent_name, city: x.properties.city_name, state: x.properties.state, last_updated: x.properties.last_updated } }));
    const reports = (r?.result?.features || []).map((x: any) => { const p = x.properties || {}; return { type: "Feature", geometry: x.geometry,
      properties: { id: "pb-" + p.pkey, source: "PetaBencana.id", channel: p.source, created_at: p.created_at, status: p.status, disaster_type: p.disaster_type,
        depth_cm: p.report_data?.flood_depth ?? null, text: String(p.text || "").slice(0, 280), image_url: p.image_url || null, city: p.tags?.city || null, url: p.url ? "https://petabencana.id/map/?report=" + p.url : null } }; });
    return { floods: { type: "FeatureCollection", features: floods }, reports: { type: "FeatureCollection", features: reports }, floods_excluded_older_than_7d: allF.length - floods.length };
  });
}

// ---------- Copernicus CDSE STAC: real Sentinel-1 GRD + Sentinel-2 L2A footprints ----------
export async function sentinelV2(env: Env, ctx: ExecutionContext, bboxIn: number[]) {
  const s = 2; const bbox = [Math.floor(bboxIn[0] / s) * s, Math.floor(bboxIn[1] / s) * s, Math.ceil(bboxIn[2] / s) * s, Math.ceil(bboxIn[3] / s) * s];
  bbox[0] = Math.max(bbox[0], 90); bbox[2] = Math.min(bbox[2], 145); bbox[1] = Math.max(bbox[1], -15); bbox[3] = Math.min(bbox[3], 10);
  return cached(env, ctx, "stac:" + bbox.join(","), 20 * 60_000, 24 * 3600_000, async () => {
    const end = new Date(), start = new Date(Date.now() - 12 * 86400_000);
    const dt = start.toISOString().slice(0, 19) + "Z/" + end.toISOString().slice(0, 19) + "Z";
    const get = (c: string, n: number) => fetchJson("cdse_stac", "https://stac.dataspace.copernicus.eu/v1/search?collections=" + c + "&bbox=" + bbox.join(",") + "&datetime=" + encodeURIComponent(dt) + "&limit=" + n + "&sortby=-datetime", {}, 15000);
    const [a, b] = await Promise.allSettled([get("sentinel-1-grd", 30), get("sentinel-2-l2a", 30)]);
    const feats: any[] = [];
    for (const r of [a, b]) if (r.status === "fulfilled") for (const f of r.value.features || []) {
      const p = f.properties || {}; const s1 = String(f.collection || "").includes("sentinel-1");
      const round = (c: any): any => (typeof c[0] === "number" ? [r3(c[0]), r3(c[1])] : c.map(round));
      feats.push({ type: "Feature", id: f.id, geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) }, properties: {
        id: f.id, mission: s1 ? "S1" : "S2", platform: p.platform, datetime: p.datetime, orbit_state: p["sat:orbit_state"] || null, relative_orbit: p["sat:relative_orbit"] ?? null,
        polarizations: (p["sar:polarizations"] || []).join("+") || null, instrument_mode: p["sar:instrument_mode"] || null, cloud_cover: p["eo:cloud_cover"] ?? null,
        thumbnail: f.assets?.thumbnail?.href || null, product: p["product:type"] || null, browser: "https://browser.dataspace.copernicus.eu/?zoom=9&lat=" + r3((f.bbox[1] + f.bbox[3]) / 2) + "&lng=" + r3((f.bbox[0] + f.bbox[2]) / 2) } });
    }
    if (a.status === "rejected" && b.status === "rejected") throw new Error("stac_down");
    feats.sort((x, y) => String(y.properties.datetime).localeCompare(String(x.properties.datetime)));
    return { type: "FeatureCollection", bbox, window_days: 12, features: feats };
  });
}

// ---------- search: local kelurahan (BMKG adm4) + Nominatim ----------
export async function searchV2(env: Env, ctx: ExecutionContext, qs: string) {
  const qn = qs.trim().toLowerCase().slice(0, 60); if (qn.length < 2) return { items: [] };
  const local = KELS.filter((k) => (k.kelurahan + " " + k.kecamatan + " " + k.kotkab).toLowerCase().includes(qn)).slice(0, 5)
    .map((k) => ({ name: k.kelurahan, detail: k.kecamatan + " · " + k.kotkab.replace("Kota Administrasi ", ""), lat: k.lat, lon: k.lon, adm4: k.adm4, source: "BMKG adm4" }));
  let osm: any[] = [];
  try {
    const h = await cached(env, ctx, "nom:" + qn, 7 * 86400_000, 30 * 86400_000, () => fetchJson("nominatim", "https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=id&limit=6&accept-language=id&q=" + encodeURIComponent(qn), {}, 6000));
    osm = (h.data || []).map((x: any) => { const parts = String(x.display_name).split(", "); return { name: x.name || parts[0], detail: parts.slice(1, 4).join(", "), lat: +x.lat, lon: +x.lon, adm4: null, source: "OpenStreetMap" }; });
  } catch {}
  const seen = new Set<string>(); return { items: [...local, ...osm].filter((x) => { const k = x.name + Math.round(x.lat * 100); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8) };
}

// ---------- point telemetry + transparent risk ----------
const RAIN: [string, number][] = [["hujan petir", 0.95], ["hujan lebat", 0.9], ["petir", 0.7], ["hujan sedang", 0.6], ["hujan ringan", 0.3], ["hujan lokal", 0.25], ["hujan", 0.4]];
const rainDesc = (d: string) => { const s = (d || "").toLowerCase(); for (const [k, v] of RAIN) if (s.includes(k)) return v; return 0; };
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const levelFor = (s: number) => (s <= 30 ? "normal" : s <= 60 ? "waspada" : s <= 80 ? "siaga" : "bahaya");
const LABEL: Record<string, string> = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", bahaya: "Bahaya" };
const WMO: Record<number, string> = { 0: "Cerah", 1: "Cerah berawan", 2: "Berawan sebagian", 3: "Berawan", 45: "Kabut", 48: "Kabut", 51: "Gerimis ringan", 53: "Gerimis", 55: "Gerimis lebat", 61: "Hujan ringan", 63: "Hujan sedang", 65: "Hujan lebat", 80: "Hujan lokal ringan", 81: "Hujan lokal sedang", 82: "Hujan lokal lebat", 95: "Hujan petir", 96: "Hujan petir", 99: "Hujan petir lebat" };

export async function pointV2(env: Env, ctx: ExecutionContext, lat: number, lon: number) {
  if (!(lat > -12 && lat < 7 && lon > 94 && lon < 142)) throw new HttpError(422, "Titik di luar wilayah Indonesia.");
  const la = Math.round(lat / 0.02) * 0.02, lo = Math.round(lon / 0.02) * 0.02; const key = la.toFixed(2) + "," + lo.toFixed(2);
  const t0 = Date.now();
  let near = KELS[0], dk = Infinity; for (const k of KELS) { const d = haversine(lat, lon, k.lat, k.lon); if (d < dk) { dk = d; near = k; } }
  const adm4 = dk < 12000 ? near.adm4 : null;
  const yearAgo = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10), wk = new Date(Date.now() + 6 * 86400_000).toISOString().slice(0, 10);
  const mitP = mitigationProfile(env, ctx, lat, lon).catch(() => null);
  const [wx, fl, bm, qk, pb, rev] = await Promise.allSettled([
    cached(env, ctx, "om:" + key, 10 * 60_000, 3 * 3600_000, () => fetchJson("open_meteo", "https://api.open-meteo.com/v1/forecast?latitude=" + la.toFixed(2) + "&longitude=" + lo.toFixed(2) + "&current=precipitation,rain,weather_code,temperature_2m,relative_humidity_2m,wind_speed_10m&hourly=precipitation,precipitation_probability&forecast_hours=24&timezone=Asia%2FJakarta", {}, 7000)),
    cached(env, ctx, "glofas:" + key, 3 * 3600_000, 48 * 3600_000, () => fetchJson("glofas", "https://flood-api.open-meteo.com/v1/flood?latitude=" + la.toFixed(2) + "&longitude=" + lo.toFixed(2) + "&daily=river_discharge&start_date=" + yearAgo + "&end_date=" + wk, {}, 8000)),
    adm4 ? cached(env, ctx, "bmkgcuaca:" + adm4, 30 * 60_000, 6 * 3600_000, () => fetchJson("bmkg_weather", "https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=" + adm4, {}, 8000)) : Promise.reject(new Error("no_adm4")),
    quakesV2(env, ctx), floodsV2(env, ctx),
    adm4 ? Promise.resolve(null) : cached(env, ctx, "rev:" + key, 30 * 86400_000, 90 * 86400_000, () => fetchJson("nominatim", "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=id&lat=" + la.toFixed(3) + "&lon=" + lo.toFixed(3), {}, 5000)),
  ]);
  const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
  const W = ok(wx) as Hit | null, F = ok(fl) as Hit | null, B = ok(bm) as Hit | null, Q = ok(qk) as Hit | null, P = ok(pb) as Hit | null, R = ok(rev) as Hit | null;

  // location
  const addr = R?.data?.address || {};
  const location = adm4 ? { lat, lon, name: near.kelurahan, detail: near.kecamatan + ", " + near.kotkab.replace("Kota Administrasi ", ""), adm4, source: "Kode wilayah BMKG" }
    : { lat, lon, name: addr.village || addr.suburb || addr.town || addr.city_district || addr.city || addr.county || R?.data?.name || "Titik terpilih", detail: [addr.city || addr.county, addr.state].filter(Boolean).join(", "), adm4: null, source: "OpenStreetMap" };

  // weather
  let weather: any = null;
  if (W) { const d = W.data, h = d.hourly || {}; const hourly = (h.time || []).map((t: string, i: number) => ({ time: t, mm: h.precipitation[i] ?? 0, prob: h.precipitation_probability?.[i] ?? null }));
    const sum = (n: number) => +hourly.slice(0, n).reduce((s: number, x: any) => s + (x.mm || 0), 0).toFixed(1);
    const max = hourly.reduce((m: any, x: any) => (x.mm > (m?.mm ?? -1) ? x : m), null);
    weather = { source: "Open-Meteo (model ECMWF/ICON/GFS)", fetched_at: iso(W.at), current: { time: d.current?.time, precipitation_mm: d.current?.precipitation ?? 0, weather_code: d.current?.weather_code, condition: WMO[d.current?.weather_code] || "—", temp_c: d.current?.temperature_2m, humidity: d.current?.relative_humidity_2m, wind_kmh: d.current?.wind_speed_10m }, next6h_mm: sum(6), next24h_mm: sum(24), max_hour: max, hourly }; }
  // river
  let river: any = null;
  if (F) { const t: string[] = F.data.daily?.time || [], v: number[] = F.data.daily?.river_discharge || []; const today = new Date().toISOString().slice(0, 10);
    const past = v.filter((x, i) => t[i] < today && x != null).sort((a, b) => a - b); const fut = t.map((d, i) => ({ date: d, m3s: v[i] })).filter((x) => x.date >= today && x.m3s != null);
    if (past.length > 30 && fut.length) { const peak = fut.reduce((m, x) => (x.m3s > m.m3s ? x : m)); const pct = (x: number) => (past.filter((p) => p <= x).length / past.length) * 100; const qtl = (p: number) => past[Math.min(past.length - 1, Math.floor(p * past.length))];
      river = { source: "GloFAS v4 (Copernicus EMS) via Open-Meteo", fetched_at: iso(F.at), today_m3s: fut[0].m3s, peak_m3s: peak.m3s, peak_date: peak.date, percentile: +pct(peak.m3s).toFixed(0), p50_m3s: qtl(0.5), p90_m3s: qtl(0.9), year_max_m3s: past[past.length - 1], series: fut, note: "Debit pada sel grid GloFAS ±5 km terdekat" }; } }
  // BMKG forecast
  let bmkg: any = null;
  if (B) { const rows: any[] = []; for (const blk of B.data?.data?.[0]?.cuaca || []) for (const c of blk) rows.push({ local_datetime: c.local_datetime, desc: c.weather_desc, tp_mm: c.tp, temp_c: c.t, humidity: c.hu, wind_kmh: c.ws, icon: c.image });
    const nowS = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16).replace("T", " "); const next = rows.filter((r) => String(r.local_datetime) >= nowS.slice(0, 13)).slice(0, 8);
    const heavy = next.reduce((m: any, r: any) => (rainDesc(r.desc) > rainDesc(m?.desc || "") ? r : m), next[0] || null);
    bmkg = { source: "BMKG Prakiraan Cuaca", adm4, desa: B.data?.lokasi?.desa || near.kelurahan, fetched_at: iso(B.at), next, heaviest: heavy }; }
  // quakes near
  const quakes = ((Q?.data || []) as any[]).map((x) => ({ ...x, distance_km: Math.round(haversine(lat, lon, x.lat, x.lon) / 1000) }));
  const qNear = quakes.filter((x) => x.distance_km <= 300 && Date.now() - Date.parse(x.occurred_at) < 72 * 3600_000);
  // reports near
  const pbr = ((P?.data?.reports?.features || []) as any[]).filter((f) => Date.now() - Date.parse(f.properties.created_at) < 24 * 3600_000 && haversine(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0]) < 10000);
  const comm = await all(env, "SELECT lat, lon, created_at FROM reports WHERE created_at > ?", iso(Date.now() - 24 * 3600_000)).catch(() => [] as any[]);
  const commNear = comm.filter((c: any) => haversine(lat, lon, c.lat, c.lon) < 5000);
  const floodNear = ((P?.data?.floods?.features || []) as any[]).length;

  // transparent risk
  const fac: any[] = [];
  if (weather) { fac.push({ key: "rain_now", label: "Curah hujan saat ini", value: weather.current.precipitation_mm + " mm/jam", s: clamp(weather.current.precipitation_mm / 20), w: 20, source: "Open-Meteo", at: weather.fetched_at });
    fac.push({ key: "rain_6h", label: "Akumulasi hujan 6 jam ke depan", value: weather.next6h_mm + " mm", s: clamp(weather.next6h_mm / 50), w: 25, source: "Open-Meteo", at: weather.fetched_at }); }
  if (bmkg?.heaviest) fac.push({ key: "bmkg", label: "Prakiraan BMKG 24 jam", value: bmkg.heaviest.desc + " (" + String(bmkg.heaviest.local_datetime).slice(11, 16) + " WIB)", s: rainDesc(bmkg.heaviest.desc), w: 15, source: "BMKG", at: bmkg.fetched_at });
  if (river) fac.push({ key: "river", label: "Debit sungai puncak 7 hari", value: river.peak_m3s.toFixed(1) + " m³/s · persentil " + river.percentile + " setahun", s: clamp((river.percentile - 50) / 45), w: 25, source: "GloFAS", at: river.fetched_at });
  fac.push({ key: "reports", label: "Laporan banjir ≤10 km (24 jam)", value: pbr.length + " PetaBencana · " + commNear.length + " warga", s: clamp((pbr.length + commNear.length) / 3), w: 10, source: "PetaBencana.id · MitiGaze", at: P ? iso(P.at) : null });
  if (Q) { const qs = qNear.reduce((m, x) => Math.max(m, clamp((x.magnitude - 4) / 2.5) * clamp(1 - x.distance_km / 300)), 0);
    fac.push({ key: "quake", label: "Gempa ≤300 km (72 jam)", value: qNear.length ? "M" + qNear[0].magnitude + " · " + qNear[0].distance_km + " km" : "Tidak ada", s: qs, w: 5, source: "BMKG", at: iso(Q.at) }); }
  const tw = fac.reduce((s, f) => s + f.w, 0) || 1;
  const factors = fac.map((f) => ({ key: f.key, label: f.label, value: f.value, score: +f.s.toFixed(2), weight: +((f.w / tw) * 100).toFixed(0), contribution: +((f.s * f.w * 100) / tw).toFixed(1), source: f.source, at: f.at }));
  const score = +factors.reduce((s, f) => s + f.contribution, 0).toFixed(1);
  const level = levelFor(score);
  const risk = { score, level, label: LABEL[level], factors, inputs_available: factors.length, computed_at: iso(Date.now()), method: "Skor indikatif 0-100 dari data live berbobot (dinormalisasi bila sumber tidak tersedia). Bukan peringatan resmi." };

  // AI layer grounded only on the telemetry above
  const top = [...factors].sort((a, b) => b.contribution - a.contribution)[0];
  const actions = level === "bahaya" ? ["Ikuti arahan BPBD setempat dan siapkan evakuasi.", "Matikan listrik jika air masuk rumah."] : level === "siaga" ? ["Pindahkan dokumen dan barang berharga ke tempat tinggi.", "Pantau kanal resmi BMKG dan BPBD."] : level === "waspada" ? ["Pantau hujan beberapa jam ke depan.", "Cek saluran air di sekitar rumah."] : ["Tidak perlu tindakan khusus.", "Simpan nomor darurat 112 dan BPBD setempat."];
  let ai: any = { mode: "Mode Resilien", headline: LABEL[level] + " di " + location.name + ": faktor terbesar " + (top ? top.label.toLowerCase() + " (" + top.value + ")" : "tidak tersedia") + ".", actions, grounded_on: factors.map((f) => f.key) };
  if (aiCfg(env).enabled) { try { const { g } = await gatewayJson(env, { lokasi: location.name, skor: score, level, faktor: factors, hujan_24j: weather?.next24h_mm, debit: river?.peak_m3s }); if (g?.headline) ai = { mode: "AI Gateway", headline: String(g.headline).slice(0, 220), actions: (g.actions || actions).slice(0, 3), grounded_on: ai.grounded_on }; } catch {} }

  const mitigation_profile = await mitP;
  return { mitigation_profile, location, weather, river, bmkg, quakes_nearby: qNear.slice(0, 5), reports_nearby: { petabencana_24h: pbr.length, warga_24h: commNear.length, flood_areas_active_id: floodNear },
    risk, ai, sources_down: [["open_meteo", wx], ["glofas", fl], ["bmkg_cuaca", bm], ["bmkg_gempa", qk], ["petabencana", pb]].filter(([, r]: any) => r.status === "rejected").map(([k]) => k).filter((k) => !(k === "bmkg_cuaca" && !adm4)),
    timings_ms: Date.now() - t0 };
}

// ---------- community reports (genuine user submissions only) ----------
const TYPES = ["banjir", "genangan", "longsor", "pohon_tumbang", "jalan_putus", "lainnya"];
export async function listReportsV2(env: Env) {
  const rows = await all(env, "SELECT * FROM reports WHERE created_at > ? AND public_visible=1 AND status<>'rejected' ORDER BY created_at DESC LIMIT 300", iso(Date.now() - 7 * 86400_000));
  return { type: "FeatureCollection", features: rows.map((r: any) => ({ type: "Feature", id: r.id, geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { id: r.id, source: "Warga (MitiGaze)", type: r.type, report_kind: r.report_kind === "aid" ? "aid" : "hazard", aid_category: r.aid_category || null, people_count: r.people_count ?? null, depth_cm: r.depth_cm ?? (r.confidence > 1 ? r.confidence : null), text: r.description, created_at: r.created_at, status: r.status, verdict: r.ai ? JSON.parse(r.ai).label : null, ...(r.photo_sha256 && (r.status === 'verified' || r.status === 'resolved') ? { photo_url: '/api/v2/reports/' + r.id + '/photo', photo_auth_status: r.photo_auth_status, photo_auth_score: r.photo_auth_score } : {}) } })) };
}
const rl = new Map<string, number[]>();
export async function createReportV2(env: Env, req: Request, b: any) {
  const ip = req.headers.get("cf-connecting-ip") || "x"; const hits = (rl.get(ip) || []).filter((t) => Date.now() - t < 600_000);
  if (hits.length >= 5) throw new HttpError(429, "Terlalu banyak laporan. Tunggu 10 menit."); hits.push(Date.now()); rl.set(ip, hits);
  const lat = Number(b.lat), lon = Number(b.lon); if (!(lat > -12 && lat < 7 && lon > 94 && lon < 142)) throw new HttpError(422, "Lokasi harus di Indonesia. Aktifkan GPS atau pilih titik di peta.");
  const type = TYPES.includes(b.type) ? b.type : null; if (!type) throw new HttpError(422, "Pilih jenis kejadian.");
  const depth = b.depth_cm == null || b.depth_cm === "" ? null : Math.max(0, Math.min(500, Math.round(Number(b.depth_cm))));
  const desc = String(b.description || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 280) || null;
  const id = uid(), at = iso(Date.now());
  // confidence column stores depth_cm (>1) for v2 reports; status pending until verified by volunteer/official.
  await run(env, "INSERT INTO reports(id, user_id, lat, lon, type, description, status, sat, confidence, created_at, public_visible) VALUES (?,?,?,?,?,?, 'pending', 0, ?, ?, 1)", id, null, +lat.toFixed(5), +lon.toFixed(5), type, desc, depth ?? 0, at);
  return { id, lat, lon, type, depth_cm: depth, text: desc, created_at: at, status: "menunggu verifikasi" };
}

// one-time purge of every synthetic row created by the old demo/seed flows
export async function purgeSynthetic(env: Env) {
  const done = await kvGet(env, "purge:v2").catch(() => null); if (done) return;
  for (const t of ["polygons", "reports", "report_events", "alerts", "risk_scores", "area_events", "recovery", "ai_overrides", "scenes"]) await run(env, "DELETE FROM " + t);
  await kvSet(env, "purge:v2", { at: iso(Date.now()) });
}
