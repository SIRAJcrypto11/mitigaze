"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, ArrowDownRight, ArrowUpRight, ExternalLink } from "lucide-react";
import { API_ORIGIN } from "@/lib/api";
import { jc, wib, ago, PageHead, Sec, Level, LV_RULE, TYPE_LABEL, btnPri, btnSec, type Hazards, type Area, type Lvl } from "@/lib/v3";
import { SubscribePanel } from "@/components/SubscribePanel";
import { ProactivePanel } from "@/lib/proactive";

type Live = { location: { name: string; detail: string }; risk: { score: number; level: Lvl; label: string; computed_at: string }; ai: { headline: string; actions: string[]; mode: string } };
const FILTERS: [string, string][] = [["aktif", "Waspada ke atas"], ["semua", "Semua area"]];

export default function AlertsPage() {
  const router = useRouter();
  const [hz, setHz] = useState<Hazards | null>(null); const [stale, setStale] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [live, setLive] = useState<Live | null>(null); const [filter, setFilter] = useState("aktif"); const [safe, setSafe] = useState(false);
  const load = useCallback(async () => { try { const r = await jc<Hazards>("/api/v3/hazards"); setHz(r.data); setStale(r.stale); setErr(null); } catch { setErr("Mode offline. Data terakhir belum tersedia."); } }, []);
  useEffect(() => {
    load(); const t = setInterval(load, 60_000);
    let pt = { lat: -6.225, lon: 106.87 }; try { const s = JSON.parse(localStorage.getItem("mg:pt") || "null"); if (s?.lat) pt = s; } catch {}
    fetch(API_ORIGIN + "/api/v2/point?lat=" + pt.lat.toFixed(4) + "&lon=" + pt.lon.toFixed(4)).then((r) => r.json()).then(setLive).catch(() => undefined);
    return () => clearInterval(t);
  }, [load]);
  const show = (a: { lat: number; lon: number }) => { localStorage.setItem("mg:pt", JSON.stringify({ lat: a.lat, lon: a.lon })); router.push("/"); };
  const areas = (hz ? (filter === "aktif" ? hz.active : hz.areas) : []).slice(0, 30);
  const lv = live?.risk.level;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Peringatan" title="Peringatan" sub="Deteksi dini AI, status titik Anda, dan area aktif di Indonesia. Semua dari data live BMKG, Open-Meteo, GloFAS, PetaBencana, dan Copernicus Sentinel." />
      {stale && <p className="mt-3 text-[13px] text-warn-ink">Mode offline. Data terakhir ditampilkan ({hz ? ago(hz.generated_at) : "—"}).</p>}
      <div className="mt-6 gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-8">
          <ProactivePanel onShow={(a) => show(a)} />
          <Sec label="Titik Anda" id="live-status" aside={live ? "dihitung " + wib(live.risk.computed_at, false) : undefined}>
            {!live ? <div className="mt-3 space-y-2"><div className="skel h-6 w-48" /><div className="skel h-4 w-full" /></div> : (
              <div className={"mt-3 border-l-[3px] pl-3 " + LV_RULE[live.risk.level]}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-[17px] font-semibold leading-snug">{live.location.name}<span className="block text-[13px] font-normal text-muted">{live.location.detail}</span></p>
                  <p className="shrink-0 text-right"><span className="font-mono text-[26px] font-medium tabular-nums">{Math.round(live.risk.score)}</span><span className="text-[12px] text-subtle">/100</span><br /><Level l={live.risk.level} /></p>
                </div>
                <p className="mt-2 text-[14px]">{lv === "normal" ? "Wilayah Anda aman saat ini. " : ""}{live.ai.headline}</p>
                <ol className="mt-2 space-y-1 text-[14px] text-muted">{live.ai.actions.map((a, i) => <li key={a} className="flex gap-2"><span className="font-mono text-[12px] text-subtle">{i + 1}</span>{a}</li>)}</ol>
                {lv === "bahaya" && !safe && <div className="mt-3 flex gap-2"><button className={btnPri + " h-12 flex-1"} onClick={() => router.push("/")}>Lihat area</button><button className={btnSec + " h-12 flex-1"} onClick={() => setSafe(true)}>Saya aman</button></div>}
                <p className="mt-2 text-[12px] text-subtle">{live.ai.mode} · bukan peringatan resmi BMKG/BPBD</p>
              </div>
            )}
          </Sec>

          <Sec label={"Area aktif" + (hz ? " · " + hz.active.length + " dari " + hz.areas.length : "")} id="hazard-areas" aside={hz ? "diperbarui " + ago(hz.generated_at) : undefined}>
            <div className="mt-2 flex gap-1" role="tablist">{FILTERS.map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={"motion h-11 rounded-md px-3 text-[13px] " + (filter === k ? "bg-ink font-medium text-surface" : "text-muted hover:bg-raised")}>{l}</button>)}</div>
            {err && !hz ? <p className="mt-3 text-[14px] text-muted">{err} <button onClick={load} className="h-11 font-medium text-ink underline underline-offset-4">Coba lagi</button></p>
              : !hz ? <div className="mt-3 space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skel h-16" />)}</div>
              : areas.length === 0 ? <p className="mt-3 text-[14px] text-muted">Tidak ada peringatan aktif. Semua area pantauan Normal.</p>
              : <ul className="mt-1 divide-y divide-line">{areas.map((a) => <AreaRow key={a.key} a={a} onShow={() => show(a)} />)}</ul>}
            {hz && <p className="mt-2 text-[11px] text-subtle">{hz.method}</p>}
          </Sec>

          {hz && hz.transitions.length > 0 && (
            <Sec label="Perubahan level terbaru" id="transitions">
              <ul className="mt-1 divide-y divide-line">{hz.transitions.slice(0, 8).map((t, i) => (
                <li key={i} className="flex items-center gap-3 py-2 text-[13px]">{t.kind === "de-eskalasi" ? <ArrowDownRight className="size-4 shrink-0 text-ok-ink" /> : <ArrowUpRight className="size-4 shrink-0 text-warn-ink" />}
                  <span className="min-w-0 flex-1 truncate">{t.area}: {t.from} → {t.to}{t.kind === "de-eskalasi" ? " · risiko menurun" : ""}</span><span className="shrink-0 font-mono text-[12px] text-subtle">{wib(t.at)}</span></li>))}</ul>
            </Sec>
          )}

          <Sec label="Gempa signifikan BMKG · 72 jam" id="quake-alerts" aside="M5+ atau dirasakan">
            {!hz ? <div className="skel mt-3 h-12" /> : hz.significant_quakes.length === 0 ? <p className="mt-3 text-[14px] text-muted">Tidak ada gempa M5+ atau dirasakan dalam 72 jam.</p> : (
              <ul className="mt-1 divide-y divide-line">{hz.significant_quakes.map((x) => (
                <li key={x.id}><button onClick={() => show(x)} className="flex min-h-14 w-full items-start gap-3 py-2.5 text-left hover:bg-raised/60">
                  <span className="w-14 shrink-0 font-mono text-[18px] font-medium tabular-nums">M{x.magnitude.toFixed(1)}</span>
                  <span className="min-w-0"><span className="block text-[14px]">{x.location}</span><span className="block text-[12px] text-muted">{wib(x.occurred_at)} · kedalaman {x.depth_km} km{x.felt ? " · dirasakan " + x.felt : ""}{x.tsunami ? " · " + x.tsunami.toLowerCase() : ""}</span></span></button></li>))}</ul>
            )}
          </Sec>
        </div>
        <div className="mt-10 lg:mt-0"><SubscribePanel /></div>
      </div>
    </div>
  );
}

