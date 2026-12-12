"use client";
/** v3.4 Tentang MitiGaze: bilingual (ID/EN) institutional sheet + page, SNISHOP.COM developer attribution, honest open-data credits. */
import { SOURCE_URLS } from "@/lib/sources";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X, ExternalLink, ChevronDown, Radar, Camera, Satellite, WifiOff, Megaphone, LifeBuoy, ArrowRight } from "lucide-react";
import { BrandMark, Wordmark } from "./BrandMark";
import { startTour } from "./OnboardingTour";
import { CircleHelp, Plug, Copy, Check } from "lucide-react";
import { API_ORIGIN } from "@/lib/api";

export type Lang = "id" | "en";
export const SNISHOP_URL = "https://snishop.com";
const LANG_KEY = "mg:lang";

export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLang] = useState<Lang>("id");
  useEffect(() => { try { const v = localStorage.getItem(LANG_KEY); if (v === "en" || v === "id") setLang(v); } catch {} }, []);
  const set = useCallback((l: Lang) => { setLang(l); try { localStorage.setItem(LANG_KEY, l); } catch {} }, []);
  return [lang, set];
}

const T = {
  id: {
    kicker: "Tentang", title: "Tentang MitiGaze",
    mission: "Platform mitigasi & peringatan dini bencana proaktif untuk Indonesia",
    lede: "MitiGaze membaca sungai, hujan, gempa, dan citra satelit setiap 15 menit untuk memberi tahu warga dan petugas sebelum bencana terjadi, lalu memverifikasi laporan warga agar keputusan di lapangan cepat dan tepat.",
    devKicker: "Dikembangkan oleh",
    devDesc: "Dikembangkan dan dioperasikan oleh PT SNISHOP Network Indonesia (snishop.com) sebagai ekosistem teknologi AI & mitigasi bencana.",
    devLink: "Kunjungi snishop.com",
    solveKicker: "Apa yang MitiGaze selesaikan",
    solveSub: "Bukan sekadar peta reaktif setelah kejadian.",
    solve: [
      ["Peringatan dini pra-kejadian", "Mendeteksi potensi banjir & longsor sebelum terjadi dari debit sungai GloFAS, elevasi DEM, dan hujan 7 hari — bukan hanya menunggu laporan setelah bencana."],
      ["Verifikasi foto kamera langsung & anti-AI", "Kamera langsung dengan uji liveness, stempel GPS/waktu, dan forensik metadata untuk mencegah hoaks & foto AI."],
      ["Cek silang satelit & multi-sumber", "Laporan warga otomatis divalidasi terhadap lintasan satelit Copernicus Sentinel-1/2, radar hujan, dan gempa BMKG."],
      ["Rekomendasi mitigasi struktural & siap offline", "Menyusun rekomendasi teknis (drainase, tanggul, lereng) untuk petugas serta tetap menerima laporan saat sinyal terputus."],
    ],
    guideTitle: "Cara melapor & meminta bantuan",
    guide: [
      ["1. Lapor kondisi bencana", ["Buka Lapor, pilih Lapor kejadian, lalu tandai lokasi dengan GPS atau ketuk peta.", "Pilih jenis kejadian, isi kedalaman air bila ada, dan ambil foto kamera langsung.", "Kirim. Laporan dicek otomatis terhadap satelit dan hujan, lalu ditinjau petugas."]],
      ["2. Minta bantuan darurat", ["Buka Lapor, pilih Butuh bantuan.", "Pilih kebutuhan: evakuasi, air bersih, makanan, medis, atau pengungsian, dan jumlah warga terdampak.", "Kirim. Permintaan masuk antrean prioritas petugas di Ruang Operasi, juga saat offline."]],
    ],
    dataKicker: "Sumber data terbuka",
    dataSub: "Data publik yang dibaca langsung. Bukan logo mitra.",
    data: [["BMKG", "Cuaca & prakiraan resmi", SOURCE_URLS.bmkg], ["BMKG InaTEWS", "Gempa bumi & potensi tsunami", SOURCE_URLS.inatews], ["Copernicus Sentinel (CDSE)", "Citra Sentinel-1 SAR & Sentinel-2", SOURCE_URLS.cdse], ["Open-Meteo", "Hujan, kelembapan tanah, elevasi DEM", SOURCE_URLS.openMeteo], ["GloFAS · Copernicus EMS", "Debit sungai & prakiraan banjir", SOURCE_URLS.glofas], ["PetaBencana.id", "Laporan banjir warga (CC BY-NC-SA)", SOURCE_URLS.petabencana], ["RainViewer", "Radar hujan", "https://www.rainviewer.com/"], ["OpenStreetMap · OpenFreeMap", "Aliran sungai & bantaran", SOURCE_URLS.osm]],
    note: "MitiGaze melengkapi, bukan menggantikan, peringatan resmi BMKG/BNPB/BPBD.",
    ctaReport: "Lapor kejadian", ctaAid: "Butuh bantuan", full: "Halaman lengkap", close: "Tutup",
  },
  en: {
    kicker: "About", title: "About MitiGaze",
    mission: "Proactive disaster mitigation & early warning platform for Indonesia",
    lede: "MitiGaze reads rivers, rainfall, earthquakes, and satellite imagery every 15 minutes to warn residents and officers before a disaster strikes, then verifies community reports so field decisions are fast and accurate.",
    devKicker: "Developed by",
    devDesc: "Developed and operated by PT SNISHOP Network Indonesia (snishop.com) as an AI & disaster mitigation technology ecosystem.",
    devLink: "Visit snishop.com",
    solveKicker: "What MitiGaze solves",
    solveSub: "Not just a reactive map after the fact.",
    solve: [
      ["Pre-event early warning", "Detects likely floods & landslides before they happen from GloFAS river discharge, DEM elevation, and 7-day rainfall — not only waiting for reports after a disaster."],
      ["Live-camera photo verification & anti-AI", "Live camera with a liveness test, GPS/time stamp, and metadata forensics to stop hoaxes & AI-generated photos."],
      ["Satellite & multi-source cross-check", "Community reports are automatically validated against Copernicus Sentinel-1/2 passes, rain radar, and BMKG earthquakes."],
      ["Structural mitigation advice & offline-ready", "Produces technical recommendations (drainage, levees, slopes) for officers and keeps accepting reports when the signal drops."],
    ],
    guideTitle: "How to report & request help",
    guide: [
      ["1. Report a disaster", ["Open Report, choose Report incident, then mark the location with GPS or tap the map.", "Pick the incident type, add water depth if any, and take a live camera photo.", "Send. The report is checked against satellite and rainfall data, then reviewed by officers."]],
      ["2. Request emergency aid", ["Open Report, choose Need help.", "Pick the need: evacuation, clean water, food, medical, or shelter, and the number of people affected.", "Send. The request enters the officers' priority queue in the Operations room, even offline."]],
    ],
    dataKicker: "Open data sources",
    dataSub: "Public data read live. Not partner logos.",
    data: [["BMKG", "Official weather & forecasts", SOURCE_URLS.bmkg], ["BMKG InaTEWS", "Earthquakes & tsunami potential", SOURCE_URLS.inatews], ["Copernicus Sentinel (CDSE)", "Sentinel-1 SAR & Sentinel-2 imagery", SOURCE_URLS.cdse], ["Open-Meteo", "Rainfall, soil moisture, DEM elevation", SOURCE_URLS.openMeteo], ["GloFAS · Copernicus EMS", "River discharge & flood forecasts", SOURCE_URLS.glofas], ["PetaBencana.id", "Community flood reports (CC BY-NC-SA)", SOURCE_URLS.petabencana], ["RainViewer", "Rain radar", "https://www.rainviewer.com/"], ["OpenStreetMap · OpenFreeMap", "Rivers & floodplain corridors", SOURCE_URLS.osm]],
    note: "MitiGaze complements, and does not replace, official BMKG/BNPB/BPBD warnings.",
    ctaReport: "Report incident", ctaAid: "Need help", full: "Full page", close: "Close",
  },
} as const;
const SOLVE_ICON = [Radar, Camera, Satellite, WifiOff];

