// MitiGaze v3.1 — Continuous Proactive AI engine (Deteksi -> Telusuri -> Validasi -> Notifikasi).
// Runs autonomously inside the MitiStore Durable Object via storage alarm every 15 minutes (no cron triggers, free tier).
// Every number in an advisory is copied from a live upstream response; nothing is synthesized.
import { Env, haversine, fetchJson, all, one, run, uid, aiCfg, gatewayJson, aiStatus } from "./core";
import { cached, quakesV2, floodsV2 } from "./live";
import { hazards } from "./ops";
import { mitigationProfile } from "./mitigation";

export const PERIOD_MS = 15 * 60_000;
const iso = (t: number) => new Date(t).toISOString();
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const SEV = ["pantau", "waspada", "siaga", "bahaya"] as const;
const SEV_LABEL: Record<string, string> = { pantau: "Pantau", waspada: "Waspada", siaga: "Siaga", bahaya: "Bahaya" };
const TYPE_LABEL: Record<string, string> = { flood: "banjir", earthquake: "gempa", wind: "angin kencang", haze: "kabut asap", volcano: "gunung api", fire: "kebakaran" };
export const THRESHOLDS = { river_pct: 85, rain_6h_mm: 20, rain_24h_mm: 50, quake_m: 5.0, quake_km: 150 };
// Province lookup for the fixed city grid; other regions resolve via OSM Nominatim (cached 30 days).
const PROV: Record<string, string> = { jakarta: "DKI Jakarta", bandung: "Jawa Barat", semarang: "Jawa Tengah", surabaya: "Jawa Timur", bengkulu: "Bengkulu", medan: "Sumatera Utara", padang: "Sumatera Barat", makassar: "Sulawesi Selatan", palembang: "Sumatera Selatan", denpasar: "Bali", pekanbaru: "Riau", samarinda: "Kalimantan Timur", banjarmasin: "Kalimantan Selatan", manado: "Sulawesi Utara", "bandar lampung": "Lampung", pontianak: "Kalimantan Barat", jambi: "Jambi", "banda aceh": "Aceh", mataram: "Nusa Tenggara Barat", kupang: "Nusa Tenggara Timur", ambon: "Maluku", jayapura: "Papua", palu: "Sulawesi Tengah", yogyakarta: "DI Yogyakarta" };

type Ev = { source: string; group: "lapangan" | "hidrologi" | "meteorologi" | "seismik" | "satelit"; metric: string; value: string; observed_at: string | null; url?: string | null; triggered: boolean; intensity: number };
type Cand = { key: string; name: string; province: string | null; lat: number; lon: number; hazard_score: number; hazards: string[]; evidence: Ev[]; flags: string[] };

function ctxOf(c: any): ExecutionContext { return c; }

async function province(env: Env, ctx: ExecutionContext, c: Cand) {
  const g = PROV[c.name.toLowerCase()]; if (g) return g;
  try {
    const k = c.lat.toFixed(2) + "," + c.lon.toFixed(2);
    const h = await cached(env, ctx, "revp:" + k, 30 * 86400_000, 90 * 86400_000, () => fetchJson("nominatim", "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=8&accept-language=id&lat=" + c.lat.toFixed(3) + "&lon=" + c.lon.toFixed(3), { headers: { "User-Agent": "MitiGaze/3.1 (mitigaze.pages.dev)" } }, 5000));
    return h.data?.address?.state || h.data?.address?.region || null;
  } catch { return null; }
}