function AreaRow({ a, onShow }: { a: Area; onShow: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={"border-l-[3px] py-3 pl-3 " + LV_RULE[a.level]}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="min-w-0"><span className="block text-[15px] font-semibold">{a.name}</span>
          <span className="block text-[12px] text-muted">{a.reports_48h ? a.reports_48h + " laporan 48 jam · " + Object.keys(a.types).map((t) => TYPE_LABEL[t] || t).join(", ") + " · " : ""}hujan {a.rain_past24_mm ?? "—"} mm lalu / {a.rain_next24_mm ?? "—"} mm ke depan{a.river_pct != null ? " · debit P" + a.river_pct : ""}</span>
          {a.deescalated && <span className="block text-[12px] text-ok-ink">Risiko menurun dari {a.deescalated.from} · {wib(a.deescalated.at)}</span>}</span>
        <span className="shrink-0 text-right"><Level l={a.level} /><span className="block font-mono text-[12px] tabular-nums text-subtle">{a.score}/100{a.trend === "naik" ? " ↑" : a.trend === "turun" ? " ↓" : ""}</span></span>
      </button>
      {open && (
        <div className="appear mt-2 space-y-2 text-[13px]">
          <ul className="space-y-0.5 text-muted">{a.why.map((w) => <li key={w}>· {w}</li>)}</ul>
          {a.samples.map((s, i) => <blockquote key={i} className="border-l border-line pl-2 text-[13px]">{s.text}<span className="block text-[11px] text-subtle">PetaBencana.id · {wib(s.at)}{s.url && <> · <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">sumber<ExternalLink className="size-3" /></a></>}</span></blockquote>)}
          <button onClick={onShow} className="inline-flex h-11 items-center gap-1.5 font-medium text-accent"><MapPin className="size-4" />Lihat di peta</button>
        </div>
      )}
    </li>
  );
}
