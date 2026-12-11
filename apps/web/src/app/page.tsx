"use client";
import type * as GeoJSON from "geojson";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Layers, Satellite, Activity, X, Megaphone, CheckCircle2, Circle, Loader2, MapPin } from "lucide-react";
import { MapView, type LayerKey, type MapHandle, type Selection } from "@/components/MapView";
import { RiskPanel } from "@/components/RiskPanel";
import { Button, Notice, Sheet, StatusDot, SW, inputCls } from "@/components/ui";
import { ATTRIBUTION, DISCLAIMER } from "@/components/AppShell";
import { api, ApiError, fmtWib, timeAgo, type Kelurahan, type Quake, type Risk, type Level } from "@/lib/api";
import { useApp } from "@/lib/store";

const PILLS: { key: LayerKey; label: string }[] = [
  { key: "flood", label: "Banjir satelit" }, { key: "reports", label: "Laporan" }, { key: "earthquakes", label: "Gempa" },
  { key: "evacuation", label: "Evakuasi" }, { key: "risk-zones", label: "Zona risiko" },
];
const HOTSPOTS = [
  { key: "jakarta", label: "Kampung Melayu, Jakarta Timur", adm4: "31.75.03.1001" },
  { key: "bekasi", label: "Bekasijaya, Kota Bekasi", adm4: "32.75.01.1001" },
  { key: "semarang", label: "Bandarharjo, Semarang", adm4: "33.74.02.1001" },
  { key: "bengkulu", label: "Berkas, Kota Bengkulu", adm4: "17.71.03.1001" },
];

type Step = { label: string; detail?: string; state: "idle" | "run" | "done" | "fail" };
interface DemoOut {
  status: string; polygon_id: string; area_km2: number; confidence: number; adm4: string; kelurahan: string; scene_source: string;
  scene: { id: string; acquired_at: string }; timings_ms: { total: number };
  event: { risk: Risk[]; alerts: { alert_id: string; level: string; delivery: { recipients: number } }[]; silent_verified_reports: number };
}