const mmf = (x: number | null | undefined, u = " mm") => x == null ? "—" : x.toLocaleString("id-ID", { maximumFractionDigits: 1 }) + u;
// ---------- stage 1: DETECT ----------
async function detect(env: Env, ctx: ExecutionContext) {
  const t0 = Date.now();
  const [hz, Q, P] = await Promise.all([hazards(env, ctx), quakesV2(env, ctx).catch(() => null), floodsV2(env, ctx).catch(() => null)]);
  const pbAt = P ? iso(P.at) : null, qAt = Q ? iso(Q.at) : null, telAt = hz.telemetry_at || hz.generated_at;
  const comm = await all(env, "SELECT id, lat, lon, type, status, created_at FROM reports WHERE created_at > ? AND status IN ('field_confirmed','verified')", iso(Date.now() - 48 * 3600_000)).catch(() => [] as any[]);
  const quakes = ((Q?.data || []) as any[]).filter((x) => Date.now() - Date.parse(x.occurred_at) < 72 * 3600_000 && (x.magnitude >= THRESHOLDS.quake_m || x.felt));
  const cands: Cand[] = [];
  for (const a of hz.areas as any[]) {
    const ev: Ev[] = []; const flags: string[] = [];
    if (a.reports_48h > 0) { const types = Object.entries(a.types).map(([k, v]) => (TYPE_LABEL[k] || k) + " " + v).join(", ");
      ev.push({ source: "PetaBencana.id", group: "lapangan", metric: "Laporan kejadian 48 jam", value: a.reports_48h + " laporan (" + types + ")", observed_at: a.latest_report || pbAt, url: a.samples?.[0]?.url || "https://petabencana.id/map", triggered: true, intensity: clamp(a.reports_48h / 4) }); flags.push("laporan_petabencana"); }
    const cn = comm.filter((c: any) => haversine(a.lat, a.lon, c.lat, c.lon) < 25000);
    if (cn.length) { ev.push({ source: "Laporan warga MitiGaze (terverifikasi)", group: "lapangan", metric: "Laporan terkonfirmasi ≤25 km, 48 jam", value: cn.length + " laporan · terbaru " + cn[0].id.slice(0, 8), observed_at: cn.map((c: any) => c.created_at).sort().pop(), url: null, triggered: true, intensity: clamp(cn.length / 3) }); flags.push("laporan_warga"); }
    if (a.river_pct != null) { const trig = a.river_pct >= THRESHOLDS.river_pct;
      ev.push({ source: "GloFAS v4 (Copernicus EMS) via Open-Meteo", group: "hidrologi", metric: "Debit sungai puncak 7 hari vs 1 tahun", value: "P" + a.river_pct + (a.river_peak_m3s != null ? " · puncak " + mmf(a.river_peak_m3s, " m³/s") : ""), observed_at: telAt, url: "https://flood-api.open-meteo.com/v1/flood?latitude=" + a.lat.toFixed(2) + "&longitude=" + a.lon.toFixed(2) + "&daily=river_discharge", triggered: trig, intensity: clamp((a.river_pct - 50) / 45) }); if (trig) flags.push("debit_tinggi"); }
    if (a.rain_past24_mm != null) { const trig = (a.rain_next6_mm ?? 0) >= THRESHOLDS.rain_6h_mm || (a.rain_past24_mm ?? 0) >= THRESHOLDS.rain_24h_mm || (a.rain_next24_mm ?? 0) >= THRESHOLDS.rain_24h_mm;
      ev.push({ source: "Open-Meteo (ECMWF/ICON/GFS)", group: "meteorologi", metric: "Curah hujan lalu dan prakiraan", value: "Hujan 24j: " + mmf(a.rain_past24_mm) + " · 6j ke depan: " + mmf(a.rain_next6_mm) + " · 24j ke depan: " + mmf(a.rain_next24_mm), observed_at: telAt, url: "https://api.open-meteo.com/v1/forecast?latitude=" + a.lat.toFixed(2) + "&longitude=" + a.lon.toFixed(2) + "&hourly=precipitation", triggered: trig, intensity: clamp(Math.max((a.rain_next6_mm ?? 0) / 40, ((a.rain_past24_mm ?? 0) + (a.rain_next24_mm ?? 0)) / 100)) }); if (trig) flags.push("hujan_lebat"); }
    const q = quakes.map((x) => ({ ...x, km: Math.round(haversine(a.lat, a.lon, x.lat, x.lon) / 1000) })).filter((x) => x.km <= THRESHOLDS.quake_km).sort((x, y) => y.magnitude - x.magnitude)[0];
    if (q) { ev.push({ source: "BMKG TEWS", group: "seismik", metric: "Gempa M5+ / dirasakan ≤150 km, 72 jam", value: "M" + q.magnitude + " · " + q.km + " km · " + q.location + (q.felt ? " · dirasakan " + q.felt : ""), observed_at: q.occurred_at, url: q.shakemap_url || "https://www.bmkg.go.id/gempabumi/gempabumi-terkini", triggered: true, intensity: clamp((q.magnitude - 4.5) / 2) * clamp(1 - q.km / 200) }); flags.push("gempa"); }
    if (!flags.length) continue;
    const hzs = [...new Set([...Object.keys(a.types || {}).map((k) => TYPE_LABEL[k] || k), ...(flags.some((f) => f === "debit_tinggi" || f === "hujan_lebat") ? ["banjir"] : []), ...(q ? ["gempa"] : [])])];
    cands.push({ key: a.key, name: a.name, province: null, lat: a.lat, lon: a.lon, hazard_score: a.score, hazards: hzs, evidence: ev, flags });
  }
  // quakes far from any monitored area become their own region
  for (const x of quakes) if (!cands.some((c) => haversine(c.lat, c.lon, x.lat, x.lon) < THRESHOLDS.quake_km * 1000)) {
    const name = String(x.location || "").replace(/^\d+\s*km\s+\w+\s+/i, "").replace(/-/g, " ") || "Gempa " + x.magnitude;
    cands.push({ key: "q:" + x.id, name: "Sekitar " + name.replace(/\b\w/g, (m: string) => m.toUpperCase()).replace(/\b(\w)(\w*)\b/g, (_m: string, a: string, b: string) => a + b.toLowerCase()), province: null, lat: x.lat, lon: x.lon, hazard_score: Math.round(clamp((x.magnitude - 4.5) / 2) * 60), hazards: ["gempa"],
      evidence: [{ source: "BMKG TEWS", group: "seismik", metric: "Gempa M5+ / dirasakan, 72 jam", value: "M" + x.magnitude + " · kedalaman " + x.depth_km + " km · " + x.location + (x.felt ? " · dirasakan " + x.felt : "") + (x.tsunami ? " · " + x.tsunami : ""), observed_at: x.occurred_at, url: x.shakemap_url || "https://www.bmkg.go.id/gempabumi/gempabumi-terkini", triggered: true, intensity: clamp((x.magnitude - 4.5) / 2) }], flags: ["gempa"] });
  }
  cands.sort((a, b) => b.flags.length - a.flags.length || b.hazard_score - a.hazard_score);
  return { cands, scanned: hz.areas.length, quakes: quakes.length, pb: hz.petabencana_48h, comm: comm.length, telAt, ms: Date.now() - t0 };
}

