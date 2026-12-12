"use client";
// MitiGaze v4.3 — Hydro-Fusion 48 jam: compact preview row (Ringkasan) + detail drawer (mobile bottom sheet / desktop modal).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, X, Mountain, Droplets, Waves, Clock } from "lucide-react";
import { API_ORIGIN } from "@/lib/api";
import { cachedFetchJson, snapQuery } from "@/lib/cache";
import { SourceLink, SourceBadge } from "@/components/SourceLink";
import { src, type SourceKey, type SrcRef } from "@/lib/sources";

export interface HydroBucket { offset_h: number; time_wib: string; label_wib: string; local_rain_mm: number; upstream_rain_mm: number | null; upstream_arriving_mm: number | null; soil_sat_pct: number; river_m3s: number | null; composite_risk: number }
export interface Hydro {
  location: { lat: number; lon: number; elevation_m: number | null }; generated_at: string;
  upstream: { lat: number; lon: number; dir: string; distance_km: number; elevation_m: number | null; elevation_drop_m: number | null };
  local_rain_24h_mm: number; local_rain_7d_mm: number; upstream_rain_24h_mm: number | null; upstream_rain_next_48h_mm: number | null; upstream_peak_mmh: number | null;
  soil_moisture_m3: { "0_7cm": number | null; "7_28cm": number | null }; soil_saturation_pct: number | null;
  river_now_m3s: number | null; river_peak_48h_m3s: number | null; river_rise_pct: number | null; river_mean7_m3s: number | null;
  timeline_48h: HydroBucket[]; peak_window: { offset_h: number; time_wib: string; label_wib: string; peak_risk: number; lead_time_hours: number };
  fusion_score: number; status: "Aman" | "Waspada" | "Siaga" | "Awas"; status_key: string; primary_driver: string;
  guidance: { citizen: string; bpbd: string; mode: string; model: string; reason?: string }; method: string; sources: string[]; data_gaps: string[];
}
const SW = 1.5;
const DOT: Record<string, string> = { Aman: "bg-ok", Waspada: "bg-warn", Siaga: "bg-alert", Awas: "bg-danger" };
const TXT: Record<string, string> = { Aman: "text-ok-ink", Waspada: "text-warn-ink", Siaga: "text-alert-ink", Awas: "text-danger" };
const nf = (x: number | null | undefined, d = 1) => (x == null ? "—" : x.toLocaleString("id-ID", { maximumFractionDigits: d }));
const hhmm = (t: string) => t.slice(11, 16);

export function useHydro(lat: number | null, lon: number | null) {
  const [d, setD] = useState<Hydro | null>(null); const [err, setErr] = useState(false); const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (lat == null || lon == null) return; let dead = false; setLoading(true); setErr(false);
    // v4.3: ~2 km grid (0.02°) + 5 min client cache → nearby points / re-opening the drawer cost zero Worker calls
    cachedFetchJson<Hydro>(API_ORIGIN + "/api/v4/hydro-fusion?" + snapQuery(lat, lon), { ttlMs: 5 * 60_000 })
      .then((j) => { if (!dead) setD(j); }).catch(() => { if (!dead) setErr(true); }).finally(() => { if (!dead) setLoading(false); });
    return () => { dead = true; };
  }, [lat, lon]);
  return { d, err, loading };
}

export function HydroPreview({ lat, lon }: { lat: number; lon: number }) {
  const { d, err, loading } = useHydro(lat, lon); const [open, setOpen] = useState(false);
  const line = d ? "Tanah " + nf(d.soil_saturation_pct, 0) + "% jenuh · hujan hulu " + nf(d.upstream_rain_24h_mm, 0) + " mm · puncak +" + d.peak_window.lead_time_hours + " jam" : err ? "Data hidrologi belum bisa dimuat. Coba lagi sebentar." : "Menghitung hujan hulu, tanah, dan debit…";
  return (
    <section className="mt-4">
      <button onClick={() => d && setOpen(true)} disabled={!d} data-testid="hydro-preview" data-tour="map-hydro" aria-haspopup="dialog" className="motion press flex min-h-14 w-full items-center gap-3 rounded-xl bg-raised px-3.5 py-2.5 text-left hover:bg-raised/70 disabled:cursor-default">
        <span aria-hidden className={"size-2.5 shrink-0 rounded-full " + (d ? DOT[d.status] : "bg-line")} />
        <span className="min-w-0 flex-1"><span className="flex items-baseline gap-2 text-[15px] font-semibold tracking-[-0.01em]">Analisis Hulu–Hilir · 48 jam{d && <span className={"text-[12px] font-medium " + TXT[d.status]}>{d.status}</span>}</span>
          <span className={"block truncate text-[13px] tabular-nums text-muted " + (loading && !d ? "animate-pulse" : "")} data-testid="hydro-preview-line">{line}</span></span>
        {d && <ChevronRight className="size-5 shrink-0 text-muted" strokeWidth={SW} />}
      </button>
      {open && d && typeof document !== "undefined" && createPortal(<HydroSheet d={d} onClose={() => setOpen(false)} />, document.body)}
    </section>
  );
}

