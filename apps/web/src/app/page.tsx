"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Search, Layers, LocateFixed, X, ChevronUp, ChevronDown, Megaphone, Loader2, Activity, CircleHelp, Satellite, Waves, LifeBuoy, Camera, MapPin, ShieldCheck } from "lucide-react";
import { startTour } from "@/components/OnboardingTour";
import type { Basemap, Overlay, FC, Picked } from "@/components/LiveMap";
import { API_ORIGIN } from "@/lib/api";
import { cachedLoad, ttlForPath, snapQuery, visibleInterval } from "@/lib/cache";
import { BrandMark } from "@/components/BrandMark";
import { ProactiveChip, useProactive, SEV_PILL, SEV_DOT, sevLabel } from "@/lib/proactive";
import { PhotoBadge } from "@/lib/photo";
import { openAbout } from "@/components/About";
import { HydroPreview } from "@/components/HydroFusion";
import { MapLegend, LegendButton } from "@/components/MapLegend";
import { SourceLink, SourceBadge, SourceFooter, SourceButton } from "@/components/SourceLink";
import { src, resolveSource, featureSource, shakemapImage, type LL, type SrcRef } from "@/lib/sources";

const LiveMap = dynamic(() => import("@/components/LiveMap").then((m) => m.LiveMap), { ssr: false });
const SW = 1.5;
type Lvl = "normal" | "waspada" | "siaga" | "bahaya";
interface Factor { key: string; label: string; value: string; score: number; weight: number; contribution: number; source: string; at: string | null }
interface Point {
  location: { lat: number; lon: number; name: string; detail: string; adm4: string | null; source: string };
  weather: null | { source: string; fetched_at: string; current: { precipitation_mm: number; condition: string; temp_c: number; humidity: number; wind_kmh: number }; next6h_mm: number; next24h_mm: number; hourly: { time: string; mm: number; prob: number | null }[] };
  river: null | { source: string; fetched_at: string; today_m3s: number; peak_m3s: number; peak_date: string; percentile: number; p50_m3s: number; p90_m3s: number };
  bmkg: null | { desa: string; fetched_at: string; next: { local_datetime: string; desc: string; tp_mm: number; temp_c: number }[]; heaviest: { local_datetime: string; desc: string } | null };
  quakes_nearby: Quake[]; reports_nearby: { petabencana_24h: number; warga_24h: number };
  risk: { score: number; level: Lvl; label: string; factors: Factor[]; computed_at: string; method: string };
  ai: { mode: string; headline: string; actions: string[] }; sources_down: string[]; timings_ms: number;
  mitigation_profile?: Mitigation | null;
}
interface Mitigation { elevation_m: number | null; elevation_source: string; hydro_pattern: null | { summary: string; high_flow_days_year: number; peak7_percentile: number; fetched_at: string }; rain_pattern: null | { next7d_mm: number; past3d_mm: number; fetched_at: string }; pre_event_window: string; structural_recommendations: { key: string; title: string; action: string; evidence: string; priority: string }[]; computed_at: string; method: string }
interface Quake { id: string; magnitude: number; depth_km: number; lat: number; lon: number; location: string; felt: string | null; tsunami: string | null; occurred_at: string; shakemap_url: string | null; distance_km?: number }

// v4.3: every read goes through the shared cache (TTL per endpoint in lib/cache.ts, in-flight de-duplicated); force=true = manual/interval refresh.
const get = async <T,>(path: string, force = false): Promise<T> => { const load = async (): Promise<T> => { const r = await fetch(API_ORIGIN + path); if (!r.ok) throw new Error(String(r.status)); return r.json(); }; const ttl = ttlForPath(path); return ttl ? cachedLoad<T>(API_ORIGIN + path, load, { ttlMs: ttl, force }) : load(); };
const wib = (iso?: string | null, withDate = false) => iso ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", ...(withDate ? { day: "numeric", month: "short" } : {}) }).replace(".", ":") + " WIB" : "—";
const ago = (iso?: string | null) => { if (!iso) return "—"; const s = (Date.now() - Date.parse(iso)) / 1000; return s < 90 ? "baru saja" : s < 3600 ? Math.round(s / 60) + " mnt lalu" : s < 86400 ? Math.round(s / 3600) + " jam lalu" : Math.round(s / 86400) + " hari lalu"; };
const DOT: Record<Lvl, string> = { normal: "bg-ok", waspada: "bg-warn", siaga: "bg-alert", bahaya: "bg-danger" };
/* severity badge: semantic tint + ring, so the level reads before the number */
const BADGE: Record<Lvl, string> = {
  normal: "bg-success/10 text-success ring-success/30",
  waspada: "bg-warning-dot/15 text-warning ring-warning-dot/40",
  siaga: "bg-alert/15 text-alert-ink ring-alert/40",
  bahaya: "bg-danger/10 text-danger ring-danger/40",
};
const DEFAULT = { lat: -6.225, lon: 106.87 };
type Tab = "ringkas" | "cuaca" | "gempa";
const TABS: [Tab, string][] = [["ringkas", "Ringkasan"], ["cuaca", "Cuaca & skor"], ["gempa", "Gempa"]];
const BASEMAPS: { k: Basemap; label: string; note: string }[] = [
  { k: "terang", label: "Terang", note: "Esri Light Gray · OpenStreetMap" }, { k: "satelit", label: "Satelit", note: "Esri World Imagery" }, { k: "s2", label: "Sentinel-2", note: "EOX cloudless 2024" },
];

