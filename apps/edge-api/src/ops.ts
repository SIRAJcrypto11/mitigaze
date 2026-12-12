// MitiGaze v3 operations layer: national live hazard monitor, progressive levels 0-3 with real de-escalation,
// silent satellite + telemetry cross-check for community reports, role-based triage, audit trail, AI operational briefing.
import { Env, haversine, fetchJson, kvGet, kvSet, all, one, run, uid, aiCfg, gatewayJson, aiStatus, HttpError } from "./core";
import { cached, quakesV2, floodsV2 } from "./live";

export const RANK: Record<string, number> = { public: 0, citizen: 1, volunteer: 2, official: 3, admin: 4, owner: 5 };
export const ROLE_LABEL: Record<string, string> = { citizen: "Warga", volunteer: "Relawan", official: "Petugas BPBD", admin: "Admin BPBD", owner: "Owner" };
const iso = (t: number) => new Date(t).toISOString();
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const LV = ["normal", "waspada", "siaga", "bahaya"];
const LVL_LABEL: Record<string, string> = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", bahaya: "Bahaya" };
const TYPE_LABEL: Record<string, string> = { flood: "banjir", earthquake: "gempa", wind: "angin kencang", haze: "kabut asap", volcano: "gunung api", fire: "kebakaran" };

// Province capitals + flood-prone metros: fixed rainfall/river grid so heavy rain shows up even without reports.
const GRID: [string, number, number][] = [["Jakarta", -6.2, 106.85], ["Bandung", -6.92, 107.61], ["Semarang", -6.99, 110.42], ["Surabaya", -7.25, 112.75], ["Bengkulu", -3.8, 102.27], ["Medan", 3.6, 98.67], ["Padang", -0.95, 100.35], ["Makassar", -5.14, 119.42], ["Palembang", -2.98, 104.75], ["Denpasar", -8.65, 115.22], ["Pekanbaru", 0.51, 101.45], ["Samarinda", -0.5, 117.15], ["Banjarmasin", -3.32, 114.59], ["Manado", 1.48, 124.84], ["Bandar Lampung", -5.43, 105.26], ["Pontianak", -0.03, 109.33], ["Jambi", -1.61, 103.61], ["Banda Aceh", 5.55, 95.32], ["Mataram", -8.58, 116.12], ["Kupang", -10.17, 123.6], ["Ambon", -3.7, 128.18], ["Jayapura", -2.53, 140.72], ["Palu", -0.9, 119.87], ["Yogyakarta", -7.8, 110.37]];

async function multiTelemetry(env: Env, ctx: ExecutionContext, pts: { lat: number; lon: number }[], key: string) {
  const la = pts.map((p) => p.lat.toFixed(2)).join(","), lo = pts.map((p) => p.lon.toFixed(2)).join(",");
  const yearAgo = iso(Date.now() - 365 * 86400_000).slice(0, 10), wk = iso(Date.now() + 6 * 86400_000).slice(0, 10);
  const [w, f] = await Promise.allSettled([
    cached(env, ctx, "omx:" + key, 15 * 60_000, 3 * 3600_000, () => fetchJson("open_meteo", "https://api.open-meteo.com/v1/forecast?latitude=" + la + "&longitude=" + lo + "&hourly=precipitation&past_hours=24&forecast_hours=24&timezone=Asia%2FJakarta", {}, 10000)),
    cached(env, ctx, "gfx:" + key, 3 * 3600_000, 48 * 3600_000, () => fetchJson("glofas", "https://flood-api.open-meteo.com/v1/flood?latitude=" + la + "&longitude=" + lo + "&daily=river_discharge&start_date=" + yearAgo + "&end_date=" + wk, {}, 12000)),
  ]);
  const W = w.status === "fulfilled" ? (Array.isArray(w.value.data) ? w.value.data : [w.value.data]) : [];
  const F = f.status === "fulfilled" ? (Array.isArray(f.value.data) ? f.value.data : [f.value.data]) : [];
  const today = iso(Date.now()).slice(0, 10);
  return { at: w.status === "fulfilled" ? iso(w.value.at) : null, rows: pts.map((_, i) => {
    const h: number[] = W[i]?.hourly?.precipitation || []; const past24 = h.length ? +h.slice(0, 24).reduce((s, x) => s + (x || 0), 0).toFixed(1) : null; const next24 = h.length ? +h.slice(24).reduce((s, x) => s + (x || 0), 0).toFixed(1) : null;
    const next6 = h.length ? +h.slice(24, 30).reduce((s, x) => s + (x || 0), 0).toFixed(1) : null;
    let pct: number | null = null, peak: number | null = null; const t: string[] = F[i]?.daily?.time || [], v: number[] = F[i]?.daily?.river_discharge || [];
    const past = v.filter((x, j) => t[j] < today && x != null).sort((a, b) => a - b); const fut = v.filter((x, j) => t[j] >= today && x != null);
    if (past.length > 30 && fut.length) { peak = Math.max(...fut); pct = Math.round((past.filter((p) => p <= peak!).length / past.length) * 100); }
    return { past24, next24, next6, river_pct: pct, river_peak_m3s: peak == null ? null : +peak.toFixed(1) };
  }) };
}