export function LangToggle({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return (
    <div role="radiogroup" aria-label="Bahasa / Language" data-testid="lang-toggle" className="inline-flex h-8 shrink-0 items-center rounded-full bg-raised p-0.5 font-mono text-[12px]">
      {(["id", "en"] as Lang[]).map((l) => <button key={l} role="radio" aria-checked={lang === l} data-lang={l} onClick={() => setLang(l)} className={"motion h-7 rounded-full px-2.5 font-medium " + (lang === l ? "bg-surface text-ink shadow-[0_1px_2px_rgba(15,23,42,.12)]" : "text-muted hover:text-ink")}>{l.toUpperCase()}</button>)}
    </div>
  );
}

function Kicker({ children }: { children: ReactNode }) { return <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-subtle">{children}</p>; }

export function DeveloperCard({ lang }: { lang: Lang }) {
  const t = T[lang];
  return (
    <section data-testid="developer-card" className="rounded-xl bg-surface p-4 ring-1 ring-inset ring-line">
      <Kicker>{t.devKicker}</Kicker>
      <p className="mt-2 font-mono text-[20px] font-semibold leading-none tracking-[0.02em] text-ink">SNISHOP<span className="text-accent">.</span>COM</p>
      <p className="mt-1.5 text-[14px] font-medium text-muted">PT SNISHOP Network Indonesia</p>
      <p className="mt-2.5 max-w-[60ch] text-[14px] leading-relaxed text-muted">{t.devDesc}</p>
      <a href={SNISHOP_URL} target="_blank" rel="noopener noreferrer" data-testid="snishop-link" className="mt-2 inline-flex h-11 items-center gap-1.5 text-[14px] font-medium text-accent underline-offset-4 hover:underline">{t.devLink}<ExternalLink className="size-3.5" strokeWidth={1.75} /></a>
    </section>
  );
}

export function AboutContent({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  const t = T[lang]; const [guide, setGuide] = useState(false);
  return (
    <div className="space-y-6" data-testid="about-content" lang={lang}>
      <section className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-raised text-ink"><BrandMark size={30} /></span>
        <div className="min-w-0"><Wordmark className="text-[18px]" /><p className="mt-0.5 text-[15px] font-medium leading-snug text-ink" data-testid="about-mission">{t.mission}</p></div>
      </section>
      {!compact && <p className="max-w-[65ch] text-[15px] leading-relaxed text-muted">{t.lede}</p>}
      <DeveloperCard lang={lang} />
      <section data-testid="about-solve">
        <Kicker>{t.solveKicker}</Kicker>
        <p className="mt-1 text-[14px] text-muted">{t.solveSub}</p>
        <ol className={"mt-2 divide-y divide-line border-y border-line " + (compact ? "" : "sm:grid sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0 sm:border-y-0")}>
          {t.solve.map(([h, d], i) => { const I = SOLVE_ICON[i]; return (
            <li key={h} className={"flex gap-3 py-3 " + (compact ? "" : "sm:border-t sm:border-line")} data-testid="solve-item">
              <I className="mt-0.5 size-5 shrink-0 text-accent" strokeWidth={1.75} />
              <div className="min-w-0"><p className="text-[15px] font-semibold leading-snug tracking-[-0.01em]"><span className="mr-1.5 font-mono text-[12px] font-medium text-subtle tabular-nums">{String(i + 1).padStart(2, "0")}</span>{h}</p><p className="mt-0.5 text-[14px] leading-relaxed text-muted">{d}</p></div>
            </li>); })}
        </ol>
      </section>
      <section className="rounded-xl ring-1 ring-inset ring-line" data-testid="guide">
        <button onClick={() => setGuide((g) => !g)} aria-expanded={guide} data-testid="guide-toggle" className="motion flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-4 text-left hover:bg-raised/60">
          <span className="flex items-center gap-2.5 text-[15px] font-semibold"><LifeBuoy className="size-4.5 text-muted" strokeWidth={1.75} />{t.guideTitle}</span>
          <ChevronDown className={"size-4 shrink-0 text-muted transition-transform " + (guide ? "rotate-180" : "")} />
        </button>
        {guide && (
          <div className="appear grid gap-5 border-t border-line px-4 py-4 sm:grid-cols-2" data-testid="guide-body">
            {t.guide.map(([h, steps]) => (
              <div key={h}><p className="text-[14px] font-semibold">{h}</p>
                <ol className="mt-1.5 space-y-1.5">{steps.map((s, i) => <li key={s} className="flex gap-2.5 text-[14px] leading-relaxed text-muted"><span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-raised font-mono text-[11px] text-ink tabular-nums">{i + 1}</span>{s}</li>)}</ol></div>
            ))}
          </div>
        )}
      </section>
      <section data-testid="open-data">
        <Kicker>{t.dataKicker}</Kicker>
        <p className="mt-1 text-[14px] text-muted">{t.dataSub}</p>
        <ul className={"mt-2 grid gap-2 " + (compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3")}>
          {t.data.map(([n, d, u]) => (
            <li key={n}><a href={u} target="_blank" rel="noopener noreferrer" data-testid="data-source" className="motion flex min-h-14 items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2 ring-1 ring-inset ring-line hover:bg-raised/60">
              <span className="min-w-0"><span className="block text-[14px] font-semibold">{n}</span><span className="block text-[12px] leading-snug text-muted">{d}</span></span><ExternalLink className="size-3.5 shrink-0 text-subtle" strokeWidth={1.75} /></a></li>
          ))}
        </ul>
        <p className="mt-3 text-[12px] leading-relaxed text-subtle">{t.note}</p>
      </section>
    </div>
  );
}

/** Mobile bottom drawer (swipe down to close) / desktop modal. Never opens on its own. */
export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [lang, setLang] = useLang(); const t = T[lang];
  const ref = useRef<HTMLDivElement>(null); const startY = useRef<number | null>(null); const [dy, setDy] = useState(0);
  useEffect(() => {
    if (!open) return; const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k); ref.current?.focus(); const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  useEffect(() => { if (!open) setDy(0); }, [open]);
  if (!open) return null;
  const onStart = (e: React.TouchEvent) => { startY.current = e.touches[0].clientY; };
  const onMove = (e: React.TouchEvent) => { if (startY.current == null) return; setDy(Math.max(0, e.touches[0].clientY - startY.current)); };
  const onEnd = () => { if (dy > 90) onClose(); else setDy(0); startY.current = null; };
  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center bg-ink/30 lg:items-center lg:p-6" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t.title} data-testid="about-sheet" onClick={(e) => e.stopPropagation()}
        style={dy ? { transform: "translateY(" + dy + "px)" } : undefined}
        className="sheet-in flex max-h-[88dvh] w-full flex-col rounded-t-2xl border border-line bg-canvas focus:outline-none lg:max-h-[86dvh] lg:max-w-2xl lg:rounded-2xl">
        <div onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} className="shrink-0 border-b border-line px-4 pb-3 pt-2 lg:px-6 lg:pt-4">
          <div aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-line lg:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><Kicker>{t.kicker}</Kicker><h2 className="text-[19px] font-semibold leading-tight tracking-[-0.02em]">{t.title}</h2></div>
            <div className="flex items-center gap-1"><LangToggle lang={lang} setLang={setLang} /><button onClick={onClose} aria-label={t.close} data-testid="about-close" className="motion -mr-2 inline-flex size-11 items-center justify-center rounded-md hover:bg-raised"><X className="size-5" strokeWidth={1.75} /></button></div>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 lg:px-6">
          <button onClick={() => { onClose(); setTimeout(() => startTour("/"), 80); }} data-testid="about-tour" className="motion mb-5 flex min-h-14 w-full items-center gap-3 rounded-xl bg-raised px-3.5 py-2.5 text-left hover:bg-raised/70">
            <CircleHelp className="size-5 shrink-0 text-accent" strokeWidth={1.75} /><span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{lang === "en" ? "Start interactive guide" : "Mulai panduan interaktif"}</span><span className="block text-[12px] text-muted">{lang === "en" ? "Step by step on every page, mobile & desktop" : "Langkah demi langkah di setiap halaman"}</span></span><ArrowRight className="size-4 shrink-0 text-muted" /></button>
          <AboutContent lang={lang} compact /></div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-3 pb-[calc(12px+var(--safe-b))] lg:px-6 lg:pb-3">
          <Link href="/lapor" onClick={onClose} data-testid="about-cta-lapor" className="motion inline-flex h-11 items-center gap-2 rounded-md bg-ink px-4 text-[14px] font-medium text-surface hover:bg-ink/90"><Megaphone className="size-4" strokeWidth={1.75} />{t.ctaReport}</Link>
          <Link href="/lapor?mode=bantuan" onClick={onClose} className="motion inline-flex h-11 items-center gap-2 rounded-md bg-surface px-4 text-[14px] font-medium text-ink ring-1 ring-inset ring-line hover:bg-raised"><LifeBuoy className="size-4" strokeWidth={1.75} />{t.ctaAid}</Link>
          <Link href="/tentang" onClick={onClose} data-testid="about-full" className="ml-auto inline-flex h-11 items-center gap-1 text-[14px] font-medium text-muted underline-offset-4 hover:text-ink hover:underline">{t.full}<ArrowRight className="size-3.5" /></Link>
        </div>
      </div>
    </div>
  );
}

export const openAbout = () => window.dispatchEvent(new Event("mg:about"));

/** Subtle footer credit used on /saya, /updates and /tentang. */
export function DevCredit({ className = "" }: { className?: string }) {
  return (
    <p data-testid="dev-credit" className={"flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-4 text-[13px] text-muted " + className}>
      <span>Dikembangkan oleh <a href={SNISHOP_URL} target="_blank" rel="noopener noreferrer" className="font-mono font-semibold tracking-[0.02em] text-ink underline-offset-4 hover:underline">SNISHOP.COM</a></span>
      <span aria-hidden className="text-subtle">·</span><span>PT SNISHOP Network Indonesia</span>
      <span aria-hidden className="text-subtle">·</span><Link href="/tentang" className="font-medium text-ink underline underline-offset-4">Tentang MitiGaze</Link>
    </p>
  );
}

const ENDPOINTS: { path: string; id: string; en: string }[] = [
  { path: "/api/v3/export/geojson", id: "GeoJSON (RFC 7946): laporan warga terverifikasi, peringatan dini AI, dan area risiko aktif. Siap untuk QGIS, ArcGIS, Leaflet, dashboard BPBD, atau ERP.", en: "GeoJSON (RFC 7946): verified citizen reports, AI early warnings and active risk areas. Ready for QGIS, ArcGIS, Leaflet, BPBD dashboards or ERP." },
  { path: "/api/v3/proactive/advisories", id: "Peringatan dini AI proaktif: wilayah, tingkat, skor keyakinan, langkah pencegahan, dan sumber.", en: "Proactive AI advisories: region, severity, confidence, preventive action and sources." },
  { path: "/api/v2/risk?lat=-6.2&lon=106.8", id: "Skor risiko, cuaca, dan debit sungai untuk satu titik koordinat.", en: "Risk score, weather and river discharge for one coordinate." },
  { path: "/health/deep", id: "Status 8 konektor data live untuk pemantauan uptime.", en: "Status of 8 live data connectors for uptime monitoring." },
];
/** v3.5 public integration endpoints (read-only, CORS open). */
export function IntegrationCard({ lang }: { lang: Lang }) {
  const [open, setOpen] = useState(false); const [copied, setCopied] = useState<string | null>(null); const en = lang === "en";
  const copy = (u: string) => { navigator.clipboard?.writeText(u).then(() => { setCopied(u); setTimeout(() => setCopied(null), 1500); }).catch(() => undefined); };
  return (
    <section className="rounded-xl ring-1 ring-inset ring-line" data-testid="api-card">
      <button onClick={() => setOpen((x) => !x)} aria-expanded={open} data-testid="api-toggle" className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left">
        <Plug className="size-5 shrink-0 text-accent" strokeWidth={1.75} />
        <span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold tracking-[-0.01em]">{en ? "API & system integration" : "API & Integrasi Sistem"}</span><span className="block text-[13px] text-muted">{en ? "Public, read-only, CORS open. No key needed." : "Publik, hanya baca, CORS terbuka. Tanpa kunci."}</span></span>
        <ChevronDown className={"size-5 shrink-0 text-muted transition-transform " + (open ? "rotate-180" : "")} strokeWidth={1.75} />
      </button>
      {open && (
        <div className="border-t border-line px-4 pb-4" data-testid="api-body">
          <ul className="divide-y divide-line">{ENDPOINTS.map((e) => { const u = API_ORIGIN + e.path; return (
            <li key={e.path} className="py-3" data-testid="api-endpoint">
              <div className="flex items-center gap-2"><span className="shrink-0 rounded bg-raised px-1.5 py-0.5 font-mono text-[11px] font-medium text-ok-ink">GET</span>
                <a href={u} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 break-all font-mono text-[13px] text-ink underline-offset-4 hover:underline">{e.path}</a>
                <button onClick={() => copy(u)} aria-label={(en ? "Copy " : "Salin ") + e.path} className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink">{copied === u ? <Check className="size-4 text-ok-ink" /> : <Copy className="size-4" strokeWidth={1.75} />}</button></div>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{en ? e.en : e.id}</p>
            </li>); })}</ul>
          <p className="mt-1 break-all text-[12px] text-subtle">Base URL: <span className="font-mono">{API_ORIGIN}</span> · {en ? "Report coordinates are rounded to ±100 m. Write access (reports, triage) requires a role token." : "Koordinat laporan dibulatkan ±100 m. Akses tulis (laporan, triase) memerlukan token peran."}</p>
        </div>
      )}
    </section>
  );
}