// ---------- stage 2: SEARCH (Copernicus CDSE STAC + hourly trajectory) ----------
function inPoly(lon: number, lat: number, g: any) { const rings = g?.type === "MultiPolygon" ? g.coordinates.map((p: any) => p[0]) : g ? [g.coordinates[0]] : [];
  return rings.some((r: number[][]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c; } return c; }); }
async function search(env: Env, ctx: ExecutionContext, c: Cand) {
  const k = c.lat.toFixed(1) + "," + c.lon.toFixed(1); const bb = [c.lon - 0.05, c.lat - 0.05, c.lon + 0.05, c.lat + 0.05].map((x) => x.toFixed(3)).join(",");
  const dt = iso(Date.now() - 12 * 86400_000).slice(0, 19) + "Z/" + iso(Date.now()).slice(0, 19) + "Z";
  const stac = (col: string) => cached(env, ctx, "stacpt:" + col + ":" + k, 30 * 60_000, 12 * 3600_000, () => fetchJson("cdse_stac", "https://stac.dataspace.copernicus.eu/v1/search?collections=" + col + "&bbox=" + bb + "&datetime=" + encodeURIComponent(dt) + "&limit=12&sortby=-datetime", {}, 15000));
  const [s1, s2, om] = await Promise.allSettled([stac("sentinel-1-grd"), stac("sentinel-2-l2a"),
    cached(env, ctx, "omtr:" + k, 15 * 60_000, 3 * 3600_000, () => fetchJson("open_meteo", "https://api.open-meteo.com/v1/forecast?latitude=" + c.lat.toFixed(2) + "&longitude=" + c.lon.toFixed(2) + "&hourly=precipitation,precipitation_probability&forecast_hours=6&timezone=Asia%2FJakarta", {}, 8000))]);
  const pick = (r: PromiseSettledResult<any>) => r.status === "fulfilled" ? ((r.value.data.features || []) as any[]).filter((f) => inPoly(c.lon, c.lat, f.geometry)) : null;
  const S1 = pick(s1), S2 = pick(s2); const l1 = S1?.[0], l2 = S2?.find((f: any) => (f.properties["eo:cloud_cover"] ?? 100) < 60) || S2?.[0];
  const browser = "https://browser.dataspace.copernicus.eu/?zoom=11&lat=" + c.lat.toFixed(3) + "&lng=" + c.lon.toFixed(3);
  if (S1 || S2) {
    const last = [l1, l2].filter(Boolean).sort((a: any, b: any) => String(b.properties.datetime).localeCompare(String(a.properties.datetime)))[0];
    const fresh = last ? Date.now() - Date.parse(last.properties.datetime) < 5 * 86400_000 : false;
    c.evidence.push({ source: "Copernicus CDSE STAC (Sentinel-1 SAR / Sentinel-2)", group: "satelit", metric: "Lintasan satelit di titik, 12 hari",
      value: (l1 ? "S1 " + l1.properties.datetime.slice(0, 16).replace("T", " ") + " UTC (" + (l1.properties["sat:orbit_state"] || "-") + ", " + S1!.length + " scene)" : "S1 belum melintas") + " · " + (l2 ? "S2 " + l2.properties.datetime.slice(0, 10) + " awan " + Math.round(l2.properties["eo:cloud_cover"] ?? 0) + "%" : "S2 belum ada"),
      observed_at: last?.properties.datetime || null, url: browser, triggered: fresh, intensity: fresh ? 1 : 0.4 });
  }
  let traj: any = null;
  if (om.status === "fulfilled") { const h = om.value.data.hourly || {}; const pts = (h.time || []).map((t: string, i: number) => ({ t, mm: h.precipitation?.[i] ?? 0, p: h.precipitation_probability?.[i] ?? null }));
    const peak = pts.reduce((m: any, x: any) => (x.mm > (m?.mm ?? -1) ? x : m), null); traj = { hours: pts, peak, total: +pts.reduce((s: number, x: any) => s + x.mm, 0).toFixed(1), at: iso(om.value.at) }; }
  const mitigation = await mitigationProfile(env, ctx, c.lat, c.lon).catch(() => null);
  return { s1: S1?.length ?? null, s2: S2?.length ?? null, scene: l1?.id || l2?.id || null, traj, mitigation };
}