// ---------- national hazard monitor (levels 0-3 + de-escalation, all live) ----------
export async function hazards(env: Env, ctx: ExecutionContext) {
  const h = await cached(env, ctx, "hazards3", 5 * 60_000, 2 * 3600_000, async () => {
    const [Q, P] = await Promise.all([quakesV2(env, ctx).catch(() => null), floodsV2(env, ctx).catch(() => null)]);
    const cutoff = Date.now() - 48 * 3600_000;
    const pb = ((P?.data?.reports?.features || []) as any[]).filter((f) => Date.parse(f.properties.created_at) > cutoff);
    const comm = await all(env, "SELECT lat, lon, type, created_at FROM reports WHERE created_at > ? AND status NOT IN ('rejected')", iso(cutoff)).catch(() => [] as any[]);
    const clusters = new Map<string, any>();
    for (const f of pb) { const city = String(f.properties.city || "Lokasi tanpa kota").replace(/^KOTA /, "Kota ").toLowerCase(); const [lon, lat] = f.geometry.coordinates;
      const c = clusters.get(city) || { key: "pb:" + city, name: city.replace(/\b\w/g, (m: string) => m.toUpperCase()), lat: 0, lon: 0, n: 0, types: {} as Record<string, number>, latest: "", samples: [] as any[] };
      c.lat += lat; c.lon += lon; c.n++; const ty = f.properties.disaster_type || "flood"; c.types[ty] = (c.types[ty] || 0) + 1; if (f.properties.created_at > c.latest) c.latest = f.properties.created_at;
      if (c.samples.length < 2) c.samples.push({ text: f.properties.text, url: f.properties.url, at: f.properties.created_at, depth_cm: f.properties.depth_cm }); clusters.set(city, c); }
    const areas: any[] = [...clusters.values()].map((c) => ({ ...c, lat: c.lat / c.n, lon: c.lon / c.n, source: "PetaBencana.id" }));
    for (const [name, lat, lon] of GRID) if (!areas.some((a) => haversine(a.lat, a.lon, lat, lon) < 40000)) areas.push({ key: "grid:" + name.toLowerCase(), name, lat, lon, n: 0, types: {}, latest: null, samples: [], source: "Grid kota MitiGaze" });
    const tel = await multiTelemetry(env, ctx, areas.map((a) => ({ lat: a.lat, lon: a.lon })), "h" + Math.floor(Date.now() / 900_000) + ":" + areas.length);
    const quakes = ((Q?.data || []) as any[]).filter((x) => Date.now() - Date.parse(x.occurred_at) < 72 * 3600_000);
    const prev = (await kvGet(env, "lvl3:state").catch(() => null))?.v || {};
    const hist: any[] = (await kvGet(env, "lvl3:hist").catch(() => null))?.v || [];
    const next: Record<string, any> = {};
    const out = areas.map((a, i) => {
      const t = tel.rows[i] || {} as any; const commN = comm.filter((c: any) => haversine(a.lat, a.lon, c.lat, c.lon) < 25000).length;
      const rain = (t.past24 ?? 0) + (t.next24 ?? 0);
      const s = 0.4 * clamp((a.n + commN) / 4) + 0.35 * clamp(rain / 80) + 0.25 * clamp(((t.river_pct ?? 50) - 50) / 45);
      const lvl = s >= 0.75 ? 3 : s >= 0.55 ? 2 : s >= 0.35 ? 1 : 0;
      const p = prev[a.key]; let trend = "baru"; let deesc: any = null;
      if (p) { trend = lvl > p.l ? "naik" : lvl < p.l ? "turun" : "stabil"; if (lvl < p.l) { deesc = { from: LV[p.l], to: LV[lvl], at: iso(Date.now()) }; hist.unshift({ area: a.name, from: LV[p.l], to: LV[lvl], at: deesc.at, kind: "de-eskalasi" }); }
        else if (lvl > p.l) hist.unshift({ area: a.name, from: LV[p.l], to: LV[lvl], at: iso(Date.now()), kind: "eskalasi" }); else if (p.d) deesc = p.d; }
      next[a.key] = { l: lvl, d: lvl < (p?.l ?? 0) ? deesc : lvl === p?.l ? p?.d || null : null, since: p && p.l === lvl ? p.since : iso(Date.now()) };
      const why: string[] = [];
      if (a.n) why.push(a.n + " laporan PetaBencana 48 jam (" + Object.entries(a.types).map(([k, v]) => (TYPE_LABEL[k] || k) + " " + v).join(", ") + ")");
      if (commN) why.push(commN + " laporan warga MitiGaze");
      if (t.past24 != null) why.push("hujan " + String(t.past24).replace(".", ",") + " → " + String(t.next24).replace(".", ",") + " mm (24 jam lalu → 24 jam ke depan)");
      if (t.river_pct != null) why.push("debit sungai persentil " + t.river_pct);
      return { key: a.key, name: a.name, lat: +a.lat.toFixed(4), lon: +a.lon.toFixed(4), level: LV[lvl], level_num: lvl, label: LVL_LABEL[LV[lvl]], score: Math.round(s * 100), trend, since: next[a.key].since, deescalated: next[a.key].d,
        reports_48h: a.n, community_48h: commN, types: a.types, latest_report: a.latest, samples: a.samples, rain_past24_mm: t.past24, rain_next24_mm: t.next24, rain_next6_mm: t.next6, river_pct: t.river_pct, river_peak_m3s: t.river_peak_m3s, why, source: a.source };
    }).sort((x, y) => y.score - x.score);
    await kvSet(env, "lvl3:state", next).catch(() => undefined); await kvSet(env, "lvl3:hist", hist.slice(0, 60)).catch(() => undefined);
    return { generated_at: iso(Date.now()), telemetry_at: tel.at, method: "Skor area 0-100: laporan 48 jam (40%), hujan 24 jam lalu + 24 jam ke depan Open-Meteo (35%), persentil debit GloFAS (25%). Level Waspada/Siaga/Bahaya pada skor 35/55/75.",
      areas: out, active: out.filter((a) => a.level_num >= 1), transitions: hist.slice(0, 20),
      quakes_72h: quakes.slice(0, 10), significant_quakes: quakes.filter((x) => x.magnitude >= 5 || x.felt).slice(0, 8), petabencana_48h: pb.length, petabencana_floods_active: (P?.data?.floods?.features || []).length };
  });
  return { ...h.data, cache: h.cache };
}