export default function PetaPage() {
  const { resolvedTheme, signedIn, demoLogin, toast } = useApp();
  const mapRef = useRef<MapHandle>(null);
  const [visible, setVisible] = useState<Record<LayerKey, boolean>>({ flood: true, reports: true, earthquakes: true, evacuation: true, "risk-zones": true });
  const [refreshKey, setRefreshKey] = useState(0);
  const [mapState, setMapState] = useState<{ loading: boolean; error: string | null; stale: boolean; counts: Partial<Record<LayerKey, number>> }>({ loading: true, error: null, stale: false, counts: {} });
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Kelurahan[]>([]);
  const [kel, setKel] = useState<{ adm4: string; name: string } | null>({ adm4: "31.75.03.1001", name: "Kampung Melayu" });
  const [risk, setRisk] = useState<Risk | null>(null);
  const [riskErr, setRiskErr] = useState<string | null>(null);
  const [quake, setQuake] = useState<{ q: Quake; stale: boolean } | null>(null);
  const [sel, setSel] = useState<Selection | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const [hotspot, setHotspot] = useState(HOTSPOTS[0]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [running, setRunning] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);

  const loadRisk = useCallback(async (adm4: string) => {
    setRiskErr(null);
    try { setRisk((await api<Risk>("/api/v1/risk/" + adm4)).data); } catch (e) { setRiskErr(e instanceof ApiError ? e.message : "Gagal memuat skor"); }
  }, []);

  useEffect(() => { if (kel) loadRisk(kel.adm4); }, [kel, loadRisk]);
  useEffect(() => {
    api<{ items: Quake[]; delayed?: boolean }>("/api/v1/bmkg/earthquakes").then(({ data, stale }) => data.items?.[0] && setQuake({ q: data.items[0], stale })).catch(() => undefined);
  }, [refreshKey]);
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api<{ items: Kelurahan[] }>("/api/v1/locations/search?q=" + encodeURIComponent(q.trim())).then(({ data }) => setResults(data.items.slice(0, 8))).catch(() => setResults([])), 220);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (k: Kelurahan) => { setKel({ adm4: k.adm4, name: k.kelurahan }); setQ(""); setResults([]); mapRef.current?.flyTo(k.lon, k.lat, 14); };

  const runDemo = async () => {
    setRunning(true);
    const s: Step[] = [
      { label: "Cari scene Sentinel-1 terbaru (CDSE STAC)", state: "run" }, { label: "Deteksi banjir SAR → poligon PostGIS", state: "idle" },
      { label: "Skor risiko kelurahan", state: "idle" }, { label: "Alert geofence dikirim", state: "idle" }, { label: "Laporan warga → verifikasi senyap", state: "idle" },
    ];
    setSteps([...s]);
    const upd = (i: number, p: Partial<Step>) => { s[i] = { ...s[i], ...p }; setSteps([...s]); };
    try {
      const { data: d } = await api<DemoOut>("/api/v1/satellite/trigger-demo-scene", { method: "POST", json: { hotspot: hotspot.key, severity: 0.8, simulate_heavy_rain: true } });
      if (d.status !== "flood_detected") throw new ApiError(0, "Tidak ada banjir terdeteksi pada scene ini.");
      upd(0, { state: "done", detail: d.scene.id.slice(0, 32) + "… · " + (d.scene_source === "live" ? "live" : "cache") });
      upd(1, { state: "done", detail: d.area_km2.toFixed(2) + " km² · keyakinan " + Math.round(d.confidence * 100) + "%" });
      const r = d.event.risk.find((x) => x.adm4 === d.adm4) || d.event.risk[0];
      if (r) { setRisk(r); upd(2, { state: "done", detail: r.score.toFixed(1) + " · " + r.level.toUpperCase() }); } else upd(2, { state: "fail", detail: "Tidak ada skor" });
      const a = d.event.alerts[0];
      upd(3, a ? { state: "done", detail: a.level.toUpperCase() + " · " + a.delivery.recipients + " penerima dalam geofence" } : { state: "fail", detail: "Level di bawah Siaga — tidak ada alert" });
      setKel({ adm4: d.adm4, name: d.kelurahan });
      setRefreshKey((k) => k + 1);
      const fc = (await api<GeoJSON.FeatureCollection>("/api/v1/layers/flood")).data;
      const f = fc.features.find((x) => String(x.id) === d.polygon_id || x.properties?.id === d.polygon_id);
      const ring = f && f.geometry.type === "MultiPolygon" ? f.geometry.coordinates[0][0] : null;
      if (ring) mapRef.current?.flyTo(ring[0][0], ring[0][1], 13.5);
      upd(4, { state: "run" });
      if (!signedIn) await demoLogin("citizen");
      if (!ring) throw new ApiError(0, "Poligon tidak ditemukan di lapisan peta");
      const { data: rep } = await api<{ verified_by_satellite: boolean; verification_label: string; risk?: Risk }>("/api/v1/reports", {
        method: "POST", json: { lat: ring[0][1], lon: ring[0][0], type: "banjir", description: "Simulasi EKRAF: air setinggi lutut di gang depan rumah." } });
      upd(4, { state: rep.verified_by_satellite ? "done" : "fail", detail: rep.verified_by_satellite ? "Terkonfirmasi Satelit" : "Menunggu verifikasi" });
      if (rep.risk) setRisk(rep.risk);
      setRefreshKey((x) => x + 1);
      toast("Simulasi selesai dalam " + (d.timings_ms.total / 1000).toFixed(1) + " dtk. Laporan warga terkonfirmasi satelit.");
    } catch (e) {
      const i = s.findIndex((x) => x.state === "run");
      if (i >= 0) upd(i, { state: "fail", detail: e instanceof Error ? e.message : "Gagal" });
      toast(e instanceof Error ? e.message : "Simulasi gagal", "error");
    } finally { setRunning(false); }
  };

  const inspector = useMemo(() => sel && <Inspector sel={sel} />, [sel]);

  return (
    <div className="relative h-[calc(100dvh-48px-var(--nav-h)-var(--safe-b))] overflow-hidden lg:h-auto lg:flex-1">
      <div className="flex h-full">
        <div className="relative min-w-0 flex-1">
          <MapView ref={mapRef} theme={resolvedTheme} visible={visible} refreshKey={refreshKey} onSelect={setSel} onState={setMapState} />

          {/* Top overlay: search + quake strip + layer pills */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 space-y-2 p-3">
            <div className="pointer-events-auto relative max-w-md">
              <Search className="pointer-events-none absolute left-3 top-3 size-5 text-muted" strokeWidth={SW} />
              <input aria-label="Cari kelurahan" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kelurahan atau kota"
                className={inputCls + " h-11 rounded-md bg-surface pl-10"} />
              {results.length > 0 && (
                <ul className="appear absolute inset-x-0 top-12 max-h-72 overflow-y-auto rounded-md border border-line bg-surface" role="listbox">
                  {results.map((k) => (
                    <li key={k.adm4}><button onClick={() => pick(k)} className="motion flex min-h-11 w-full flex-col items-start px-3 py-2 text-left hover:bg-raised">
                      <span className="text-sm font-medium">{k.kelurahan}</span><span className="text-xs text-muted">{k.kecamatan} · {k.kotkab}</span></button></li>
                  ))}
                </ul>
              )}
            </div>
            {quake && (
              <div className="pointer-events-auto flex max-w-md items-center gap-2 rounded-md border border-line bg-surface/95 px-3 py-2 text-xs" data-testid="quake-strip">
                <Activity className="size-4 shrink-0 text-danger" strokeWidth={SW} />
                <span className="num font-semibold">M{quake.q.magnitude.toFixed(1)}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{quake.q.location} · {timeAgo(quake.q.occurred_at)}</span>
                <span className="shrink-0 text-muted">{quake.stale ? "tertunda" : "BMKG"}</span>
              </div>
            )}
            <div className="pointer-events-auto flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] max-sm:hidden">
              {PILLS.map((p) => <Pill key={p.key} on={visible[p.key]} label={p.label} n={mapState.counts[p.key]} onClick={() => setVisible((v) => ({ ...v, [p.key]: !v[p.key] }))} />)}
            </div>
            {(mapState.stale || mapState.error) && <div className="pointer-events-auto max-w-md"><Notice tone={mapState.error ? "danger" : "warn"}>{mapState.error || "Sebagian data tertunda — menampilkan data tersimpan terakhir."}</Notice></div>}
          </div>

          {/* Right-top tools */}
          <div className="absolute right-3 top-3 z-10 flex flex-col gap-2 max-sm:top-[112px]">
            <button onClick={() => setLayersOpen(true)} aria-label="Lapisan peta" className="motion inline-flex size-11 items-center justify-center rounded-md border border-line bg-surface sm:hidden"><Layers className="size-5" strokeWidth={SW} /></button>
            <button onClick={() => setDemoOpen(true)} data-testid="demo-open" className="motion inline-flex h-11 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm font-medium hover:bg-raised">
              <Satellite className="size-5 text-accent" strokeWidth={SW} /><span className="max-sm:sr-only">Simulasi Demo EKRAF</span>
            </button>
          </div>

          {/* Mobile bottom: risk summary + action bar (above bottom nav) */}
          <div className="absolute inset-x-0 bottom-0 z-10 space-y-2 p-3 lg:hidden">
            {risk && kel && <div className="rounded-md border border-line bg-surface/95 p-3"><RiskPanel risk={risk} name={kel.name} compact /></div>}
            <Link href="/lapor" className="motion press flex h-12 w-full items-center justify-center gap-2 rounded-md bg-accent text-base font-medium text-accent-ink"><Megaphone className="size-5" strokeWidth={SW} />Lapor Kejadian</Link>
            <p className="text-center text-[11px] leading-tight text-muted" data-testid="attribution-map">{ATTRIBUTION}<br />{DISCLAIMER}</p>
          </div>
        </div>

        {/* Desktop inspector */}
        <aside className="hidden w-[360px] shrink-0 flex-col overflow-y-auto border-l border-line bg-canvas lg:flex">
          <div className="border-b border-line p-4">
            {riskErr ? <Notice tone="danger">{riskErr}</Notice> : risk && kel ? <RiskPanel risk={risk} name={kel.name} /> : <div className="space-y-2"><div className="skel h-4 w-1/2" /><div className="skel h-8 w-1/3" /><div className="skel h-24" /></div>}
          </div>
          <div className="p-4">
            {inspector || <p className="text-sm text-muted">Pilih poligon banjir, gempa, laporan, atau titik evakuasi di peta untuk melihat detail.</p>}
          </div>
        </aside>
      </div>

      <Sheet open={!!sel} onClose={() => setSel(null)} title="Detail">{sel && <div className="lg:hidden">{inspector}</div>}</Sheet>

      <Sheet open={layersOpen} onClose={() => setLayersOpen(false)} title="Lapisan peta">
        <div className="flex flex-wrap gap-2">{PILLS.map((p) => <Pill key={p.key} on={visible[p.key]} label={p.label} n={mapState.counts[p.key]} onClick={() => setVisible((v) => ({ ...v, [p.key]: !v[p.key] }))} />)}</div>
      </Sheet>

      <Sheet open={demoOpen} onClose={() => !running && setDemoOpen(false)} title="Simulasi Demo EKRAF">
        <p className="text-sm text-muted">Menjalankan rantai nyata: scene Sentinel-1 terbaru → deteksi banjir → skor risiko → alert geofence → laporan warga terverifikasi satelit. Hujan lebat disimulasikan dan diberi label skenario demo.</p>
        <label className="mt-4 block text-sm font-medium" htmlFor="hotspot">Hotspot</label>
        <select id="hotspot" value={hotspot.key} onChange={(e) => setHotspot(HOTSPOTS.find((h) => h.key === e.target.value) || HOTSPOTS[0])} className={inputCls + " mt-1.5"}>
          {HOTSPOTS.map((h) => <option key={h.key} value={h.key}>{h.label}</option>)}
        </select>
        {steps.length > 0 && (
          <ol className="mt-4 space-y-2.5" data-testid="demo-steps">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-2.5 text-sm">
                {s.state === "done" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={SW} /> : s.state === "run" ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-accent" strokeWidth={SW} /> : s.state === "fail" ? <X className="mt-0.5 size-4 shrink-0 text-danger" strokeWidth={SW} /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={SW} />}
                <span><span className={s.state === "idle" ? "text-muted" : ""}>{s.label}</span>{s.detail && <span className="num block text-xs text-muted" data-testid={"demo-step-" + i}>{s.detail}</span>}</span>
              </li>
            ))}
          </ol>
        )}
        <Button variant="primary" size="lg" className="mt-5 w-full" onClick={runDemo} loading={running} data-testid="demo-run">{steps.length ? "Jalankan lagi" : "Jalankan simulasi"}</Button>
      </Sheet>
    </div>
  );
}

