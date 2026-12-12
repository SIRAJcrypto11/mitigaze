// MitiGaze v3.2 — preventive structural mitigation profile. Every recommendation cites the live metric that triggered it.
import { Env, haversine, fetchJson } from "./core";
import { cached, quakesV2, floodsV2 } from "./live";
const iso = (t: number) => new Date(t).toISOString();

export async function mitigationProfile(env: Env, ctx: ExecutionContext, lat: number, lon: number) {
  const la = (Math.round(lat / 0.02) * 0.02).toFixed(2), lo = (Math.round(lon / 0.02) * 0.02).toFixed(2), key = la + "," + lo;
  const yearAgo = iso(Date.now() - 365 * 86400_000).slice(0, 10), wk = iso(Date.now() + 6 * 86400_000).slice(0, 10);
  const [el, gf, om, Q, P] = await Promise.allSettled([
    cached(env, ctx, "elev:" + key, 365 * 86400_000, 3650 * 86400_000, () => fetchJson("open_meteo", "https://api.open-meteo.com/v1/elevation?latitude=" + la + "&longitude=" + lo, {}, 6000)),
    cached(env, ctx, "glofas:" + key, 3 * 3600_000, 48 * 3600_000, () => fetchJson("glofas", "https://flood-api.open-meteo.com/v1/flood?latitude=" + la + "&longitude=" + lo + "&daily=river_discharge&start_date=" + yearAgo + "&end_date=" + wk, {}, 9000)),
    cached(env, ctx, "om7:" + key, 30 * 60_000, 6 * 3600_000, () => fetchJson("open_meteo", "https://api.open-meteo.com/v1/forecast?latitude=" + la + "&longitude=" + lo + "&daily=precipitation_sum&hourly=precipitation&past_days=3&forecast_days=7&timezone=Asia%2FJakarta", {}, 8000)),
    quakesV2(env, ctx), floodsV2(env, ctx)]);
  const v = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null) as any;
  const E = v(el), G = v(gf), O = v(om), QQ = v(Q), PP = v(P);
  const elevation_m = E?.data?.elevation?.[0] ?? null;
  // hydrology: 365-day GloFAS history
  let hydro: any = null;
  if (G) { const t: string[] = G.data.daily?.time || [], d: number[] = G.data.daily?.river_discharge || []; const today = iso(Date.now()).slice(0, 10);
    const past = d.map((x, i) => ({ t: t[i], x })).filter((p) => p.t < today && p.x != null); const fut = d.map((x, i) => ({ t: t[i], x })).filter((p) => p.t >= today && p.x != null);
    if (past.length > 60 && fut.length) { const s = past.map((p) => p.x).sort((a, b) => a - b); const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; const mean = s.reduce((a, b) => a + b, 0) / s.length;
      const p90 = q(0.9), p95 = q(0.95); const peak = fut.reduce((m, p) => (p.x > m.x ? p : m));
      const pct = Math.round((s.filter((x) => x <= peak.x).length / s.length) * 100);
      const med = q(0.5), cut90 = iso(Date.now() - 90 * 86400_000).slice(0, 10);
      hydro = { high_flow_days_year: past.filter((p) => p.x > 2 * med).length, median_m3s: +med.toFixed(1), recent90_above_p90: past.filter((p) => p.t >= cut90 && p.x > p90).length, recent90_expected: Math.round(past.filter((p) => p.t >= cut90).length * 0.1), high_flow_days_p95: past.filter((p) => p.x > p95).length, days_analyzed: past.length, p90_m3s: +p90.toFixed(1), p95_m3s: +p95.toFixed(1), mean_m3s: +mean.toFixed(1),
        peak7_m3s: +peak.x.toFixed(1), peak7_date: peak.t, peak7_percentile: pct, peak_to_mean: +(peak.x / (mean || 1)).toFixed(2), year_max_m3s: +s[s.length - 1].toFixed(1), fetched_at: iso(G.at) }; } }
  // rainfall: 3 past days + 7-day forecast
  let rain: any = null;
  if (O) { const dt: string[] = O.data.daily?.time || [], ds: number[] = O.data.daily?.precipitation_sum || []; const today = iso(Date.now() + 7 * 3600_000).slice(0, 10);
    const past3 = +ds.filter((_, i) => dt[i] < today).reduce((a, b) => a + (b || 0), 0).toFixed(1); const fut = dt.map((t, i) => ({ t, mm: ds[i] ?? 0 })).filter((x) => x.t >= today);
    const peakDay = fut.reduce((m, x) => (x.mm > m.mm ? x : m), fut[0] || { t: today, mm: 0 }); const sum7 = +fut.reduce((a, x) => a + x.mm, 0).toFixed(1);
    const ht: string[] = O.data.hourly?.time || [], hp: number[] = O.data.hourly?.precipitation || []; const nowH = iso(Date.now() + 7 * 3600_000).slice(0, 13);
    const nextH = ht.map((t, i) => ({ t, mm: hp[i] ?? 0 })).filter((x) => x.t.slice(0, 13) >= nowH).slice(0, 72); const peakH = nextH.reduce((m: any, x) => (x.mm > (m?.mm ?? -1) ? x : m), null);
    rain = { past3d_mm: past3, next7d_mm: sum7, peak_day: peakDay.t, peak_day_mm: +(peakDay.mm || 0).toFixed(1), peak_hour: peakH?.t || null, peak_hour_mm: peakH ? +peakH.mm.toFixed(1) : null, peak_hour_in_h: peakH ? Math.max(0, Math.round((Date.parse(peakH.t + ":00+07:00") - Date.now()) / 3600_000)) : null, fetched_at: iso(O.at) }; }
  const qs = ((QQ?.data || []) as any[]).map((x) => ({ ...x, km: Math.round(haversine(lat, lon, x.lat, x.lon) / 1000) })).filter((x) => x.km <= 200 && x.magnitude >= 5);
  const pb = ((PP?.data?.reports?.features || []) as any[]).filter((f) => haversine(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0]) < 15000);
  // v3.2 calibrated triggers: only genuinely anomalous or recurrent high flow fires river works (tropical rivers sit above 2x median for months).
  const n = (x: number, d = 1) => x.toLocaleString("id-ID", { maximumFractionDigits: d });
  const day = (t: string) => new Date(t + (t.length <= 10 ? "T00:00:00+07:00" : "")).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" });
  const dem = elevation_m != null ? "elevasi " + n(elevation_m, 0) + " m" : null;
  const riverHot = !!hydro && (hydro.peak7_percentile >= 85 || hydro.recent90_above_p90 >= 12);
  const heavyRain = !!rain && (rain.next7d_mm >= 40 || rain.peak_day_mm >= 20);
  const veryHeavy = !!rain && (rain.next7d_mm >= 50 || rain.peak_day_mm >= 30 || rain.past3d_mm >= 50);
  const floodPb = pb.filter((f) => /flood|banjir|genangan/i.test(String(f.properties?.disaster_type || "flood"))).length;
  const slidePb = pb.filter((f) => /landslide|longsor/i.test(String(f.properties?.disaster_type || ""))).length;
  const recs: { key: string; title: string; action: string; evidence: string; priority: string; metrics?: Record<string, unknown> }[] = [];
  if (riverHot) recs.push({ key: "river", title: "Normalisasi & pengerukan bantaran sungai", priority: hydro.peak7_percentile >= 93 || hydro.recent90_above_p90 >= 18 ? "segera" : "terjadwal",
    action: "Keruk sedimen dan buka penyempitan alur sebelum puncak debit; perkuat tanggul dan tandai batas aman bantaran.",
    evidence: [hydro.peak7_percentile >= 85 ? "Debit puncak " + n(hydro.peak7_m3s) + " m³/s (P" + hydro.peak7_percentile + ") " + day(hydro.peak7_date) : "Debit di atas P90 " + hydro.recent90_above_p90 + " hari dalam 90 hari", dem].filter(Boolean).join(" · "),
    metrics: { peak7_m3s: hydro.peak7_m3s, peak7_percentile: hydro.peak7_percentile, days_above_p90_90d: hydro.recent90_above_p90 } });
  if (elevation_m != null && elevation_m < 30 && (heavyRain || floodPb > 0)) recs.push({ key: "drainage", title: "Pembuatan/pelebaran siring & drainase jalan", priority: (rain?.peak_day_mm ?? 0) >= 50 || floodPb >= 2 ? "segera" : "terjadwal",
    action: "Bangun atau lebarkan siring tepi jalan dan gorong-gorong di titik rendah; pelebaran jalan wajib disertai saluran.",
    evidence: [dem, heavyRain ? "hujan 7 hari " + n(rain.next7d_mm) + " mm, puncak " + n(rain.peak_day_mm) + " mm " + day(rain.peak_day) : null, floodPb ? floodPb + " laporan banjir ≤15 km" : null].filter(Boolean).join(" · ") });
  if (elevation_m != null && elevation_m < 30 && hydro && (hydro.recent90_above_p90 >= 12 || hydro.high_flow_days_p95 >= 25)) recs.push({ key: "retention", title: "Kolam retensi atau embung penampung limpasan", priority: "jangka menengah",
    action: "Siapkan kolam retensi di lahan rendah dekat alur untuk memangkas puncak banjir berulang.",
    evidence: [dem, "debit > P95 " + hydro.high_flow_days_p95 + " hari/tahun", "maks " + n(hydro.year_max_m3s) + " m³/s"].filter(Boolean).join(" · ") });
  if (elevation_m != null && elevation_m >= 120 && (veryHeavy || slidePb > 0)) recs.push({ key: "slope", title: "Stabilisasi lereng & saluran pengalih limpasan", priority: (rain?.peak_day_mm ?? 0) >= 50 || slidePb > 0 ? "segera" : "terjadwal",
    action: "Periksa retakan tebing, buat saluran pengalih di atas lereng, pasang bronjong atau vegetasi penguat di titik curam.",
    evidence: [dem, rain ? "hujan 3 hari lalu " + n(rain.past3d_mm) + " mm, 7 hari ke depan " + n(rain.next7d_mm) + " mm" : null, slidePb ? slidePb + " laporan longsor ≤15 km" : null].filter(Boolean).join(" · ") });
  if (qs.length) { const q = qs.sort((a, b) => b.magnitude - a.magnitude)[0];
    recs.push({ key: "evac", title: "Audit jalur evakuasi & titik kumpul", priority: q.magnitude >= 6 || q.km <= 100 ? "segera" : "terjadwal",
      action: "Pastikan jalur evakuasi bebas hambatan, tetapkan titik kumpul terbuka, cek bangunan publik pascagempa.",
      evidence: "Gempa M" + n(q.magnitude) + " BMKG · " + q.km + " km · " + new Date(q.occurred_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, ":") + " WIB" }); }
  if (pb.length >= 2 && !recs.some((r) => r.key === "drainage")) recs.push({ key: "history", title: "Petakan titik genangan berulang", action: "Jadikan laporan warga daftar prioritas perbaikan saluran dan peninggian jalan.", priority: "terjadwal", evidence: pb.length + " laporan PetaBencana ≤15 km · 7 hari" });
  const window = rain?.peak_hour && rain.peak_hour_mm >= 2 ? "Hujan puncak " + n(rain.peak_hour_mm) + " mm/jam ~" + rain.peak_hour.slice(11, 16) + " WIB (" + rain.peak_hour_in_h + " jam lagi)" : null;
  const wnd2 = hydro && hydro.peak7_percentile >= 80 ? "debit puncak P" + hydro.peak7_percentile + " " + day(hydro.peak7_date) : null;
  return { elevation_m, elevation_source: "Open-Meteo Elevation (Copernicus DEM GLO-90)",
    hydro_pattern: hydro ? { ...hydro, summary: "Puncak 7 hari " + n(hydro.peak7_m3s) + " m³/s (P" + hydro.peak7_percentile + ", " + n(hydro.peak_to_mean) + "× rata-rata) · " + hydro.recent90_above_p90 + " hari di atas P90 dalam 90 hari" } : null,
    rain_pattern: rain, pre_event_window: [window, wnd2].filter(Boolean).join(" · ") || "Tidak ada puncak hujan/debit signifikan 72 jam ke depan",
    structural_recommendations: recs.slice(0, 4), nearby_quakes_m5: qs.length, petabencana_15km_7d: pb.length, computed_at: iso(Date.now()),
    method: "Aturan transparan v3.2: debit puncak 7 hari ≥P85 atau ≥12 hari di atas P90 dalam 90 hari → normalisasi sungai; DEM <30 m + hujan 7 hari ≥40 mm / puncak ≥20 mm / laporan banjir → siring & drainase jalan; DEM ≥120 m + hujan lebat / laporan longsor → stabilisasi lereng; gempa M5+ ≤200 km → audit evakuasi." };
}