// ---------- AI operational briefing (grounded, PII-free) ----------
export async function briefing(env: Env, ctx: ExecutionContext) {
  const hz = await hazards(env, ctx);
  const top = hz.active.slice(0, 3); const q = hz.significant_quakes[0];
  const pending = (await one(env, "SELECT count(*) n FROM reports WHERE status IN ('pending','field_confirmed','flagged')"))?.n || 0;
  const headline = top.length ? hz.active.length + " area di level Waspada ke atas. Tertinggi: " + top[0].name + " (" + top[0].label + ", skor " + top[0].score + ")." : "Tidak ada area di atas Normal pada pantauan saat ini.";
  const focus = top.map((a: any) => a.name + ": " + a.why.slice(0, 2).join("; ") + ".");
  if (q) focus.push("Gempa M" + q.magnitude + " " + q.location + (q.felt ? " (dirasakan " + q.felt + ")" : "") + ".");
  const actions = [
    ...(top[0] ? ["Hubungi BPBD " + top[0].name + " untuk konfirmasi lapangan dan kesiapan posko."] : []),
    ...(top.some((a: any) => (a.rain_next24_mm ?? 0) >= 20) ? ["Hujan ≥20 mm diprakirakan 24 jam ke depan di area teratas: siagakan pompa dan pantau titik genangan."] : []),
    ...(pending ? [pending + " laporan warga menunggu triase: tinjau dengan hasil cek satelit."] : ["Antrean laporan warga kosong."]),
  ];
  let b: any = { mode: "Mode Resilien", model: "rules-v3", headline, focus, actions, grounded_on: ["petabencana", "open_meteo", "glofas", "bmkg"], generated_at: iso(Date.now()) };
  if (aiCfg(env).enabled) { try { const { g } = await gatewayJson(env, { tugas: "briefing operasional BPBD", area: top.map((a: any) => ({ nama: a.name, level: a.level, alasan: a.why })), gempa: q ? { m: q.magnitude, lokasi: q.location } : null, antrean: pending });
    if (g?.headline) b = { ...b, mode: "AI Gateway", model: aiStatus(env).model, headline: String(g.headline).slice(0, 240), actions: (g.actions || actions).slice(0, 4) }; } catch {} }
  return { ...b, pending_reports: pending, active_areas: hz.active.length, hazards_at: hz.generated_at };
}

