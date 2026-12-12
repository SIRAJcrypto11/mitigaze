"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, ArrowDownRight, ArrowUpRight, Waves, CloudRain, Droplets, Activity, LifeBuoy, Satellite, TriangleAlert } from "lucide-react";
import { API_ORIGIN } from "@/lib/api";
import { cachedFetchJson, snapQuery, visibleInterval } from "@/lib/cache";
import { jc, wib, ago, PageHead, Sec, Level, LevelBadge, AreaChips, btnPri, btnSec, type Hazards, type Area, type Lvl } from "@/lib/v3";
import { SubscribePanel } from "@/components/SubscribePanel";
import { ProactivePanel } from "@/lib/proactive";
import { SourceLink, SourceButton } from "@/components/SourceLink";
import { src, isHttps, featureSource, type SrcRef } from "@/lib/sources";

type Live = { location: { name: string; detail: string }; risk: { score: number; level: Lvl; label: string; computed_at: string }; ai: { headline: string; actions: string[]; mode: string } };
const FILTERS: [string, string][] = [["aktif", "Waspada ke atas"], ["semua", "Semua area"]];

export default function AlertsPage() {
  const router = useRouter();
  const [hz, setHz] = useState<Hazards | null>(null); const [stale, setStale] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [live, setLive] = useState<Live | null>(null); const [filter, setFilter] = useState("aktif"); const [safe, setSafe] = useState(false);
  const load = useCallback(async (force?: unknown) => { try { const r = await jc<Hazards>("/api/v3/hazards", force === true); setHz(r.data); setStale(r.stale); setErr(null); } catch { setErr("Mode offline. Data terakhir belum tersedia."); } }, []);
  useEffect(() => {
    load(); const stop = visibleInterval(load, 5 * 60_000);
    let pt = { lat: -6.225, lon: 106.87 }; try { const s = JSON.parse(localStorage.getItem("mg:pt") || "null"); if (s?.lat) pt = s; } catch {}
    cachedFetchJson<Live>(API_ORIGIN + "/api/v2/point?" + snapQuery(pt.lat, pt.lon), { ttlMs: 5 * 60_000 }).then(setLive).catch(() => undefined);
    return () => stop();
  }, [load]);
  const show = (a: { lat: number; lon: number }) => { localStorage.setItem("mg:pt", JSON.stringify({ lat: a.lat, lon: a.lon })); router.push("/"); };
  const areas = (hz ? (filter === "aktif" ? hz.active : hz.areas) : []).slice(0, 30);
  const lv = live?.risk.level;
  const pointLL = (() => { try { const s = JSON.parse(typeof window !== "undefined" ? localStorage.getItem("mg:pt") || "null" : "null"); if (s?.lat) return { lat: s.lat as number, lon: s.lon as number }; } catch {} return { lat: -6.225, lon: 106.87 }; })();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Peringatan" title="Peringatan" sub={<>Deteksi dini AI, kondisi titik Anda, dan area aktif di Indonesia dari <SourceLink s={src("bmkg")} className="font-normal underline" />, <SourceLink s={src("open-meteo")} className="font-normal underline" />, <SourceLink s={src("glofas")} className="font-normal underline" />, <SourceLink s={src("petabencana")} className="font-normal underline" />, dan <SourceLink s={src("copernicus-cdse")} label="Copernicus Sentinel" className="font-normal underline" />.</>} />
      {stale && <p className="mt-3 text-[13px] text-warn-ink">Mode offline. Data terakhir ditampilkan ({hz ? ago(hz.generated_at) : "—"}).</p>}
      <div className="mt-6 gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-8">
          <ProactivePanel onShow={(a) => show(a)} />
          <Sec label="Titik Anda" id="live-status" aside={live ? "dihitung " + wib(live.risk.computed_at, false) : undefined}>
            {!live ? <div className="mt-3 space-y-2"><div className="skel h-6 w-48" /><div className="skel h-4 w-full" /></div> : (
              <div className="card mt-3 p-4 lg:p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-[18px] font-semibold leading-snug tracking-[-0.02em]">{live.location.name}<span className="block text-[14px] font-normal tracking-normal text-muted">{live.location.detail}</span></p>
                  <p className="shrink-0 text-right"><span className="text-[28px] font-semibold tracking-[-0.02em] tabular-nums">{Math.round(live.risk.score)}</span><span className="text-[12px] text-subtle">/100</span><br /><Level l={live.risk.level} /></p>
                </div>
                <p className="mt-3 text-[15px] leading-relaxed">{lv === "normal" ? "Wilayah Anda aman saat ini. " : ""}{live.ai.headline}</p>
                <ol className="mt-2 space-y-1.5 text-[15px] leading-relaxed text-muted">{live.ai.actions.map((a, i) => <li key={a} className="flex gap-2.5"><span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-raised text-[11px] tabular-nums text-ink">{i + 1}</span>{a}</li>)}</ol>
                {lv === "bahaya" && !safe && <div className="mt-3 flex gap-2"><button className={btnPri + " h-12 flex-1"} onClick={() => router.push("/")}>Lihat area</button><button className={btnSec + " h-12 flex-1"} onClick={() => setSafe(true)}>Saya aman</button></div>}
                <p className="mt-3 flex flex-wrap items-center gap-x-3 text-[13px] text-subtle" data-testid="live-sources">Sumber:<SourceLink s={src("open-meteo", pointLL)} /><SourceLink s={src("glofas", pointLL)} /><SourceLink s={src("rainviewer", pointLL)} /><SourceLink s={src("bmkg", pointLL)} /></p>
                <p className="mt-1 text-[13px] text-subtle">Analisis otomatis MitiGaze · bukan peringatan resmi BMKG/BPBD</p>
              </div>
            )}
          </Sec>

          <Sec label={"Area aktif" + (hz ? " · " + hz.active.length + " dari " + hz.areas.length : "")} id="hazard-areas" tour="alerts-areas" aside={hz ? "diperbarui " + ago(hz.generated_at) : undefined}>
            <div className="mt-2 flex gap-1" role="tablist">{FILTERS.map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={"motion h-11 rounded-lg px-3.5 text-[14px] " + (filter === k ? "bg-ink font-medium text-surface" : "text-muted hover:bg-raised")}>{l}</button>)}</div>
            {err && !hz ? <p className="mt-3 text-[14px] text-muted">{err} <button onClick={() => load(true)} className="h-11 font-medium text-ink underline underline-offset-4">Coba lagi</button></p>
              : !hz ? <div className="mt-3 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skel h-16" />)}</div>
              : areas.length === 0 ? <p className="mt-3 text-[14px] text-muted">Tidak ada peringatan aktif. Semua area pantauan Normal.</p>
              : <ul className="mt-1 divide-y divide-line">{areas.map((a) => <AreaRow key={a.key} a={a} onShow={() => show(a)} />)}</ul>}
            {hz && <p className="mt-3 text-[12px] leading-relaxed text-subtle">{hz.method}</p>}
          </Sec>

          {hz && hz.transitions.length > 0 && (
            <Sec label="Perubahan level terbaru" id="transitions">
              <ul className="mt-1 divide-y divide-line">{hz.transitions.slice(0, 8).map((t, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-[14px]">{t.kind === "de-eskalasi" ? <ArrowDownRight className="size-4 shrink-0 text-ok-ink" /> : <ArrowUpRight className="size-4 shrink-0 text-warn-ink" />}
                  <span className="min-w-0 flex-1 truncate">{t.area}: {t.from} → {t.to}{t.kind === "de-eskalasi" ? " · risiko menurun" : ""}</span><span className="shrink-0 text-[13px] tabular-nums text-subtle">{wib(t.at)}</span></li>))}</ul>
            </Sec>
          )}

          <Sec label="Gempa signifikan BMKG · 72 jam" id="quake-alerts" aside="M5+ atau dirasakan">
            {!hz ? <div className="skel mt-3 h-12" /> : hz.significant_quakes.length === 0 ? <p className="mt-3 text-[14px] text-muted">Tidak ada gempa M5+ atau dirasakan dalam 72 jam.</p> : (
              <ul className="mt-1 divide-y divide-line">{hz.significant_quakes.map((x) => (
                <li key={x.id} data-testid="quake-row"><button onClick={() => show(x)} className="flex min-h-14 w-full items-start gap-3 py-2.5 text-left hover:bg-raised/60">
                  <span className="flex w-14 shrink-0 flex-col items-start"><span className="text-[18px] font-semibold tabular-nums">M{x.magnitude.toFixed(1)}</span><span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-danger/10 px-1.5 py-0.5 text-[11px] font-semibold text-danger"><Activity className="size-3" strokeWidth={2} />Gempa</span></span>
                  <span className="min-w-0"><span className="block text-[15px]">{x.location}</span><span className="block text-[13px] text-muted">{wib(x.occurred_at)} · kedalaman {x.depth_km} km{x.felt ? " · dirasakan " + x.felt : ""}{x.tsunami ? " · " + x.tsunami.toLowerCase() : ""}</span></span></button>
                  <div className="flex flex-wrap gap-x-4 pb-2.5 pl-[68px] text-[13px]"><SourceLink s={featureSource("quakes", x as unknown as Record<string, unknown>, [x.lon, x.lat]).primary} label="Buka sumber asli" className="min-h-9" /><SourceLink s={featureSource("quakes", x as unknown as Record<string, unknown>, [x.lon, x.lat]).extra[0]} className="min-h-9" /></div></li>))}</ul>
            )}
          </Sec>
        </div>
        <div className="mt-10 lg:mt-0"><SubscribePanel /></div>
      </div>
    </div>
  );
}