// ---------- stage 3: VALIDATE ----------
const W: Record<string, number> = { lapangan: 30, hidrologi: 25, meteorologi: 25, seismik: 30, satelit: 10 };
function validate(c: Cand) {
  const groups = new Map<string, number>();
  for (const e of c.evidence) if (e.triggered) groups.set(e.group, Math.max(groups.get(e.group) || 0, e.intensity));
  const indep = [...groups.keys()].filter((g) => g !== "satelit");
  // deterministic: weighted share of independent source groups that fired, scaled by measured intensity (min 0.5 once fired)
  const present = [...new Set(c.evidence.map((e) => e.group))];
  const denom = present.reduce((s, g) => s + W[g], 0) || 1;
  const conf = Math.round((([...groups.entries()].reduce((s, [g, i]) => s + W[g] * (0.5 + 0.5 * i), 0)) / denom) * 100);
  const level = indep.length >= 3 || (indep.length >= 2 && groups.has("lapangan")) ? "Terkonfirmasi multi-sumber" : indep.length >= 2 ? "Indikasi dini terpantau" : "Pantauan preventif";
  let sev = indep.length >= 3 && conf >= 70 ? 3 : conf >= 55 && indep.length >= 2 ? 2 : conf >= 30 || groups.has("lapangan") ? 1 : 0;
  if (c.hazard_score >= 75) sev = Math.max(sev, 3); else if (c.hazard_score >= 55) sev = Math.max(sev, 2); else if (c.hazard_score >= 35) sev = Math.max(sev, 1);
  return { confidence: Math.min(100, conf), corroboration: level, severity: SEV[sev], groups: indep, satellite: groups.has("satelit") };
}
function guidance(c: Cand, v: ReturnType<typeof validate>, traj: any) {
  const ev = c.evidence.filter((e) => e.triggered && e.group !== "satelit");
  const hz = c.hazards.slice(0, 2).join(" & ") || "bencana";
  const short = (e: Ev) => e.group === "lapangan" ? e.value.split(" (")[0].split(" · ")[0] + (e.source.startsWith("PetaBencana") ? " PetaBencana" : " warga terverifikasi")
    : e.group === "hidrologi" ? "debit sungai " + e.value.replace("persentil ", "P") : e.group === "meteorologi" ? "hujan " + e.value + " (24j lalu/6j/24j)" : e.group === "seismik" ? "gempa " + e.value.split(" · ").slice(0, 2).join(" · ") : e.value;
  const headline = SEV_LABEL[v.severity] + " " + hz + " · " + c.name + " — " + ev.slice(0, 3).map(short).join(", ");
  const acts: string[] = [];
  if (c.flags.includes("debit_tinggi")) acts.push("Debit sungai di atas persentil " + THRESHOLDS.river_pct + ": jauhi bantaran, siapkan tas siaga dan dokumen di tempat tinggi.");
  if (c.flags.includes("hujan_lebat") || (traj?.peak?.mm ?? 0) >= 5) acts.push("Hujan " + (traj?.peak ? "puncak " + traj.peak.mm + " mm/jam sekitar " + String(traj.peak.t).slice(11, 16) + " WIB" : "lebat") + ": bersihkan saluran dan pantau genangan di jalan rendah.");
  if (c.flags.includes("laporan_petabencana") || c.flags.includes("laporan_warga")) acts.push("Sudah ada laporan kejadian di sekitar: hindari area terdampak dan ikuti arahan BPBD setempat.");
  if (c.flags.includes("gempa")) acts.push("Waspadai gempa susulan: periksa retakan bangunan sebelum masuk, jauhi tebing curam.");
  if (!acts.length) acts.push("Pantau kanal resmi BMKG dan BPBD setempat.");
  return { headline: headline.slice(0, 220), action: acts.slice(0, 3).join(" ") };
}