export default function PetaPage() {
  const [basemap, setBasemap] = useState<Basemap>("terang");
  const [ov, setOv] = useState<Record<Overlay, boolean>>({ radar: true, sentinel: true, quakes: true, floods: true, reports: true, rivers: true });
  const [pt, setPt] = useState<{ lat: number; lon: number }>(DEFAULT);
  const [ready, setReady] = useState(false); // v4.3: wait for the saved point before any request/map init (no wasted call for the default Jakarta point)
  const [view, setView] = useState<{ center: [number, number]; zoom: number; key: number }>({ center: [DEFAULT.lon, DEFAULT.lat], zoom: 9, key: 0 });
  const [info, setInfo] = useState<Point | null>(null); const [infoErr, setInfoErr] = useState<string | null>(null); const [infoLoading, setInfoLoading] = useState(true);
  const [quakes, setQuakes] = useState<Quake[]>([]); const [quakeAt, setQuakeAt] = useState<string | null>(null);
  const [floods, setFloods] = useState<FC>(); const [pbReports, setPbReports] = useState<FC>(); const [community, setCommunity] = useState<FC>();
  const [sentinel, setSentinel] = useState<FC>(); const [radar, setRadar] = useState<{ host: string; path: string; time: number } | null>(null);
  const [sel, setSel] = useState<Picked | null>(null);
  const [q, setQ] = useState(""); const [hits, setHits] = useState<{ name: string; detail: string; lat: number; lon: number; source: string }[]>([]);
  const [layersOpen, setLayersOpen] = useState(false); const [legendOpen, setLegendOpen] = useState(false); const [tab, setTab] = useState<Tab>("ringkas"); const [expanded, setExpanded] = useState(false); const [minimized, setMinimized] = useState(false); const touchY = useRef<number | null>(null); const [locating, setLocating] = useState(false);
  useEffect(() => { const h = (e: Event) => { if ((e as CustomEvent<string>).detail === "panel") { setLayersOpen(false); setMinimized(false); setExpanded(false); } }; window.addEventListener("mg:tour-prep", h); return () => window.removeEventListener("mg:tour-prep", h); }, []);
  const bboxRef = useRef<string>("");

  useEffect(() => { try { const s = JSON.parse(localStorage.getItem("mg:pt") || "null"); if (s?.lat) { setPt(s); setView({ center: [s.lon, s.lat], zoom: 9, key: 0 }); } const b = localStorage.getItem("mg:basemap") as Basemap | null; if (b) setBasemap(b); } catch {} setReady(true); }, []);
  useEffect(() => { localStorage.setItem("mg:basemap", basemap); }, [basemap]);

  const pointSeq = useRef(0);
  const loadPoint = useCallback(async (p: { lat: number; lon: number }, force = false) => {
    const seq = ++pointSeq.current; // drop stale responses (a slower earlier request must never overwrite the newer point)
    setInfoLoading(true); setInfoErr(null);
    try { const d = await get<Point>("/api/v2/point?" + snapQuery(p.lat, p.lon), force); if (seq === pointSeq.current) setInfo(d); }
    catch { if (seq === pointSeq.current) setInfoErr("Data live untuk titik ini belum bisa dimuat. Coba lagi sebentar."); } finally { if (seq === pointSeq.current) setInfoLoading(false); }
  }, []);
  useEffect(() => { if (!ready) return; loadPoint(pt); localStorage.setItem("mg:pt", JSON.stringify(pt)); return visibleInterval(() => loadPoint(pt, true), 5 * 60_000); }, [pt, loadPoint, ready]);

  useEffect(() => {
    const live = (force = false) => {
      get<{ items: Quake[]; fetched_at: string }>("/api/v2/quakes", force).then((d) => { setQuakes(d.items); setQuakeAt(d.fetched_at); }).catch(() => undefined);
      get<{ floods: FC; reports: FC }>("/api/v2/floods", force).then((d) => { setFloods(d.floods); setPbReports(d.reports); }).catch(() => undefined);
      get<FC>("/api/v2/reports", force).then(setCommunity).catch(() => undefined);
      fetch("https://api.rainviewer.com/public/weather-maps.json").then((r) => r.json()).then((d) => { const f = d.radar?.past?.at(-1); if (f) setRadar({ host: d.host, path: f.path, time: f.time }); }).catch(() => undefined);
    };
    live(); return visibleInterval(() => live(true), 3 * 60_000);
  }, []);

  const onBounds = useCallback((b: [number, number, number, number]) => {
    const r = b.map((x, i) => (i < 2 ? Math.floor(x / 2) * 2 : Math.ceil(x / 2) * 2)); const key = r.join(",");
    if (key === bboxRef.current) return; bboxRef.current = key;
    get<FC>("/api/v2/sentinel?bbox=" + key).then(setSentinel).catch(() => undefined);
  }, []);
  const onPick = useCallback((lon: number, lat: number) => { setPt({ lat, lon }); setSel(null); setMinimized(false); }, []);
  const onFeature = useCallback((f: Picked | null) => { setSel(f); if (f) { setExpanded(false); setMinimized(false); setLayersOpen(false); } }, []);

  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => get<{ items: typeof hits }>("/api/v2/search?q=" + encodeURIComponent(q.trim())).then((d) => setHits(d.items)).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  const go = (lat: number, lon: number, zoom = 12) => { setPt({ lat, lon }); setView((v) => ({ center: [lon, lat], zoom, key: v.key + 1 })); setSel(null); };
  const locate = () => { if (!navigator.geolocation) return; setLocating(true); navigator.geolocation.getCurrentPosition((p) => { setLocating(false); go(p.coords.latitude, p.coords.longitude, 13); }, () => setLocating(false), { enableHighAccuracy: true, timeout: 10000 }); };

  const quakeFC = useMemo<FC>(() => ({ type: "FeatureCollection", features: quakes.map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: [x.lon, x.lat] }, properties: { ...x } })) }), [quakes]);
  const reportsFC = useMemo<FC | undefined>(() => (pbReports || community) ? { type: "FeatureCollection", features: [...(pbReports?.features || []), ...(community?.features || [])] } : undefined, [pbReports, community]);
  const point = useMemo<[number, number]>(() => [pt.lon, pt.lat], [pt]);
  const counts = { radar: radar ? 1 : 0, sentinel: sentinel?.features.length ?? 0, quakes: quakes.length, floods: floods?.features.length ?? 0, reports: reportsFC?.features.length ?? 0 };
  const s1 = sentinel?.features.filter((f) => f.properties?.mission === "S1").length ?? 0;
  const OVL: { k: Overlay; label: string; note: string }[] = [
    { k: "radar", label: "Radar hujan", note: radar ? "RainViewer · " + wib(new Date(radar.time * 1000).toISOString()) : "memuat" },
    { k: "sentinel", label: "Jejak Sentinel-1/2", note: s1 + " SAR · " + (counts.sentinel - s1) + " optik · 12 hari" },
    { k: "quakes", label: "Gempa BMKG", note: counts.quakes + " kejadian terbaru" },
    { k: "floods", label: "Genangan PetaBencana", note: counts.floods ? counts.floods + " area aktif" : "0 area aktif saat ini" },
    { k: "reports", label: "Laporan warga", note: counts.reports + " laporan 7 hari" },
    { k: "rivers", label: "Aliran sungai & bantaran", note: "OpenFreeMap · OSM Hydrography · tile CDN, selalu aktif" },
  ];

  const lvl: Lvl = info?.risk.level ?? "normal";
  return (
    <div className="fixed inset-0 overflow-hidden lg:left-56">
      {ready && <LiveMap basemap={basemap} overlays={ov} radarPath={radar?.path ?? null} radarHost={radar?.host ?? ""} quakes={quakeFC} sentinel={sentinel} floods={floods} reports={reportsFC}
        point={point} center={view.center} zoom={view.zoom} flyKey={view.key} onPick={onPick} onFeature={onFeature} onBounds={onBounds} />}

      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))] lg:right-[400px]">
        <button onClick={openAbout} aria-label="Tentang MitiGaze" data-testid="about-btn-map" className="float pointer-events-auto relative flex size-11 shrink-0 items-center justify-center rounded-lg bg-surface text-ink lg:hidden"><BrandMark size={24} /><span aria-hidden className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-surface font-mono text-[10px] font-semibold leading-none text-muted ring-1 ring-line">i</span></button>
        <div className="pointer-events-auto relative min-w-0 flex-1 lg:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-3 size-5 text-muted" strokeWidth={SW} />
          <input aria-label="Cari lokasi" data-tour="map-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kelurahan, kota, alamat" inputMode="search" enterKeyHint="search"
            className="float h-11 w-full rounded-lg bg-surface pl-10 pr-9 text-base text-ink placeholder:text-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-accent" />
          {q && <button aria-label="Hapus pencarian" onClick={() => setQ("")} className="absolute right-1 top-0 flex size-11 items-center justify-center text-muted"><X className="size-4" strokeWidth={SW} /></button>}
          {hits.length === 0 && <div className="mt-2 flex"><ProactiveChip /></div>}
          {hits.length > 0 && (
            <ul role="listbox" className="float absolute inset-x-0 top-12 max-h-80 overflow-y-auto rounded-lg bg-surface py-1">
              {hits.map((h) => <li key={h.name + h.lat}><button onClick={() => { setQ(""); setHits([]); go(h.lat, h.lon, 13); }} className="flex min-h-12 w-full flex-col items-start px-3 py-2 text-left hover:bg-raised">
                <span className="text-sm font-medium">{h.name}</span><span className="text-xs text-muted">{h.detail} · {h.source}</span></button></li>)}
            </ul>
          )}
        </div>
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <button aria-label="Lapisan peta" data-tour="map-layers" aria-expanded={layersOpen} onClick={() => { setLayersOpen((x) => !x); setLegendOpen(false); }} className={"float flex size-11 items-center justify-center rounded-lg " + (layersOpen ? "bg-ink text-surface" : "bg-surface text-ink")}><Layers className="size-5" strokeWidth={SW} /></button>
          <LegendButton open={legendOpen} onClick={() => { setLegendOpen((x) => !x); setLayersOpen(false); }} />
          <Link href={"/lapor?lat=" + pt.lat.toFixed(5) + "&lon=" + pt.lon.toFixed(5)} aria-label="Laporkan kondisi di titik ini" data-tour="map-report" className="float flex size-11 items-center justify-center rounded-lg bg-ink text-surface lg:hidden"><Megaphone className="size-5" strokeWidth={SW} /></Link>
          <button aria-label="Panduan · Mulai panduan halaman ini" data-testid="tour-btn-map" onClick={() => startTour()} className="float flex size-11 items-center justify-center rounded-lg bg-surface text-ink lg:hidden"><CircleHelp className="size-5" strokeWidth={SW} /></button>
          <button aria-label="Gunakan lokasi saya" onClick={locate} className="float flex size-11 items-center justify-center rounded-lg bg-surface text-ink">{locating ? <Loader2 className="size-5 animate-spin" strokeWidth={SW} /> : <LocateFixed className="size-5" strokeWidth={SW} />}</button>
        </div>
      </div>

      <AlertBanner onSee={(lat, lon) => go(lat, lon, 11)} />

      <MapLegend open={legendOpen} onOpenChange={setLegendOpen} lat={pt.lat} lon={pt.lon} basemap={basemap} ov={ov} onToggle={(k) => setOv((v) => ({ ...v, [k]: !v[k] }))} />
      {layersOpen && (
        <div className="float appear absolute inset-x-0 bottom-[calc(var(--nav-h)+var(--safe-b))] z-30 max-h-[70dvh] overflow-y-auto rounded-t-2xl bg-surface p-3 lg:inset-x-auto lg:bottom-auto lg:right-[600px] lg:top-[68px] lg:w-[320px] lg:rounded-xl" data-testid="layer-panel">
          <div className="flex items-center justify-between px-1"><p className="text-xs font-medium text-muted">Peta dasar</p><button onClick={() => setLayersOpen(false)} className="flex h-11 items-center gap-1 text-[13px] font-medium text-ink lg:hidden" aria-label="Tutup lapisan">Selesai<X className="size-4" strokeWidth={SW} /></button></div>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-raised p-1" role="radiogroup" aria-label="Peta dasar">
            {BASEMAPS.map((b) => <button key={b.k} role="radio" aria-checked={basemap === b.k} onClick={() => setBasemap(b.k)} className={"h-10 rounded-md text-sm " + (basemap === b.k ? "bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,.12)]" : "text-muted")}>{b.label}</button>)}
          </div>
          <p className="mt-1.5 px-1 text-[12px] text-subtle">{BASEMAPS.find((b) => b.k === basemap)?.note}</p>
          <p className="mt-3 px-1 text-xs font-medium text-muted">Data live</p>
          <ul className="mt-1">
            {OVL.map((o) => <li key={o.k}><label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-1 hover:bg-raised">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={ov[o.k]} onChange={() => setOv((v) => ({ ...v, [o.k]: !v[o.k] }))} />
              <span className="min-w-0 flex-1"><span className="block text-sm">{o.label}</span><span className="block truncate text-[12px] text-subtle">{o.note}</span></span></label></li>)}
          </ul>
        </div>
      )}

      {minimized && !layersOpen && (
        <button onClick={() => setMinimized(false)} data-testid="sheet-pill" aria-label="Buka panel kondisi titik" className="float appear absolute inset-x-3 bottom-[calc(var(--nav-h)+var(--safe-b)+8px)] z-20 flex h-[54px] items-center gap-3 rounded-xl bg-surface px-4 text-left lg:hidden">
          <span aria-hidden className={"size-2.5 shrink-0 rounded-full " + DOT[lvl]} />
          <span className="min-w-0 flex-1 truncate text-[14px]"><span className="font-semibold" data-testid="pill-title">{sel ? selLabel(sel).title : info?.location.name || "Titik peta · " + pt.lat.toFixed(2) + ", " + pt.lon.toFixed(2)}</span>{sel ? <span className="text-muted"> · {selLabel(sel).kind}</span> : info && <span className="text-muted"> · <span className="font-mono tabular-nums text-ink" data-testid="pill-score">{Math.round(info.risk.score)}</span> {info.risk.label}</span>}</span>
          <ChevronUp className="size-5 shrink-0 text-muted" strokeWidth={SW} />
        </button>
      )}
      {/* single exclusive surface: point sheet OR feature inspector OR (mobile) layer drawer; map stays visible */}
      <section aria-label={sel ? "Detail objek peta" : "Kondisi live titik terpilih"} data-testid="panel" data-tour="map-panel" data-state={minimized ? "min" : expanded ? "expanded" : "peek"}
        style={{ ["--peek" as string]: sel ? "320px" : "304px" }}
        className={"sheet float absolute inset-x-0 bottom-[calc(var(--nav-h)+var(--safe-b))] z-20 flex h-[min(72dvh,620px)] flex-col rounded-t-2xl bg-surface lg:inset-y-3 lg:bottom-3 lg:left-auto lg:right-3 lg:h-auto lg:w-[384px] lg:rounded-2xl " + (expanded ? "sheet-open " : "") + (layersOpen || minimized ? "max-lg:hidden" : "")}
        onTouchStart={(e) => { touchY.current = e.touches[0].clientY; }}
        onTouchEnd={(e) => { const y0 = touchY.current; touchY.current = null; if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; const tgt = e.target as HTMLElement; if (tgt.closest(".sheet-scroll")) return;
          if (dy > 48) { if (expanded) setExpanded(false); else setMinimized(true); } else if (dy < -48) setExpanded(true); }}>
        <div className="relative flex h-7 shrink-0 items-center justify-center lg:hidden">
          <button onClick={() => setExpanded((x) => !x)} aria-label={expanded ? "Ciutkan panel" : "Buka detail"} className="flex h-7 w-24 touch-none items-center justify-center"><span className="h-1 w-10 rounded-full bg-line" /></button>
          <button onClick={() => { setExpanded(false); setMinimized(true); }} data-testid="sheet-minimize" aria-label="Kecilkan panel ke bilah ringkas" className="absolute right-1 top-0 flex h-11 items-center gap-1 px-2 text-[13px] font-medium text-muted"><ChevronDown className="size-4" strokeWidth={SW} />Kecilkan</button>
        </div>
        {sel ? (
          <div className="sheet-scroll min-h-0 flex-1 px-4 pb-4 lg:pt-4"><FeatureDetail sel={sel} onClose={() => setSel(null)} onInspect={(lat, lon) => { go(lat, lon, 13); setTab("ringkas"); }} /></div>
        ) : (
          <>
            <div className="shrink-0 px-4 lg:pt-4"><Header info={info} loading={infoLoading} err={infoErr} lvl={lvl} onRetry={() => loadPoint(pt, true)} expanded={expanded} onExpand={() => setExpanded(true)} />
              {info && <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-raised p-1" role="tablist" aria-label="Rincian">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setExpanded(true); }} className={"h-9 rounded-md text-[13px] " + (tab === k ? "bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,.12)]" : "text-muted")}>{l}</button>)}</div>}
            </div>
            <div className="sheet-scroll min-h-0 flex-1 px-4 pb-3">{info && <Details info={info} tab={tab} quakes={quakes} quakeAt={quakeAt} onQuake={(x) => go(x.lat, x.lon, 7)} />}</div>
            <div className="shrink-0 border-t border-line px-4 py-2.5">
              <Link href={"/lapor?lat=" + pt.lat.toFixed(5) + "&lon=" + pt.lon.toFixed(5)} data-testid="report-cta" data-tour="map-report" className="flex h-12 items-center justify-center gap-2 rounded-lg bg-ink text-sm font-medium text-surface"><Megaphone className="size-4" strokeWidth={SW} />Laporkan kondisi di titik ini</Link>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Header({ info, loading, err, lvl, onRetry, expanded, onExpand }: { info: Point | null; loading: boolean; err: string | null; lvl: Lvl; onRetry: () => void; expanded: boolean; onExpand: () => void }) {
  if (!info && loading) return <div className="space-y-2 py-1" aria-busy><div className="skel h-5 w-40" /><div className="skel h-9 w-24" /><div className="skel h-4 w-full" /></div>;
  if (!info) return <div className="py-2 text-sm"><p className="text-ink">{err}</p><button onClick={onRetry} className="mt-2 h-11 text-sm font-medium text-accent underline underline-offset-4">Muat ulang</button></div>;
  const w = info.weather, r = info.river; const ll = { lat: info.location.lat, lon: info.location.lon };
  return (
    <div data-testid="risk-hud">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[19px] font-semibold leading-tight tracking-[-0.02em]">{info.location.name}</h1>
          <p className="truncate text-[14px] text-muted">{info.location.detail}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-[28px] font-medium leading-none tabular-nums" data-testid="risk-score">{Math.round(info.risk.score)}<span className="text-sm text-subtle">/100</span></p>
          <p data-testid="risk-level" className={"mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold ring-1 ring-inset " + BADGE[lvl]}><span aria-hidden className={"size-2 rounded-full " + DOT[lvl]} />{info.risk.label}</p>
          <p className="mt-1 text-[12px] text-subtle">0 aman · 100 paling berisiko</p>
        </div>
      </div>
      <p className="mt-2 text-[16px] leading-snug text-ink">{info.ai.headline}{loading && <Loader2 className="ml-1 inline size-3.5 animate-spin text-muted" />}</p>
      <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-line text-center">
        <Stat k="Hujan kini" v={w ? w.current.precipitation_mm.toFixed(1) : "—"} u="mm/jam" s={src("open-meteo", ll)} />
        <Stat k="6 jam ke depan" v={w ? w.next6h_mm.toFixed(1) : "—"} u="mm" s={info.bmkg ? src("bmkg", ll) : src("open-meteo", ll)} />
        <Stat k="Debit sungai" v={r ? "P" + r.percentile : "—"} u={r ? r.peak_m3s.toFixed(0) + " m³/s" : "tidak ada"} s={src("glofas", ll)} />
      </dl>
    </div>
  );
}
function Stat({ k, v, u, s }: { k: string; v: string; u: string; s?: SrcRef }) {
  return <div className="bg-surface px-1 py-2"><dt className="text-[12px] text-muted">{k}</dt><dd className="text-[17px] font-semibold tabular-nums">{v}</dd><dd className="text-[12px] text-subtle">{u}</dd>{s && <dd><SourceBadge s={s} /></dd>}</div>;
}

function Details({ info, tab, quakes, quakeAt, onQuake }: { info: Point; tab: Tab; quakes: Quake[]; quakeAt: string | null; onQuake: (q: Quake) => void }) {
  const ll: LL = { lat: info.location.lat, lon: info.location.lon }; const hours = info.weather?.hourly ?? []; const max = Math.max(1, ...hours.map((h) => h.mm));
  return (
    <div className="mt-3 space-y-5 text-sm" data-tab={tab}>
      {tab === "cuaca" && hours.length > 0 && (
        <section>
          <H t="Hujan per jam, 24 jam" s={<><SourceLink s={src("open-meteo", ll)} className="font-normal" /> · {ago(info.weather!.fetched_at)}</>} />
          <div className="mt-2 flex h-16 items-end gap-[2px]" aria-label="Grafik curah hujan per jam">
            {hours.map((h) => <div key={h.time} title={h.time.slice(11, 16) + " · " + h.mm + " mm"} className="flex-1 rounded-t-[2px] bg-accent/80" style={{ height: Math.max(2, (h.mm / max) * 64) + "px", opacity: h.mm ? 1 : 0.25 }} />)}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[12px] text-subtle"><span>{hours[0].time.slice(11, 16)}</span><span>maks {max === 1 && !hours.some((h) => h.mm) ? "0" : max.toFixed(1)} mm</span><span>{hours.at(-1)!.time.slice(11, 16)}</span></div>
        </section>
      )}
      {tab === "cuaca" && <section>
        <H t="Komposisi skor" s={"dihitung " + wib(info.risk.computed_at)} />
        <table className="mt-2 w-full text-left text-[13px]"><tbody>
          {info.risk.factors.map((f) => <tr key={f.key} className="border-t border-line align-top"><td className="py-2 pr-2"><span className="block">{f.label}</span><span className="block text-[12px] text-muted">{f.value}</span><span className="block text-[12px] text-subtle"><SourceLink s={resolveSource(f.source + " " + f.key + " " + f.label, ll)} label={f.source} className="font-normal" testId="factor-src" />{f.at ? " · " + ago(f.at) : ""}</span></td>
            <td className="py-2 text-right font-mono tabular-nums"><span className="block">{f.contribution.toFixed(1)}</span><span className="block text-[12px] text-subtle">bobot {f.weight}%</span></td></tr>)}
        </tbody></table>
        <p className="mt-1 text-[12px] text-subtle">{info.risk.method}</p>
        {info.sources_down.length > 0 && <p className="mt-1 text-[12px] text-warn-ink">Sumber tertunda: {info.sources_down.join(", ")}. Bobot dinormalisasi.</p>}
      </section>}
      {tab === "cuaca" && info.bmkg && (
        <section>
          <H t={"Prakiraan BMKG · " + info.bmkg.desa} s={<><SourceLink s={src("bmkg", ll)} className="font-normal" /> · {ago(info.bmkg.fetched_at)}</>} />
          <ul className="mt-2 grid grid-cols-4 gap-2">{info.bmkg.next.slice(0, 8).map((n) => <li key={n.local_datetime} className="rounded-md bg-raised px-2 py-1.5"><span className="block font-mono text-[11px] text-muted">{n.local_datetime.slice(11, 16)}</span><span className="block truncate text-[12px]">{n.desc}</span><span className="block font-mono text-[12px] text-subtle">{n.tp_mm} mm · {n.temp_c}°</span></li>)}</ul>
        </section>
      )}
      {tab === "ringkas" && <section>
        <H t="Langkah yang disarankan" s="analisis otomatis" />
        <ul className="mt-2 space-y-2 text-[15px] leading-relaxed">{info.ai.actions.slice(0, 2).map((a) => <li key={a} className="flex gap-2.5"><span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />{a}</li>)}</ul>
        <HydroPreview lat={info.location.lat} lon={info.location.lon} />
        {info.mitigation_profile && <MitigationBlock m={info.mitigation_profile} ll={ll} />}
        <p className="mt-3 text-[12px] text-muted">Sumber: {info.risk.factors.length} faktor live · skor dihitung {wib(info.risk.computed_at)}. Buka tab Cuaca & skor untuk rincian. <SourceLink s={src("open-meteo", ll)} className="font-normal" /> · <SourceLink s={src("glofas", ll)} className="font-normal" /> · <SourceLink s={src("inatews", ll)} className="font-normal" /></p>
      </section>}
      {tab === "gempa" && <section>
        <H t="Gempa terkini BMKG" s={<><SourceLink s={src("inatews", ll)} className="font-normal" />{quakeAt ? " · " + ago(quakeAt) : ""}</>} />
        <ul className="mt-1 divide-y divide-line">{quakes.slice(0, 6).map((x) => <li key={x.id} className="flex items-center gap-2"><button onClick={() => onQuake(x)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 text-left">
          <span className="w-12 shrink-0 font-mono text-base font-medium tabular-nums">M{x.magnitude.toFixed(1)}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-[13px]">{x.location}</span><span className="block text-[12px] text-muted">{wib(x.occurred_at, true)} · {x.depth_km} km · {x.tsunami?.toLowerCase().includes("tidak") ? "tidak berpotensi tsunami" : x.tsunami || (x.felt ? "dirasakan" : "")}</span></span></button><SourceBadge s={featureSource("quakes", x as unknown as Record<string, unknown>, [x.lon, x.lat]).primary} className="shrink-0" /></li>)}</ul>
      </section>}
      
      <p className="text-[12px] leading-relaxed text-subtle"><SourceFooter p={ll} /> MitiGaze bukan pengganti peringatan resmi BMKG/BNPB/BPBD. Respons {info.timings_ms} ms.</p>
    </div>
  );
}
function H({ t, s }: { t: string; s?: ReactNode }) { return <div className="flex items-baseline justify-between gap-2"><h2 className="text-[15px] font-semibold tracking-[-0.01em]">{t}</h2>{s && <span className="shrink-0 text-[12px] text-subtle">{s}</span>}</div>; }

const HZ_ID: Record<string, string> = { flood: "Banjir", earthquake: "Gempa", wind: "Angin kencang", haze: "Kabut asap", volcano: "Gunung api", fire: "Kebakaran", banjir: "Banjir", genangan: "Genangan", longsor: "Longsor", gempa: "Gempa", pohon_tumbang: "Pohon tumbang", jalan_putus: "Jalan putus", lainnya: "Lainnya" };
function needsFor(type: string, depth: number | null, mag?: number): { need: string; follow: string } {
  if (type === "earthquake" || type === "gempa") return mag && mag >= 6 ? { need: "Pemeriksaan bangunan, tenda darurat, layanan kesehatan", follow: "Pantau rilis BMKG & BPBD, waspadai gempa susulan, jauhi bangunan retak." } : { need: "Pemeriksaan kerusakan ringan", follow: "Waspadai gempa susulan; laporkan kerusakan ke BPBD setempat." };
  if (type === "flood" || type === "banjir" || type === "genangan") {
    if (depth != null && depth >= 70) return { need: "Evakuasi (perahu karet), posko pengungsian, makanan siap saji, air bersih", follow: "Hubungi BPBD/112, matikan listrik rumah, ungsikan lansia & anak lebih dulu." };
    if (depth != null && depth >= 30) return { need: "Pompa air, logistik air bersih, pengamanan listrik", follow: "Pindahkan barang ke tempat tinggi, hindari berkendara melewati genangan." };
    return { need: "Pembersihan saluran, pemantauan genangan", follow: "Pantau kenaikan air dan laporkan bila bertambah dalam." };
  }
  if (type === "wind" || type === "pohon_tumbang") return { need: "Pemotongan pohon tumbang, perbaikan atap & jaringan listrik", follow: "Jauhi pohon besar & tiang listrik, laporkan ke PLN/BPBD." };
  if (type === "longsor" || type === "jalan_putus") return { need: "Alat berat pembersih material, rambu penutupan jalan", follow: "Jangan melintas di bawah tebing, ikuti jalur alternatif dari petugas." };
  return { need: "Penilaian lapangan", follow: "Ikuti arahan BPBD setempat." };
}
function selLabel(sel: Picked): { title: string; kind: string } {
  const p = sel.props as Record<string, string | number | null>; const cap = (x: string) => x.toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());
  if (sel.layer === "sentinel") return { title: String(p.platform || "Sentinel").toUpperCase() + " · " + (p.datetime ? wib(String(p.datetime), true) : "scene"), kind: p.mission === "S1" ? "Sentinel-1 SAR" : "Sentinel-2" };
  if (sel.layer === "quakes") return { title: "M" + Number(p.magnitude).toFixed(1) + " " + String(p.location || "Gempa"), kind: "Gempa BMKG" };
  if (sel.layer === "floods") return { title: [p.name, p.parent].filter(Boolean).join(", ") || "Genangan banjir", kind: "Genangan" };
  if (sel.layer === "reports") { const ty = String(p.disaster_type || p.type || "lainnya"); return { title: (HZ_ID[ty] || cap(ty)) + (p.city ? " · " + cap(String(p.city)) : " · " + sel.lngLat[1].toFixed(2) + ", " + sel.lngLat[0].toFixed(2)), kind: "Laporan" }; }
  return { title: "Titik peta · " + sel.lngLat[1].toFixed(2) + ", " + sel.lngLat[0].toFixed(2), kind: "Objek peta" };
}

function KindIcon({ layer, aid }: { layer: string; aid?: boolean }) {
  const c = "size-3.5 shrink-0"; if (layer === "sentinel") return <Satellite className={c} strokeWidth={SW} />; if (layer === "quakes") return <Activity className={c} strokeWidth={SW} />; if (layer === "floods") return <Waves className={c} strokeWidth={SW} />;
  if (layer === "reports") return aid ? <LifeBuoy className={c} strokeWidth={SW} /> : <Camera className={c} strokeWidth={SW} />; return <MapPin className={c} strokeWidth={SW} />;
}
function FeatureSource({ fs }: { fs: ReturnType<typeof featureSource> }) {
  return (
    <div className="mt-3 rounded-xl bg-raised px-3.5 py-3" data-testid="feature-source">
      <p className="text-[12px] text-muted">Sumber data · {fs.primary.name}</p>
      <SourceButton s={fs.primary} label="Buka sumber asli" />
      {fs.extra.length > 0 && <p className="mt-1.5 flex flex-wrap gap-x-4 text-[13px]">{fs.extra.map((e) => <SourceLink key={e.url} s={e} className="min-h-9" />)}</p>}
    </div>
  );
}
function FeatureDetail({ sel, onClose, onInspect }: { sel: Picked; onClose: () => void; onInspect: (lat: number, lon: number) => void }) {
  const p = sel.props as Record<string, string | number | null>; const fs = featureSource(sel.layer, p as Record<string, unknown>, sel.lngLat);
  let title = "", rows: [string, string][] = [], img: string | null = null, link: string | null = null, kind = "";
  let nf: { need: string; follow: string } | null = null;
  if (sel.layer === "sentinel") { kind = p.mission === "S1" ? "Sentinel-1 SAR" : "Sentinel-2 optik"; title = String(p.platform || "").toUpperCase(); img = (p.thumbnail as string) || null; link = p.browser as string;
    rows = [["Akuisisi", wib(String(p.datetime), true)], ["Orbit", (p.orbit_state || "—") + (p.relative_orbit != null ? " · rel " + p.relative_orbit : "")], p.mission === "S1" ? ["Polarisasi", (p.instrument_mode || "") + " " + (p.polarizations || "—")] : ["Tutupan awan", p.cloud_cover != null ? Number(p.cloud_cover).toFixed(0) + "%" : "—"], ["Produk", String(p.product || "—")]]; }
  else if (sel.layer === "quakes") { kind = "Gempa BMKG"; title = "M" + Number(p.magnitude).toFixed(1) + " · " + p.location; img = shakemapImage(p.shakemap_url);
    rows = [["Waktu", wib(String(p.occurred_at), true)], ["Pusat gempa", String(p.location || "—")], ["Kedalaman", p.depth_km + " km"], ["Tsunami", String(p.tsunami || "—")], ["Dirasakan", String(p.felt || "—")], ["Sumber", "BMKG TEWS"]]; nf = needsFor("earthquake", null, Number(p.magnitude)); }
  else if (sel.layer === "reports") { kind = String(p.source); title = p.disaster_type ? String(p.disaster_type) : String(p.type || "laporan"); img = (p.image_url as string) || null; link = (p.url as string) || null;
    { const ty = String(p.disaster_type || p.type || "lainnya"), d = p.depth_cm != null && p.depth_cm !== "" ? Number(p.depth_cm) : null; title = (HZ_ID[ty] || ty) + (p.city ? " · " + String(p.city).replace(/w/g, (m) => m.toUpperCase()) : "");
      const impact = d == null ? "Tidak dilaporkan" : d >= 150 ? d + " cm · setinggi atap, rumah terendam" : d >= 70 ? d + " cm · setinggi dada orang dewasa" : d >= 30 ? d + " cm · selutut–sepinggang, kendaraan kecil tidak bisa lewat" : d + " cm · genangan sebatas mata kaki";
      const aidCat = p.report_kind === "aid" ? String(p.aid_category || "") : null;
      if (aidCat !== null) { const AL: Record<string, string> = { evakuasi: "Evakuasi", air_bersih: "Air bersih", makanan: "Makanan", medis: "Medis", pengungsian: "Pengungsian" }; kind = "Permintaan bantuan warga"; title = "Butuh bantuan · " + (AL[aidCat] || "Darurat") + (p.people_count ? " (" + p.people_count + " org)" : "");
        rows = [["Kebutuhan", AL[aidCat] || "Bantuan darurat"], ["Warga terdampak", p.people_count ? p.people_count + " orang" : "Tidak disebut"], ["Lokasi", sel.lngLat[1].toFixed(4) + ", " + sel.lngLat[0].toFixed(4)], ["Catatan", String(p.text || "—")], ["Status", String(p.status || "—")], ["Sumber & waktu", String(p.source) + " · " + wib(String(p.created_at), true)]];
        nf = { need: AL[aidCat] || "Bantuan darurat", follow: "Diteruskan ke antrean prioritas petugas BPBD di Ruang Operasi." }; } else {
      rows = [["Jenis", HZ_ID[ty] || ty], ["Lokasi", (p.city ? String(p.city).toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase()) + " · " : "") + sel.lngLat[1].toFixed(4) + ", " + sel.lngLat[0].toFixed(4)], ["Kedalaman / dampak", impact], ["Keterangan lapangan", String(p.text || "—")], ["Status", String(p.status || p.verdict || "—")], ["Sumber & waktu", String(p.source) + (p.channel ? " (" + p.channel + ")" : "") + " · " + wib(String(p.created_at), true)]];
      nf = needsFor(ty, d); } } }
  else if (sel.layer === "floods") { kind = "Genangan PetaBencana"; title = String(p.name) + ", " + p.parent; rows = [["Jenis", "Banjir (area genangan aktif)"], ["Kota", String(p.city)], ["Tingkat", p.state != null ? "Level " + p.state + " PetaBencana" : "—"], ["Sumber & waktu", "PetaBencana.id · " + wib(String(p.last_updated), true)]]; nf = needsFor("flood", p.state != null && Number(p.state) >= 3 ? 70 : 30); }
  return (
    <div className="pb-2" data-testid="feature-detail">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="inline-flex items-center gap-1.5 rounded-md bg-raised px-2 py-1 text-[12px] font-medium text-ink" data-testid="feature-badge"><KindIcon layer={sel.layer} aid={p.report_kind === "aid"} />{kind}</p><h2 className="text-[18px] font-semibold capitalize leading-snug tracking-[-0.02em]">{title}</h2></div>
        <button aria-label="Kembali ke titik" onClick={onClose} className="-mr-2 flex h-11 shrink-0 items-center gap-1 px-2 text-[13px] font-medium text-ink"><X className="size-4" strokeWidth={SW} />Tutup</button></div>
      {img && <img src={img} alt={"Pratinjau " + kind} loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; }} className="mt-2 max-h-48 w-full rounded-lg bg-raised object-contain" />}
      {sel.layer === "reports" && p.photo_url && <div className="mt-2" data-testid="incident-photo"><img src={API_ORIGIN + String(p.photo_url)} alt="Foto laporan warga terverifikasi" loading="lazy" className="max-h-56 w-full rounded-lg bg-ink/90 object-contain" />{p.photo_auth_status && <div className="mt-1.5"><PhotoBadge status={p.photo_auth_status as "verified_live"} score={p.photo_auth_score != null ? Number(p.photo_auth_score) : null} /></div>}</div>}
      <dl className="mt-2 text-[14px]">{rows.map(([k, v]) => <div key={k} className="flex gap-3 border-t border-line py-2 first:border-0"><dt className="w-28 shrink-0 text-[13px] text-muted">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
      {nf && <div className="mt-3 rounded-xl bg-raised px-3.5 py-3 text-[14px]" data-testid="incident-needs"><p className="text-[13px] font-semibold text-ink">Kebutuhan bantuan & tindak lanjut</p><p className="mt-1 font-medium leading-snug">{nf.need}</p><p className="mt-0.5 leading-snug text-muted">{nf.follow}</p><p className="mt-1.5 text-[12px] text-subtle">{p.report_kind === "aid" ? "Permintaan langsung dari warga, sudah diverifikasi petugas." : "Disimpulkan dari jenis dan kedalaman yang dilaporkan, bukan permintaan resmi."}</p></div>}
      <div className="mt-2 flex flex-wrap gap-x-4">
        {sel.layer !== "sentinel" && <button onClick={() => onInspect(sel.lngLat[1], sel.lngLat[0])} data-testid="inspect-point" className="inline-flex h-11 items-center gap-1.5 text-sm font-medium text-ink"><Activity className="size-4" strokeWidth={SW} />Profil risiko & mitigasi titik ini</button>}
      </div>
      <FeatureSource fs={fs} />
    </div>
  );
}

function MitigationBlock({ m, ll }: { m: Mitigation; ll: LL }) {
  const n = (x: number | null | undefined) => x == null ? "—" : x.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  const [open, setOpen] = useState(false); const k = m.structural_recommendations.length;
  return (
    <section className="mt-4">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="mitigation-toggle" className="motion press flex min-h-14 w-full items-center gap-3 rounded-xl bg-raised px-3.5 py-2.5 text-left hover:bg-raised/70">
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold tracking-[-0.01em]">Mitigasi & infrastruktur · {k ? k + " rekomendasi" : "tidak ada rekomendasi"}</span>
          <span className="block truncate text-[13px] text-muted tabular-nums">Elevasi {n(m.elevation_m)} m{m.hydro_pattern ? " · debit P" + m.hydro_pattern.peak7_percentile : ""}{k ? " · " + m.structural_recommendations[0].title : ""}</span></span>
        <ChevronDown className={"size-5 shrink-0 text-muted transition-transform " + (open ? "rotate-180" : "-rotate-90")} strokeWidth={SW} />
      </button>
      {open && <MitigationFull m={m} n={n} ll={ll} />}
    </section>
  );
}
function MitigationFull({ m, n, ll }: { m: Mitigation; n: (x: number | null | undefined) => string; ll: LL }) {
  return (
    <div className="appear mt-3" data-testid="mitigation">
      <div className="flex items-baseline justify-between gap-2"><h3 className="text-[15px] font-semibold tracking-[-0.01em]">Profil kerentanan struktural</h3><span className="text-[12px] tabular-nums text-subtle">{wib(m.computed_at)}</span></div>
      <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-line text-[12px]">
        <div className="bg-surface px-2.5 py-2"><dt className="text-muted">Elevasi DEM</dt><dd className="text-[17px] font-semibold tabular-nums">{n(m.elevation_m)}<span className="text-[12px] font-normal text-subtle"> m</span></dd><dd><SourceBadge s={src("open-meteo-elevation", ll)} /></dd></div>
        <div className="bg-surface px-2.5 py-2"><dt className="text-muted">Debit puncak</dt><dd className="text-[17px] font-semibold tabular-nums">{m.hydro_pattern ? "P" + m.hydro_pattern.peak7_percentile : "—"}<span className="text-[12px] font-normal text-subtle"> 7 hari</span></dd><dd><SourceBadge s={src("glofas", ll)} /></dd></div>
        <div className="bg-surface px-2.5 py-2"><dt className="text-muted">Hujan 7 hari</dt><dd className="text-[17px] font-semibold tabular-nums">{m.rain_pattern ? n(m.rain_pattern.next7d_mm) : "—"}<span className="text-[12px] font-normal text-subtle"> mm</span></dd><dd><SourceBadge s={src("open-meteo", ll)} /></dd></div>
      </dl>
      <p className="mt-2.5 text-[14px] leading-snug"><span className="text-muted">Jendela pra-kejadian: </span>{m.pre_event_window.replace(/(\d)\.(\d)/g, "$1,$2")}</p>
      {m.structural_recommendations.length === 0 ? <p className="mt-3 text-[14px] text-muted">Belum ada pola kerentanan struktural yang melewati ambang di titik ini.</p> : (
        <ol className="mt-3 space-y-3" data-testid="mitigation-recs">{m.structural_recommendations.map((r) => (
          <li key={r.key} className="rounded-lg bg-raised px-3 py-2.5"><p className="flex items-start justify-between gap-2 text-[14px] font-semibold leading-snug">{r.title}<span className={"shrink-0 text-[12px] font-medium " + (r.priority === "segera" ? "text-alert-ink" : "text-subtle")}>{r.priority === "segera" ? "Segera" : r.priority === "terjadwal" ? "Terjadwal" : "Jangka menengah"}</span></p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted tabular-nums">{r.evidence.replace(/(\d)\.(\d)/g, "$1,$2")}</p><p className="mt-1 text-[14px] leading-snug">{r.action}</p></li>))}</ol>
      )}
      <p className="mt-3 text-[12px] leading-relaxed text-subtle"><SourceLink s={src("open-meteo-elevation", ll)} label={m.elevation_source} className="font-normal" /> · <SourceLink s={src("glofas", ll)} label="GloFAS 365 hari" className="font-normal" /> · <SourceLink s={src("open-meteo", ll)} label="Open-Meteo 7 hari" className="font-normal" /> · <SourceLink s={src("bmkg", ll)} className="font-normal" /> · <SourceLink s={src("petabencana", ll)} className="font-normal" />. Rekomendasi indikatif untuk perencanaan, bukan kajian teknis.</p>
    </div>
  );
}

/** Plan 71 level 2–3: a live alert that stays visible with two clear actions.
    Siaga/Bahaya only, one per advisory per session, never blocks the map controls. */
function AlertBanner({ onSee }: { onSee: (lat: number, lon: number) => void }) {
  const { feed } = useProactive();
  const [ack, setAck] = useState<string[]>(() => { try { return JSON.parse(sessionStorage.getItem("mg:adv-ack") || "[]"); } catch { return []; } });
  const top = feed?.advisories?.find((a) => (a.severity === "bahaya" || a.severity === "siaga") && !ack.includes(a.id));
  if (!top) return null;
  const dismiss = () => { const next = [...ack, top.id]; setAck(next); try { sessionStorage.setItem("mg:adv-ack", JSON.stringify(next)); } catch {} };
  return (
    <div role="status" data-testid="alert-banner" className="float appear absolute inset-x-3 top-[104px] z-30 rounded-xl bg-surface p-3 lg:inset-x-auto lg:right-[400px] lg:top-3 lg:w-[360px]">
      <div className="flex items-start gap-2.5">
        <span aria-hidden className={"mt-1 size-2.5 shrink-0 rounded-full " + SEV_DOT[top.severity]} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className={"rounded px-1.5 py-0.5 text-[12px] font-semibold " + SEV_PILL[top.severity]}>{sevLabel(top.severity)}</span>
            <span className="truncate text-[14px] font-semibold">{top.region_name}</span>
            <span className="font-mono text-[12px] tabular-nums text-subtle">{top.confidence_score}/100</span>
          </p>
          <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted">{top.headline}</p>
        </div>
        <button onClick={dismiss} aria-label="Tutup peringatan" className="-mr-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-raised"><X className="size-4" strokeWidth={SW} /></button>
      </div>
      <div className="mt-2 flex gap-2">
        <button onClick={() => { onSee(top.lat, top.lon); dismiss(); }} className="h-10 flex-1 rounded-lg bg-ink text-[13px] font-medium text-surface">Lihat area</button>
        <button onClick={dismiss} className="h-10 flex-1 rounded-lg text-[13px] font-medium text-ink ring-1 ring-inset ring-line hover:bg-raised"><ShieldCheck className="mr-1 inline size-4" strokeWidth={SW} />Saya aman</button>
      </div>
    </div>
  );
}