function HydroSheet({ d, onClose }: { d: Hydro; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); const o = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { window.removeEventListener("keydown", k); document.body.style.overflow = o; }; }, [onClose]);
  const up = d.upstream, rise = d.river_rise_pct; const ll = { lat: d.location.lat, lon: d.location.lon };
  const A = (k: SourceKey, label?: string) => <SourceLink s={src(k, ll)} label={label} />;
  const tiles: { icon: typeof Mountain; k: string; v: string; u: string; s: string; srcs: SrcRef[] }[] = [
    { icon: Mountain, k: "Hujan hulu (24j)", v: nf(d.upstream_rain_24h_mm), u: "mm", s: up.dir + (up.elevation_drop_m != null ? " · +" + nf(up.elevation_drop_m, 0) + " m" : "") + " · " + up.distance_km + " km", srcs: [src("open-meteo", ll), src("rainviewer", ll)] },
    { icon: Droplets, k: "Kejenuhan tanah", v: nf(d.soil_saturation_pct, 0), u: "%", s: "Lembap " + nf(d.soil_moisture_m3["0_7cm"], 3) + " m³/m³ · hujan 7h " + nf(d.local_rain_7d_mm, 0) + " mm", srcs: [src("open-meteo", ll)] },
    { icon: Waves, k: "Tren debit sungai", v: nf(d.river_now_m3s), u: "m³/s", s: d.river_peak_48h_m3s == null ? "GloFAS tidak tersedia" : "Puncak 48j " + nf(d.river_peak_48h_m3s) + " · " + (rise != null && rise > 0 ? "+" : "") + nf(rise, 0) + "%", srcs: [src("glofas", ll)] },
    { icon: Clock, k: "Jendela puncak", v: "+" + d.peak_window.lead_time_hours, u: "jam", s: d.peak_window.label_wib + " · risiko " + d.peak_window.peak_risk, srcs: [src("open-meteo", ll), src("glofas", ll)] },
  ];
  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center lg:items-center" role="dialog" aria-modal="true" aria-labelledby="hydro-title" data-testid="hydro-sheet">
      <button aria-label="Tutup analisis" onClick={onClose} className="absolute inset-0 bg-ink/40" />
      <div className="appear relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-2xl lg:max-h-[86dvh] lg:w-[760px] lg:rounded-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 pb-3 pt-4 lg:px-6">
          <div className="min-w-0">
            <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-subtle">Hydro-Fusion Engine · v4.3</p>
            <h2 id="hydro-title" className="text-[19px] font-semibold leading-tight tracking-[-0.02em]">Hydro-Fusion 48 Jam</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[14px]"><span className={"inline-flex items-center gap-1.5 font-medium " + TXT[d.status]}><span className={"size-2 rounded-full " + DOT[d.status]} />{d.status} · skor {d.fusion_score}/100</span><span className="text-muted">Pemicu utama: {d.primary_driver}</span></p>
          </div>
          <button onClick={onClose} aria-label="Tutup" className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink"><X className="size-5" strokeWidth={SW} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 pt-4 lg:px-6">
          <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4" data-testid="hydro-tiles">
            {tiles.map((t) => <div key={t.k} className="min-w-0 rounded-xl bg-raised px-3 py-2.5"><dt className="flex items-center gap-1.5 text-[12px] text-muted"><t.icon className="size-3.5 shrink-0" strokeWidth={SW} />{t.k}</dt>
              <dd className="mt-0.5 text-[20px] font-semibold leading-tight tabular-nums">{t.v}<span className="ml-0.5 text-[12px] font-normal text-subtle">{t.u}</span></dd><dd className="mt-0.5 truncate text-[11.5px] text-subtle" title={t.s}>{t.s}</dd><dd className="mt-0.5 flex flex-wrap gap-x-3" data-testid="hydro-tile-src">{t.srcs.map((s) => <SourceBadge key={s.key} s={s} />)}</dd></div>)}
          </dl>
          <div className="mt-5"><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-[15px] font-semibold tracking-[-0.01em]">Timeline pra-banjir 48 jam</h3>
            <span className="flex flex-wrap gap-3 text-[11.5px] text-muted"><Lg c="bg-slate-500" t="Hujan lokal" /><Lg c="bg-sky-400" t="Hujan hulu" /><Lg c="bg-alert" t="Risiko komposit" line /></span></div>
            <Chart d={d} /></div>
          <div className="mt-5" data-testid="hydro-guidance"><h3 className="text-[15px] font-semibold tracking-[-0.01em]">Aksi pra-kejadian spesifik titik</h3>
            <ol className="mt-2 space-y-2">
              <li className="rounded-xl bg-raised px-3.5 py-3"><p className="text-[12px] font-semibold text-muted">Warga · sebelum {d.peak_window.label_wib}</p><p className="mt-0.5 text-[14.5px] leading-snug">{d.guidance.citizen}</p></li>
              <li className="rounded-xl bg-raised px-3.5 py-3"><p className="text-[12px] font-semibold text-muted">BPBD / Pemda · mitigasi struktural</p><p className="mt-0.5 text-[14.5px] leading-snug">{d.guidance.bpbd}</p></li>
            </ol>
            <p className="mt-1.5 text-[11.5px] text-subtle">{d.guidance.mode === "ai_gateway" ? "Disusun AI Gateway app.snishop.com dari angka di atas" : "Disusun aturan Hydro-Fusion (mode resilien)"} · dihitung {new Date(d.generated_at).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" }).replace(".", ":")} WIB</p></div>
          <details className="mt-4 rounded-xl border border-line px-3.5 py-1 text-[13px] text-muted" data-testid="hydro-method"><summary className="cursor-pointer select-none py-2 text-[14px] font-medium text-ink">Cara menghitung & alat ukur</summary>
            <div className="space-y-4 pb-3 leading-relaxed">
              <section><h4 className="text-[13px] font-semibold text-ink">1. Alat ukur & sumber data live</h4>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li><b className="font-medium">{A("copernicus-browser", "Sentinel-1 SAR")}</b> ({A("copernicus-cdse", "Copernicus")}): radar menembus awan; genangan tampak gelap pada citra. Jejak scene terbaru ada di layer peta.</li>
                  <li><b className="font-medium">{A("open-meteo-elevation", "DEM elevasi")}</b> (Open-Meteo/Copernicus 90 m): membandingkan 4 arah ±14 km untuk menemukan titik hulu. Titik ini {nf(d.location.elevation_m, 0)} m, hulu {up.dir} {nf(up.elevation_m, 0)} m.</li>
                  <li><b className="font-medium">{A("open-meteo", "Kelembapan tanah 0–28 cm")}</b>: lapisan 0–7 cm {nf(d.soil_moisture_m3["0_7cm"], 3)} dan 7–28 cm {nf(d.soil_moisture_m3["7_28cm"], 3)} m³/m³ → kejenuhan {nf(d.soil_saturation_pct, 0)}%.</li>
                  <li><b className="font-medium">{A("open-meteo", "Hujan lokal & hulu")}</b> + <b className="font-medium">{A("rainviewer", "radar RainViewer")}</b>: 24 jam {nf(d.local_rain_24h_mm)} mm lokal, {nf(d.upstream_rain_24h_mm)} mm hulu; prakiraan 48 jam hulu {nf(d.upstream_rain_next_48h_mm)} mm.</li>
                  <li><b className="font-medium">{A("glofas", "Debit sungai GloFAS")}</b> (Copernicus EMS): {nf(d.river_now_m3s)} m³/s sekarang, tren {rise == null ? "tidak tersedia" : (rise > 0 ? "+" : "") + nf(rise, 0) + "% menuju puncak 48 jam"}.</li>
                  <li><b className="font-medium">{A("osm", "Aliran sungai & bantaran")}</b> ({A("openfreemap", "OpenFreeMap")}): jalur sungai OSM dari hulu ke muara, dibuka di titik ini.</li>
                  <li><b className="font-medium text-ink">Laporan terverifikasi</b>: {A("inatews", "BMKG")}, {A("petabencana", "PetaBencana.id")}, dan {A("warga", "foto kamera warga")} yang lolos verifikasi keaslian.</li>
                </ul></section>
              <section><h4 className="text-[13px] font-semibold text-ink">2. Rumus skor & jeda aliran</h4>
                <p className="mt-1">Per jendela 3 jam, risiko komposit 0–100 = kejenuhan tanah <b className="font-medium text-ink">12</b> + hujan anteseden 24 jam <b className="font-medium text-ink">13</b> + hujan lokal × faktor tanah <b className="font-medium text-ink">30</b> + hujan hulu × lereng × faktor tanah <b className="font-medium text-ink">25</b> + kenaikan debit GloFAS <b className="font-medium text-ink">20</b>. Hujan hulu baru masuk setelah <b className="font-medium text-ink">jeda aliran hulu→hilir 3–6 jam</b>. Skor akhir = 60% puncak 48 jam + 40% kondisi kini; status Aman &lt; 30, Waspada 30–49, Siaga 50–69, Awas ≥ 70.</p>
                <p className="mt-1 rounded-lg bg-raised px-2.5 py-2 text-[12.5px]"><b className="font-medium text-ink">Catatan jujur soal kedalaman:</b> satelit dan model tidak mengukur tinggi muka air dalam cm. Kedalaman presisi butuh sensor AWLR atau laporan lapangan; MitiGaze menampilkan sinyal pra-banjir dan skor risiko, bukan angka kedalaman.</p>
                </section>
              <section><h4 className="text-[13px] font-semibold text-ink">3. Kanal peringatan</h4>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li><b className="font-medium text-ink">Warga</b>: peringatan bertingkat di <a href="/alerts/" className="text-accent underline underline-offset-2">/alerts</a> dan profil lokasi di <a href="/saya/" className="text-accent underline underline-offset-2">/saya</a>.</li>
                  <li><b className="font-medium text-ink">BNPB/BPBD</b>: Ruang operasi <a href="/official/" className="text-accent underline underline-offset-2">/official</a> serta umpan GeoJSON <a href={API_ORIGIN + "/api/v3/export/geojson"} target="_blank" rel="noopener noreferrer" data-testid="src-link" className="font-mono text-[12px] text-accent underline underline-offset-2">/api/v3/export/geojson ↗</a> untuk integrasi sistem resmi.</li>
                </ul></section>
            </div></details>
          <p className="mt-3 text-[11.5px] leading-relaxed text-subtle" data-testid="hydro-sources">Sumber: {A("open-meteo-elevation", "Open-Meteo Elevation")} & {A("open-meteo", "Soil Moisture")}, {A("glofas", "GloFAS (Copernicus EMS)")}, {A("osm", "OpenStreetMap Hydrography")}, {A("copernicus-browser", "Sentinel-1")}, {A("rainviewer", "RainViewer")}, {A("bmkg", "BMKG")}.{d.data_gaps.length ? " Data tertunda: " + d.data_gaps.join(", ") + "." : ""} Indikatif untuk kesiapsiagaan, bukan pengganti peringatan resmi BMKG/BNPB/BPBD.</p>
        </div>
      </div>
    </div>
  );
}
function Lg({ c, t, line }: { c: string; t: string; line?: boolean }) { return <span className="inline-flex items-center gap-1.5"><span className={(line ? "h-0.5 w-3.5 " : "size-2.5 rounded-[2px] ") + c} />{t}</span>; }