function Pill({ on, label, n, onClick }: { on: boolean; label: string; n?: number; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={"motion inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm " + (on ? "border-ink/40 bg-surface text-ink" : "border-line bg-surface/80 text-muted")}>
      <span className={"size-1.5 rounded-full " + (on ? "bg-accent" : "bg-line")} />{label}{n !== undefined && <span className="num text-xs text-muted">{n}</span>}
    </button>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-4 py-1.5 text-sm"><dt className="text-muted">{k}</dt><dd className="num text-right">{v}</dd></div>;
}

function Inspector({ sel }: { sel: Selection }) {
  const p = sel.props;
  if (sel.layer === "flood") return (
    <div className="appear"><p className="text-xs text-muted">Poligon banjir · Sentinel-1</p><h3 className="mt-0.5 text-lg font-semibold">Genangan terdeteksi satelit</h3>
      <dl className="mt-2 divide-y divide-line"><Row k="Luas" v={Number(p.area_km2).toFixed(2) + " km²"} /><Row k="Keyakinan" v={Math.round(Number(p.confidence) * 100) + "%"} /><Row k="Waktu scene" v={fmtWib(String(p.acquired_at))} /><Row k="Scene" v={<span className="break-all text-xs">{String(p.scene_id)}</span>} /></dl>
      <p className="mt-3 text-xs text-muted">Citra banjir: Sentinel-1 (ESA/Copernicus)</p></div>);
  if (sel.layer === "earthquakes") return (
    <div className="appear"><p className="text-xs text-muted">Gempa · BMKG</p><h3 className="num mt-0.5 text-lg font-semibold">M{Number(p.magnitude).toFixed(1)}</h3>
      <dl className="mt-2 divide-y divide-line"><Row k="Lokasi" v={String(p.location ?? "—")} /><Row k="Kedalaman" v={p.depth_km + " km"} /><Row k="Waktu" v={fmtWib(String(p.occurred_at))} /><Row k="Potensi" v={String(p.tsunami_potential ?? "—")} /></dl></div>);
  if (sel.layer === "reports") {
    const sat = p.verified_by_satellite === true || p.verified_by_satellite === "true";
    return (
      <div className="appear"><p className="text-xs text-muted">Laporan warga</p><h3 className="mt-0.5 text-lg font-semibold capitalize">{String(p.type).replace("_", " ")}</h3>
        <p className={"mt-2 inline-flex items-center gap-2 text-sm font-medium " + (sat ? "text-success" : "text-muted")}><Satellite className="size-4" strokeWidth={SW} />{sat ? "Terkonfirmasi Satelit" : String(p.label)}</p>
        <dl className="mt-2 divide-y divide-line"><Row k="Keyakinan" v={Math.round(Number(p.confidence) * 100) + "%"} /><Row k="Dikirim" v={timeAgo(String(p.created_at))} /></dl></div>);
  }
  if (sel.layer === "evacuation") return (
    <div className="appear"><p className="text-xs text-muted">Titik evakuasi</p><h3 className="mt-0.5 text-lg font-semibold">{String(p.name)}</h3>
      <dl className="mt-2 divide-y divide-line"><Row k="Jenis" v={String(p.type)} /><Row k="Kapasitas" v={String(p.capacity ?? "—") + " orang"} /></dl>
      <a className="motion mt-3 inline-flex h-11 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline" target="_blank" rel="noreferrer" href={"https://www.openstreetmap.org/directions?to=" + sel.lngLat[1] + "%2C" + sel.lngLat[0]}><MapPin className="size-4" strokeWidth={SW} />Rute ke titik ini</a></div>);
  return (
    <div className="appear"><p className="text-xs text-muted">Zona risiko</p><h3 className="mt-0.5 text-lg font-semibold">{String(p.kelurahan)}</h3>
      <div className="mt-2"><StatusDot level={String(p.level) as Level} /></div><dl className="mt-2 divide-y divide-line"><Row k="Skor" v={Number(p.score).toFixed(1)} /><Row k="Diperbarui" v={timeAgo(String(p.computed_at))} /></dl></div>);
}