// ---------- full run (stages 1-4) ----------
export async function proactiveRun(env: Env, ctx0: any, trigger: string, nextRunAt: number | null) {
  const ctx = ctxOf(ctx0); const id = uid(); const started = Date.now();
  const trace: any[] = [];
  let mode = aiStatus(env).label;
  try {
    const d = await detect(env, ctx);
    trace.push({ stage: "deteksi", label: "Deteksi", count: d.cands.length, ms: d.ms, detail: d.scanned + " area dipindai · " + d.quakes + " gempa M5+/dirasakan · " + d.pb + " laporan PetaBencana 48 jam · " + d.comm + " laporan warga terverifikasi", sources: ["Open-Meteo", "GloFAS", "BMKG TEWS", "PetaBencana.id", "Laporan warga MitiGaze"], at: d.telAt });
    const top = d.cands.slice(0, 8); const t1 = Date.now();
    const found = await Promise.all(top.map((c) => search(env, ctx, c).catch(() => null)));
    const withScene = found.filter((f) => f?.scene).length;
    trace.push({ stage: "telusuri", label: "Telusuri", count: top.length, ms: Date.now() - t1, detail: top.length + " area teratas ditelusuri ke Copernicus CDSE STAC (Sentinel-1/2) + lintasan hujan per jam Open-Meteo + DEM elevasi & riwayat debit 365 hari (profil mitigasi struktural) · " + withScene + " area punya lintasan satelit 12 hari", sources: ["Copernicus CDSE STAC", "Open-Meteo hourly"] });
    const t2 = Date.now(); const val = top.map((c, i) => { const v = validate(c); return { c, v, f: found[i], g: guidance(c, v, found[i]?.traj) }; });
    const keep = val.filter((x) => x.v.confidence >= 25 || x.c.flags.includes("laporan_petabencana") || x.c.flags.includes("gempa"));
    if (aiCfg(env).enabled && keep.length) { try { const { g } = await gatewayJson(env, { tugas: "Tulis 1 judul + 1 tindakan preventif per area, hanya dari bukti", area: keep.map((x) => ({ nama: x.c.name, tingkat: x.v.severity, bukti: x.c.evidence.filter((e) => e.triggered).map((e) => e.metric + ": " + e.value) })) });
      if (Array.isArray(g?.areas)) { g.areas.forEach((a: any, i: number) => { if (keep[i] && a?.headline) keep[i].g = { headline: String(a.headline).slice(0, 220), action: String(a.action || keep[i].g.action).slice(0, 400) }; }); mode = "AI Gateway"; } } catch {} }
    const multi = keep.filter((x) => x.v.corroboration === "Terkonfirmasi multi-sumber").length;
    trace.push({ stage: "validasi", label: "Validasi", count: keep.length, ms: Date.now() - t2, detail: keep.length + " lolos validasi silang · " + multi + " terkonfirmasi multi-sumber · " + (top.length - keep.length) + " disaring (bukti tunggal lemah)", sources: ["Bobot sumber: lapangan 30 · hidrologi 25 · meteorologi 25 · seismik 30 · satelit 10"] });
    // stage 4: notify (dedupe by fingerprint, emit only on new or escalation)
    const t3 = Date.now(); let emitted = 0, updated = 0; const nowS = iso(Date.now());
    for (const x of keep) {
      x.c.province = await province(env, ctx, x.c);
      const fp = x.c.key + "|" + [...x.c.hazards].sort().join("+");
      const prev = await one(env, "SELECT id, severity, created_at FROM proactive_advisories WHERE fingerprint=? AND updated_at > ? ORDER BY updated_at DESC LIMIT 1", fp, iso(Date.now() - 24 * 3600_000));
      const stage = { deteksi: x.c.flags, telusuri: x.f ? { sentinel1_scenes: x.f.s1, sentinel2_scenes: x.f.s2, scene: x.f.scene, rain_trajectory: x.f.traj, mitigation: x.f.mitigation } : null, validasi: { corroboration: x.v.corroboration, groups: x.v.groups, satellite: x.v.satellite, hazard_score: x.c.hazard_score } };
      const args = [id, x.c.name, x.c.province, +x.c.lat.toFixed(4), +x.c.lon.toFixed(4), x.v.severity, JSON.stringify(stage), x.g.headline, x.g.action, JSON.stringify(x.c.evidence.map(({ intensity, ...e }) => e)), x.v.confidence];
      if (!prev) { await run(env, "INSERT INTO proactive_advisories(run_id, region_name, province, lat, lon, severity, stage_summary_json, headline, preventive_action, evidence_sources_json, confidence_score, id, status, created_at, updated_at, notified_at, fingerprint, corroboration) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", ...args, uid(), "baru", nowS, nowS, nowS, fp, x.v.corroboration); emitted++; }
      else { const esc = SEV.indexOf(x.v.severity as any) > SEV.indexOf(prev.severity);
        await run(env, "UPDATE proactive_advisories SET run_id=?, region_name=?, province=?, lat=?, lon=?, severity=?, stage_summary_json=?, headline=?, preventive_action=?, evidence_sources_json=?, confidence_score=?, status=?, updated_at=?, notified_at=CASE WHEN ? THEN ? ELSE notified_at END, corroboration=? WHERE id=?", ...args, esc ? "eskalasi" : "berlangsung", nowS, esc ? 1 : 0, nowS, x.v.corroboration, prev.id);
        if (esc) emitted++; else updated++; }
    }
    // advisories not re-detected for 3h are closed (de-escalation)
    const closed = (await run(env, "UPDATE proactive_advisories SET status='selesai' WHERE status<>'selesai' AND updated_at < ?", iso(Date.now() - 3 * 3600_000)))?.meta?.changes || 0;
    trace.push({ stage: "notifikasi", label: "Notifikasi", count: emitted, ms: Date.now() - t3, detail: emitted + " notifikasi baru/eskalasi · " + updated + " peringatan berjalan diperbarui tanpa notifikasi ulang · " + closed + " ditutup (tidak terdeteksi lagi 3 jam)", sources: ["Notifikasi browser/PWA", "Feed /api/v2/proactive/feed"] });
    await run(env, "INSERT INTO proactive_runs(id, started_at, finished_at, trigger_type, regions_scanned, anomalies_detected, validated_count, notifications_emitted, next_run_at, pipeline_trace_json, engine_mode, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      id, iso(started), iso(Date.now()), trigger, d.scanned, d.cands.length, keep.length, emitted, nextRunAt ? iso(nextRunAt) : null, JSON.stringify(trace), mode, "ok");
    await run(env, "DELETE FROM proactive_runs WHERE started_at < ?", iso(Date.now() - 14 * 86400_000));
    return { id, ok: true, regions_scanned: d.scanned, anomalies_detected: d.cands.length, validated_count: keep.length, notifications_emitted: emitted, ms: Date.now() - started };
  } catch (e: any) {
    trace.push({ stage: "galat", label: "Galat", count: 0, detail: String(e?.message || e).slice(0, 160) });
    await run(env, "INSERT INTO proactive_runs(id, started_at, finished_at, trigger_type, regions_scanned, anomalies_detected, validated_count, notifications_emitted, next_run_at, pipeline_trace_json, engine_mode, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      id, iso(started), iso(Date.now()), trigger, 0, 0, 0, 0, nextRunAt ? iso(nextRunAt) : null, JSON.stringify(trace), mode, "error").catch(() => undefined);
    return { id, ok: false, error: String(e?.message || e).slice(0, 160) };
  }
}

const SEV_RANK = "CASE severity WHEN 'bahaya' THEN 3 WHEN 'siaga' THEN 2 WHEN 'waspada' THEN 1 ELSE 0 END";
const adv = (r: any) => ({ id: r.id, run_id: r.run_id, region_name: r.region_name, province: r.province, lat: r.lat, lon: r.lon, severity: r.severity, severity_label: SEV_LABEL[r.severity] || r.severity, status: r.status, corroboration: r.corroboration,
  headline: r.headline, preventive_action: r.preventive_action, confidence_score: r.confidence_score, created_at: r.created_at, updated_at: r.updated_at, notified_at: r.notified_at, fingerprint: r.fingerprint,
  stage_summary: JSON.parse(r.stage_summary_json || "null"), evidence_sources: JSON.parse(r.evidence_sources_json || "[]") });
const runOut = (r: any) => ({ ...r, pipeline_trace: JSON.parse(r.pipeline_trace_json || "[]"), pipeline_trace_json: undefined });

export async function proactiveFeed(env: Env, since: string | null, alarmAt: number | null) {
  const [advs, runs, tot] = await Promise.all([
    all(env, "SELECT * FROM proactive_advisories WHERE status<>'selesai' ORDER BY " + SEV_RANK + " DESC, confidence_score DESC, updated_at DESC LIMIT 40"),
    all(env, "SELECT * FROM proactive_runs ORDER BY started_at DESC LIMIT 12"),
    one(env, "SELECT count(*) n FROM proactive_advisories"),
  ]);
  const sinceOk = since && !isNaN(Date.parse(since)) ? iso(Date.parse(since)) : null;
  const fresh = sinceOk ? advs.filter((a: any) => a.notified_at && a.notified_at > sinceOk) : [];
  return { generated_at: iso(Date.now()), engine: engineInfo(runs[0], alarmAt, tot?.n || 0), advisories: advs.map(adv), runs: runs.map(runOut), latest_run: runs[0] ? runOut(runs[0]) : null,
    since: sinceOk, new_count: fresh.length, new_ids: fresh.map((a: any) => a.id), thresholds: THRESHOLDS, method: "Deteksi → Telusuri → Validasi → Notifikasi, otomatis tiap 15 menit. Skor keyakinan = bobot kelompok sumber independen yang terpicu × intensitas terukur." };
}
function engineInfo(last: any, alarmAt: number | null, total: number) {
  const next = alarmAt || (last?.next_run_at ? Date.parse(last.next_run_at) : null);
  return { schedule: "tiap 15 menit", period_min: 15, scheduler: "Pemindaian otomatis", alarm_active: !!alarmAt, last_run_at: last?.finished_at || null, last_status: last?.status || null, last_trigger: last?.trigger_type || null,
    next_run_at: next ? iso(next) : null, engine_mode: last?.engine_mode || "Mode Resilien", total_advisories: total,
    sources: ["Open-Meteo", "GloFAS v4", "BMKG TEWS", "PetaBencana.id", "Copernicus CDSE STAC (Sentinel-1/2)", "Laporan warga MitiGaze"] };
}
export async function proactiveStatus(env: Env, alarmAt: number | null) {
  const [last, tot, act, runs24] = await Promise.all([one(env, "SELECT * FROM proactive_runs ORDER BY started_at DESC LIMIT 1"), one(env, "SELECT count(*) n FROM proactive_advisories"),
    all(env, "SELECT severity, count(*) n FROM proactive_advisories WHERE status<>'selesai' GROUP BY severity"), one(env, "SELECT count(*) n FROM proactive_runs WHERE started_at > ?", iso(Date.now() - 24 * 3600_000))]);
  return { ...engineInfo(last, alarmAt, tot?.n || 0), active_advisories: Object.fromEntries(act.map((r: any) => [r.severity, r.n])), active_total: act.reduce((s: number, r: any) => s + r.n, 0), runs_24h: runs24?.n || 0,
    last_run: last ? { id: last.id, regions_scanned: last.regions_scanned, anomalies_detected: last.anomalies_detected, validated_count: last.validated_count, notifications_emitted: last.notifications_emitted, engine_mode: last.engine_mode, trigger_type: last.trigger_type, started_at: last.started_at, finished_at: last.finished_at } : null,
    pipelines_active: 6, time: iso(Date.now()) };
}