function Chart({ d }: { d: Hydro }) {
  const ref = useRef<HTMLDivElement>(null); const [w, setW] = useState(320);
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(Math.max(260, Math.floor(el.clientWidth)))); ro.observe(el); setW(Math.max(260, Math.floor(el.clientWidth))); return () => ro.disconnect(); }, []);
  const tl = d.timeline_48h, H = 200, padL = 30, padR = 30, padT = 14, padB = 30, iw = w - padL - padR, ih = H - padT - padB, n = tl.length || 1, bw = iw / n;
  const maxMm = Math.max(10, ...tl.map((b) => Math.max(b.local_rain_mm, b.upstream_rain_mm ?? 0)));
  const yMm = (v: number) => padT + ih - (v / maxMm) * ih, yR = (v: number) => padT + ih - (v / 100) * ih;
  const pts = tl.map((b, i) => [padL + bw * (i + 0.5), yR(b.composite_risk)] as const);
  let path = pts.length ? "M" + pts[0][0] + "," + pts[0][1] : "";
  for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    path += " C" + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + "," + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + " " + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + "," + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + " " + p2[0].toFixed(1) + "," + p2[1].toFixed(1); }
  const pk = tl.findIndex((b) => b.offset_h === d.peak_window.offset_h);
  const gap = Math.max(1, bw * 0.12), barW = Math.max(2, (bw - gap * 3) / 2);
  return (
    <div ref={ref} className="mt-2 w-full" data-testid="hydro-chart">
      <svg width={w} height={H} viewBox={"0 0 " + w + " " + H} role="img" aria-label={"Grafik 48 jam: hujan lokal, hujan hulu, dan risiko komposit. Puncak " + d.peak_window.label_wib} className="block">
        {[0, 50, 100].map((v) => <g key={v}><line x1={padL} x2={w - padR} y1={yR(v)} y2={yR(v)} stroke="currentColor" className="text-line" strokeDasharray={v ? "3 3" : undefined} /><text x={w - padR + 4} y={yR(v) + 3.5} fontSize="10" className="fill-current text-subtle">{v}</text></g>)}
        <text x={padL - 4} y={padT + 3} fontSize="10" textAnchor="end" className="fill-current text-subtle">{Math.round(maxMm)}</text>
        <text x={padL - 4} y={padT + ih + 3} fontSize="10" textAnchor="end" className="fill-current text-subtle">0</text>
        <text x={padL - 4} y={padT + ih / 2 + 3} fontSize="9.5" textAnchor="end" className="fill-current text-subtle">mm</text>
        {pk >= 0 && <g data-testid="hydro-peak"><rect x={padL + bw * pk} y={padT} width={bw} height={ih} rx="3" className="fill-current text-alert" opacity="0.13" /><text x={Math.min(w - padR - 2, Math.max(padL + 2, padL + bw * (pk + 0.5)))} y={padT - 3} fontSize="10" fontWeight="600" textAnchor={pk < 2 ? "start" : pk > n - 3 ? "end" : "middle"} className="fill-current text-alert-ink">Puncak +{d.peak_window.lead_time_hours}j</text></g>}
        {tl.map((b, i) => { const x0 = padL + bw * i + gap; return <g key={b.offset_h}><title>{b.label_wib + " · lokal " + b.local_rain_mm + " mm · hulu " + (b.upstream_rain_mm ?? "—") + " mm · tanah " + b.soil_sat_pct + "% · risiko " + b.composite_risk}</title>
          <rect x={x0} y={yMm(b.local_rain_mm)} width={barW} height={Math.max(0.5, padT + ih - yMm(b.local_rain_mm))} rx="1.5" className="fill-current text-slate-500" />
          <rect x={x0 + barW + gap} y={yMm(b.upstream_rain_mm ?? 0)} width={barW} height={Math.max(0.5, padT + ih - yMm(b.upstream_rain_mm ?? 0))} rx="1.5" className="fill-current text-sky-400" /></g>; })}
        <path d={path} fill="none" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" stroke="currentColor" className="text-alert" />
        {pts.map(([x, y], i) => i === pk ? <circle key={i} cx={x} cy={y} r="4" stroke="white" strokeWidth="1.5" fill="currentColor" className="text-alert" /> : null)}
        {tl.map((b, i) => (i % 2 === 0 ? <text key={b.offset_h} x={padL + bw * (i + 0.5)} y={H - padB + 14} fontSize="10" textAnchor="middle" className="fill-current text-muted">{i === 0 ? "Kini" : hhmm(b.time_wib)}</text> : null))}
        {tl.map((b, i) => (i > 0 && hhmm(b.time_wib) < hhmm(tl[i - 1].time_wib) ? <text key={"d" + i} x={padL + bw * i} y={H - 3} fontSize="9.5" textAnchor="middle" className="fill-current text-subtle">{b.label_wib.split(" ").slice(0, 3).join(" ")}</text> : null))}
      </svg>
      <p className="mt-0.5 text-[11px] text-subtle">Batang: curah hujan per 3 jam (mm, kiri). Garis: risiko pra-banjir 0–100 (kanan), hujan hulu masuk dengan jeda 3–6 jam. Jam dalam WIB.</p>
    </div>
  );
}
