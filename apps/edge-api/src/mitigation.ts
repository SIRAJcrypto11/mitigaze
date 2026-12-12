// MitiGaze v3.1 — preventive structural mitigation profile. Every recommendation cites the live metric that triggered it.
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
  const recs: { key: string; title: string; action: string; evidence: string; priority: string }[] = [];
  if (hydro && (hydro.high_flow_days_year >= 15 || hydro.peak7_percentile >= 90 || hydro.recent90_above_p90 >= 2 * Math.max(1, hydro.recent90_expected)))
    recs.push({ key: "river", title: "Normalisasi dan pengerukan sedimen sungai, penguatan tanggul bantaran", action: "Keruk sedimen dan buka penyempitan alur di hulu-hilir titik ini sebelum puncak debit, perkuat tanggul dan tandai batas aman bantaran.", priority: hydro.peak7_percentile >= 90 ? "segera" : "terjadwal",
      evidence: "GloFAS: debit > 2× median (" + (2 * hydro.median_m3s).toFixed(1) + " m³/s) terjadi " + hydro.high_flow_days_year + " hari dalam " + hydro.days_analyzed + " hari; " + hydro.recent90_above_p90 + " hari > P90 dalam 90 hari terakhir (normal ±" + hydro.recent90_expected + "); puncak 7 hari " + hydro.peak7_m3s + " m³/s (P" + hydro.peak7_percentile + ", " + hydro.peak_to_mean + "× rata-rata) pada " + hydro.peak7_date });
  if (elevation_m != null && elevation_m < 25 && rain && (rain.next7d_mm >= 40 || rain.peak_day_mm >= 20))
    recs.push({ key: "drainage", title: "Pembaruan siring, drainase tepi jalan, dan gorong-gorong", action: "Bersihkan dan perlebar saluran tepi jalan serta gorong-gorong di titik rendah; siapkan pompa portabel untuk genangan.", priority: rain.peak_day_mm >= 50 ? "segera" : "terjadwal",
      evidence: "DEM " + elevation_m + " m dpl; Open-Meteo: " + rain.next7d_mm + " mm 7 hari ke depan, puncak " + rain.peak_day_mm + " mm pada " + rain.peak_day });
  if (elevation_m != null && elevation_m < 25 && hydro && hydro.high_flow_days_year >= 20)
    recs.push({ key: "retention", title: "Kolam retensi atau embung penampung limpasan", action: "Rencanakan kolam retensi di lahan rendah dekat alur untuk memangkas puncak banjir berulang.", priority: "jangka menengah",
      evidence: "DEM " + elevation_m + " m dpl; debit > 2× median " + hydro.high_flow_days_year + " hari dalam setahun (maks " + hydro.year_max_m3s + " m³/s)" });
  if (elevation_m != null && elevation_m >= 150 && rain && (rain.next7d_mm >= 50 || rain.peak_day_mm >= 30 || rain.past3d_mm >= 50))
    recs.push({ key: "slope", title: "Stabilisasi lereng dan saluran pengalih limpasan", action: "Periksa retakan tebing, buat saluran pengalih di atas lereng, dan pasang bronjong atau vegetasi penguat di titik curam.", priority: rain.peak_day_mm >= 50 ? "segera" : "terjadwal",
      evidence: "DEM " + elevation_m + " m dpl; hujan 3 hari terakhir " + rain.past3d_mm + " mm, 7 hari ke depan " + rain.next7d_mm + " mm" });
  if (qs.length) { const q = qs.sort((a, b) => b.magnitude - a.magnitude)[0];
    recs.push({ key: "evac", title: "Audit jalur evakuasi dan titik kumpul terbuka", action: "Pastikan jalur evakuasi bebas hambatan, tetapkan titik kumpul terbuka, dan cek bangunan publik pascagempa.", priority: "segera",
      evidence: "BMKG: M" + q.magnitude + " " + q.km + " km dari titik, " + String(q.occurred_at).slice(0, 16).replace("T", " ") }); }
  if (pb.length >= 2) recs.push({ key: "history", title: "Pemetaan titik genangan berulang untuk perbaikan saluran", action: "Gunakan laporan warga sebagai daftar prioritas perbaikan saluran dan peninggian jalan.", priority: "terjadwal", evidence: "PetaBencana: " + pb.length + " laporan ≤15 km dalam 7 hari" });
  const window = rain?.peak_hour && rain.peak_hour_mm >= 2 ? "Puncak hujan " + rain.peak_hour_mm + " mm/jam sekitar " + rain.peak_hour.slice(11, 16) + " WIB (" + rain.peak_hour_in_h + " jam lagi)" : null;
  const wnd2 = hydro && hydro.peak7_percentile >= 80 ? "puncak debit P" + hydro.peak7_percentile + " pada " + hydro.peak7_date : null;
  return { elevation_m, elevation_source: "Open-Meteo Elevation (Copernicus DEM GLO-90)",
    hydro_pattern: hydro ? { ...hydro, summary: "Lonjakan debit > 2× median terjadi " + hydro.high_flow_days_year + " hari dalam setahun terakhir; " + hydro.recent90_above_p90 + " hari > P90 dalam 90 hari; puncak 7 hari " + hydro.peak_to_mean + "× rata-rata (P" + hydro.peak7_percentile + ")" } : null,
    rain_pattern: rain, pre_event_window: [window, wnd2].filter(Boolean).join(" · ") || "Tidak ada puncak hujan/debit signifikan 72 jam ke depan",
    structural_recommendations: recs.slice(0, 4), nearby_quakes_m5: qs.length, petabencana_15km_7d: pb.length, computed_at: iso(Date.now()),
    method: "Aturan transparan: debit >2× median ≥15 hari/tahun, puncak 7 hari ≥P90, atau hari >P90 dalam 90 hari ≥2× normal → normalisasi sungai; DEM <25 m + hujan 7 hari ≥40 mm → drainase; DEM ≥150 m + hujan lebat → stabilisasi lereng; gempa M5+ ≤200 km → audit evakuasi." };
}