// ---------- silent satellite + telemetry cross-check ----------
function inPoly(lon: number, lat: number, g: any) { const rings = g.type === "MultiPolygon" ? g.coordinates.map((p: any) => p[0]) : [g.coordinates[0]];
  return rings.some((r: number[][]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c; } return c; }); }
export async function crosscheck(env: Env, ctx: ExecutionContext, r: any) {
  const lat = r.lat, lon = r.lon, k = lat.toFixed(1) + "," + lon.toFixed(1); const t0 = Date.now();
  const bb = [lon - 0.05, lat - 0.05, lon + 0.05, lat + 0.05].map((x) => x.toFixed(3)).join(",");
  const dt = iso(Date.now() - 12 * 86400_000).slice(0, 19) + "Z/" + iso(Date.now()).slice(0, 19) + "Z";
  const stac = (c: string) => cached(env, ctx, "stacpt:" + c + ":" + k, 30 * 60_000, 12 * 3600_000, () => fetchJson("cdse_stac", "https://stac.dataspace.copernicus.eu/v1/search?collections=" + c + "&bbox=" + bb + "&datetime=" + encodeURIComponent(dt) + "&limit=12&sortby=-datetime", {}, 15000));
  const [s1, s2, wx, P, Q] = await Promise.allSettled([stac("sentinel-1-grd"), stac("sentinel-2-l2a"),
    cached(env, ctx, "ompt:" + k, 10 * 60_000, 3 * 3600_000, () => fetchJson("open_meteo", "https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(2) + "&longitude=" + lon.toFixed(2) + "&hourly=precipitation&past_hours=24&forecast_hours=6&timezone=Asia%2FJakarta", {}, 8000)),
    floodsV2(env, ctx), quakesV2(env, ctx)]);
  const scenes = (x: PromiseSettledResult<any>) => (x.status === "fulfilled" ? (x.value.data.features || []).filter((f: any) => inPoly(lon, lat, f.geometry)) : null);
  const S1 = scenes(s1), S2 = scenes(s2); const h: number[] = wx.status === "fulfilled" ? wx.value.data.hourly?.precipitation || [] : [];
  const rain24 = h.length ? +h.slice(0, 24).reduce((s, x) => s + (x || 0), 0).toFixed(1) : null, rain6 = h.length ? +h.slice(24).reduce((s, x) => s + (x || 0), 0).toFixed(1) : null;
  const pbNear = P.status === "fulfilled" ? (P.value.data.reports.features as any[]).filter((f) => Date.now() - Date.parse(f.properties.created_at) < 48 * 3600_000 && haversine(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0]) < 10000) : [];
  const others = await all(env, "SELECT id, lat, lon, type, created_at FROM reports WHERE id<>? AND created_at > ?", r.id, iso(Date.now() - 48 * 3600_000));
  const dup = others.find((o: any) => o.type === r.type && haversine(lat, lon, o.lat, o.lon) < 300 && Math.abs(Date.parse(o.created_at) - Date.parse(r.created_at)) < 3600_000);
  const near = others.filter((o: any) => haversine(lat, lon, o.lat, o.lon) < 3000).length;
  const hydro = ["banjir", "genangan", "longsor"].includes(r.type);
  const qNear = Q.status === "fulfilled" ? (Q.value.data as any[]).find((x) => haversine(lat, lon, x.lat, x.lon) < 200000 && Date.now() - Date.parse(x.occurred_at) < 72 * 3600_000) : null;
  const lastS1 = S1?.[0]; const lastS2 = S2?.find((f: any) => (f.properties["eo:cloud_cover"] ?? 100) < 60) || S2?.[0];
  const checks = [
    { key: "wilayah", label: "Titik di wilayah Indonesia", ok: lat > -11.5 && lat < 6.5 && lon > 94.5 && lon < 141.5, detail: lat.toFixed(4) + ", " + lon.toFixed(4), w: 10 },
    { key: "sentinel1", label: "Lintasan Sentinel-1 SAR (12 hari)", ok: !!lastS1, detail: S1 == null ? "STAC tidak merespons" : lastS1 ? S1.length + " scene · terakhir " + lastS1.properties.datetime.slice(0, 16).replace("T", " ") + " UTC · " + (lastS1.properties["sat:orbit_state"] || "") : "Belum ada lintasan di titik ini", w: 15, scene: lastS1 ? { id: lastS1.id, at: lastS1.properties.datetime, thumbnail: lastS1.assets?.thumbnail?.href || null } : null },
    { key: "sentinel2", label: "Citra Sentinel-2 optik (12 hari)", ok: !!lastS2, detail: S2 == null ? "STAC tidak merespons" : lastS2 ? lastS2.properties.datetime.slice(0, 10) + " · awan " + Math.round(lastS2.properties["eo:cloud_cover"] ?? 0) + "%" : "Belum ada citra", w: 5, scene: lastS2 ? { id: lastS2.id, at: lastS2.properties.datetime, thumbnail: lastS2.assets?.thumbnail?.href || null } : null },
    hydro ? { key: "hujan", label: "Hujan pendukung (Open-Meteo)", ok: (rain24 ?? 0) >= 5 || (rain6 ?? 0) >= 5, detail: rain24 == null ? "tidak tersedia" : rain24 + " mm 24 jam lalu · " + rain6 + " mm 6 jam ke depan", w: 30 }
      : r.type === "gempa" ? { key: "gempa", label: "Gempa BMKG ≤200 km (72 jam)", ok: !!qNear, detail: qNear ? "M" + qNear.magnitude + " " + qNear.location : "tidak ada", w: 30 }
      : { key: "hujan", label: "Cuaca pendukung (Open-Meteo)", ok: (rain24 ?? 0) >= 2, detail: rain24 == null ? "tidak tersedia" : rain24 + " mm 24 jam lalu", w: 15 },
    { key: "korroborasi", label: "Laporan lain ≤10 km (PetaBencana 48 jam / warga ≤3 km)", ok: pbNear.length + near > 0, detail: pbNear.length + " PetaBencana · " + near + " warga", w: 25 },
    { key: "duplikat", label: "Bukan duplikat (≤300 m, ≤60 menit)", ok: !dup, detail: dup ? "mirip laporan " + dup.id.slice(0, 8) : "unik", w: 15 },
  ];
  const tw = checks.reduce((s, c) => s + c.w, 0); const score = Math.round((checks.reduce((s, c) => s + (c.ok ? c.w : 0), 0) / tw) * 100);
  const verdict = score >= 65 ? "kuat" : score >= 40 ? "perlu_tinjau" : "meragukan";
  const out = { score, verdict, label: verdict === "kuat" ? "Didukung data" : verdict === "perlu_tinjau" ? "Perlu tinjauan" : "Meragukan", checks: checks.map(({ w, ...c }) => c),
    note: "Sentinel menandai lintasan/citra yang mencakup titik. Deteksi genangan SAR membutuhkan pemrosesan scene; keputusan akhir tetap oleh petugas.", mode: "Mode Resilien (rules-v3)", ms: Date.now() - t0, checked_at: iso(Date.now()) };
  await run(env, "UPDATE reports SET ai=?, sat=?, public_visible=CASE WHEN status IN ('verified','resolved') THEN 1 WHEN photo_auth_status='flagged_synthetic' THEN 0 WHEN status='field_confirmed' THEN 1 ELSE ? END WHERE id=?", JSON.stringify(out), lastS1 ? 1 : 0, verdict === "meragukan" ? 0 : 1, r.id);
  return out;
}

// ---------- reports v3 ----------
const STATUS_LABEL: Record<string, string> = { pending: "Menunggu", field_confirmed: "Dikonfirmasi relawan", verified: "Terverifikasi", flagged: "Ditandai", rejected: "Ditolak", resolved: "Selesai" };
export const AID_LABEL: Record<string, string> = { evakuasi: "Evakuasi", air_bersih: "Air bersih", makanan: "Makanan", medis: "Medis", pengungsian: "Pengungsian" };
export const repV3 = (r: any) => ({ id: r.id, report_kind: r.report_kind === "aid" ? "aid" : "hazard", aid_category: r.aid_category || null, aid_label: r.aid_category ? AID_LABEL[r.aid_category] || r.aid_category : null, people_count: r.people_count ?? null, lat: r.lat, lon: r.lon, type: r.type, description: r.description, depth_cm: r.depth_cm ?? (r.confidence > 1 ? r.confidence : null), status: r.status, status_label: STATUS_LABEL[r.status] || r.status,
  created_at: r.created_at, verified_at: r.verified_at, reporter_role: r.reporter_role || null, crosscheck: r.ai ? JSON.parse(r.ai) : null, public_visible: !!r.public_visible, sentinel_pass: !!r.sat,
  photo_url: r.photo_sha256 ? "/api/v2/reports/" + r.id + "/photo" : null, photo_auth_status: r.photo_auth_status || null, photo_auth_score: r.photo_auth_score ?? null, photo_auth_signals: r.photo_auth_signals_json ? JSON.parse(r.photo_auth_signals_json) : null });
// transitions allowed per role
const ACTIONS: Record<string, { to: string; min: string }> = { confirm: { to: "field_confirmed", min: "volunteer" }, verify: { to: "verified", min: "official" }, flag: { to: "flagged", min: "official" }, reject: { to: "rejected", min: "official" }, resolve: { to: "resolved", min: "admin" } };
export async function triage(env: Env, p: { user_id: string | null; role: string }, id: string, b: any) {
  const a = ACTIONS[b.action]; if (!a) throw new HttpError(422, "Aksi tidak dikenal.");
  if ((RANK[p.role] ?? 0) < RANK[a.min]) throw new HttpError(403, "Peran " + (ROLE_LABEL[p.role] || p.role) + " tidak bisa melakukan aksi ini.");
  const r = await one(env, "SELECT * FROM reports WHERE id=?", id); if (!r) throw new HttpError(404, "Laporan tidak ditemukan");
  const note = String(b.note || "").replace(/<[^>]*>/g, "").slice(0, 200) || null; const at = iso(Date.now());
  // a photo flagged as synthetic stays off the public map until an officer (not a volunteer) reviews it
  const held = r.photo_auth_status === "flagged_synthetic" && (RANK[p.role] ?? 0) < RANK.official;
  const vis = a.to === "rejected" ? 0 : held ? (r.public_visible ? 1 : 0) : 1;
  await run(env, "UPDATE reports SET status=?, verified_at=?, verified_by=?, public_visible=? WHERE id=?", a.to, at, p.user_id, vis, id);
  await run(env, "INSERT INTO report_events(id, report_id, from_status, to_status, actor, actor_id, note, created_at) VALUES (?,?,?,?,?,?,?,?)", uid(), id, r.status, a.to, p.role, p.user_id, note, at);
  await audit(env, p, "report." + b.action, id, { from: r.status, to: a.to, note });
  return { ...repV3({ ...r, status: a.to, verified_at: at, public_visible: vis }), timeline: await timeline(env, id) };
}
export async function timeline(env: Env, id: string) { return (await all(env, "SELECT from_status, to_status, actor, note, created_at FROM report_events WHERE report_id=? ORDER BY created_at", id)).map((e: any) => ({ ...e, to_label: STATUS_LABEL[e.to_status] || e.to_status, actor_label: ROLE_LABEL[e.actor] || e.actor })); }
export async function audit(env: Env, p: { user_id: string | null; role: string }, action: string, target: string, details: unknown) {
  await run(env, "INSERT INTO audit_log(id, actor_id, role, action, target, details, created_at) VALUES (?,?,?,?,?,?,?)", uid(), p.user_id, p.role, action, target, JSON.stringify(details), iso(Date.now()));
}
export async function auditList(env: Env, limit = 80) {
  const rows = await all(env, "SELECT a.id, a.role, a.action, a.target, a.details, a.created_at, u.display_name FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT ?", limit);
  return rows.map((r: any) => ({ ...r, details: r.details ? JSON.parse(r.details) : null, role_label: ROLE_LABEL[r.role] || r.role }));
}
export async function migrate(env: Env) {
  const done = await kvGet(env, "mig:v3").catch(() => null); if (done) return;
  for (const s of ["ALTER TABLE reports ADD COLUMN depth_cm INTEGER", "ALTER TABLE reports ADD COLUMN reporter_role TEXT", "ALTER TABLE reports ADD COLUMN client_id TEXT"]) { try { await run(env, s); } catch {} }
  try { await run(env, "UPDATE reports SET depth_cm=CAST(confidence AS INTEGER) WHERE depth_cm IS NULL AND confidence > 1"); } catch {}
  await kvSet(env, "mig:v3", { at: iso(Date.now()) });
}
let mig34 = false;
// v3.4 aid requests: backwards-compatible columns, existing rows stay "hazard"
export async function migrate34(env: Env) {
  if (mig34) return; const done = await kvGet(env, "mig:v34").catch(() => null); if (done) { mig34 = true; return; }
  for (const s of ["ALTER TABLE reports ADD COLUMN report_kind TEXT NOT NULL DEFAULT 'hazard'", "ALTER TABLE reports ADD COLUMN aid_category TEXT", "ALTER TABLE reports ADD COLUMN people_count INTEGER", "CREATE INDEX IF NOT EXISTS idx_rep_kind ON reports(report_kind, status)"]) { try { await run(env, s); } catch {} }
  await kvSet(env, "mig:v34", { at: iso(Date.now()) }); mig34 = true;
}
let mig33 = false;
export async function migrate33(env: Env) {
  if (mig33) return; const done = await kvGet(env, "mig:v33").catch(() => null); if (done) { mig33 = true; return; }
  for (const s of ["ALTER TABLE reports ADD COLUMN photo_sha256 TEXT", "ALTER TABLE reports ADD COLUMN photo_auth_score INTEGER", "ALTER TABLE reports ADD COLUMN photo_auth_status TEXT", "ALTER TABLE reports ADD COLUMN photo_auth_signals_json TEXT",
    "CREATE TABLE IF NOT EXISTS report_photos (report_id TEXT PRIMARY KEY, photo_data TEXT NOT NULL, mime TEXT, sha256 TEXT, bytes INTEGER, created_at TEXT NOT NULL)", "CREATE INDEX IF NOT EXISTS idx_rep_photo_sha ON reports(photo_sha256)"]) { try { await run(env, s); } catch {} }
  await kvSet(env, "mig:v33", { at: iso(Date.now()) }); mig33 = true;
}