type AKind = "flood" | "rain" | "river" | "quake" | "aid" | "satellite" | "hazard";
const KIND_META: Record<AKind, { icon: typeof Waves; label: string }> = { flood: { icon: Waves, label: "Banjir" }, rain: { icon: CloudRain, label: "Hujan" }, river: { icon: Droplets, label: "Sungai" }, quake: { icon: Activity, label: "Gempa" }, aid: { icon: LifeBuoy, label: "Butuh bantuan" }, satellite: { icon: Satellite, label: "Satelit" }, hazard: { icon: TriangleAlert, label: "Bencana" } };
function areaKind(a: Area): AKind {
  const k = Object.keys(a.types || {});
  if (k.some((x) => ["banjir", "genangan", "flood"].includes(x))) return "flood";
  if (k.some((x) => ["gempa", "earthquake"].includes(x))) return "quake";
  if (a.river_pct != null && a.river_pct >= 85) return "river";
  if (k.length) return "hazard";
  return "rain";
}
/** Real source links for an alert area: provider deep links first, else coordinate-aware viewers chosen from the evidence the area actually carries. */
function areaSources(a: Area): { primary: SrcRef; others: SrcRef[] } {
  const ll = { lat: a.lat, lon: a.lon }; const deep = a.samples.map((s) => s.url).find((u) => isHttps(u));
  const kind = areaKind(a); const hasReports = Object.keys(a.types || {}).length > 0;
  const list: SrcRef[] = [];
  if (hasReports) list.push(src("petabencana", ll));
  if (a.community_48h > 0) list.push(src("warga", ll));
  if (a.rain_past24_mm != null || a.rain_next24_mm != null) { list.push(src("open-meteo", ll)); list.push(src("rainviewer", ll)); }
  if (a.river_pct != null) list.push(src("glofas", ll));
  list.push(src("copernicus-browser", ll), src("osm", ll));
  const base = kind === "flood" ? src("petabencana", ll) : kind === "river" ? src("glofas", ll) : kind === "quake" ? src("inatews", ll) : kind === "hazard" ? src("petabencana", ll) : src("open-meteo", ll);
  const primary: SrcRef = deep ? { ...base, key: "petabencana", name: "Laporan asli", url: deep as string } : base;
  const seen = new Set([primary.url]); return { primary, others: list.filter((s) => !seen.has(s.url) && (seen.add(s.url), true)) };
}
function AreaRow({ a, onShow }: { a: Area; onShow: () => void }) {
  const [open, setOpen] = useState(false); const kind = areaKind(a); const KI = KIND_META[kind].icon; const as = areaSources(a);
  return (
    <li className="py-3.5" data-testid="area-row">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="flex min-w-0 gap-3"><span aria-hidden data-testid="area-icon" data-kind={kind} title={KIND_META[kind].label} className={"mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg " + (a.level === "normal" ? "bg-ok/10 text-ok-ink" : a.level === "waspada" ? "bg-warn/15 text-warn-ink" : a.level === "siaga" ? "bg-alert/10 text-alert-ink" : "bg-danger/10 text-danger")}><KI className="size-[18px]" strokeWidth={1.75} /></span><span className="min-w-0"><span className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.01em]">{a.name}</span>
          <AreaChips a={a} />
          {a.deescalated && <span className="mt-1.5 block text-[13px] text-ok-ink">Risiko menurun dari {a.deescalated.from} · {wib(a.deescalated.at)}</span>}</span></span>
        <span className="shrink-0 text-right"><LevelBadge l={a.level} /><span className="block text-[13px] tabular-nums text-subtle">{a.score}/100{a.trend === "naik" ? " ↑" : a.trend === "turun" ? " ↓" : ""}</span></span>
      </button>
      {open && (
        <div className="appear mt-3 space-y-2 text-[14px]">
          <ul className="space-y-1 text-muted">{a.why.map((w) => <li key={w}>{w}</li>)}</ul>
          {a.samples.map((s, i) => <blockquote key={i} className="rounded-lg bg-raised px-3 py-2 text-[14px]">{s.text}<span className="mt-0.5 block text-[12px] text-subtle">PetaBencana.id · {wib(s.at)}{isHttps(s.url) && <> · <a href={s.url!} target="_blank" rel="noopener noreferrer" data-testid="src-link" className="inline-flex items-center gap-0.5 font-medium text-accent underline underline-offset-2">sumber asli ↗</a></>}</span></blockquote>)}
          <div className="rounded-xl bg-raised px-3.5 py-3" data-testid="alert-source"><p className="text-[12px] text-muted">Sumber data · {as.primary.name}</p><SourceButton s={as.primary} label="Buka sumber asli" />
            <p className="mt-1.5 flex flex-wrap gap-x-4 text-[13px]">{as.others.map((s) => <SourceLink key={s.url} s={s} className="min-h-9" />)}</p></div>
          <button onClick={onShow} className="inline-flex h-11 items-center gap-1.5 font-medium text-accent"><MapPin className="size-4" />Lihat di peta</button>
        </div>
      )}
    </li>
  );
}
