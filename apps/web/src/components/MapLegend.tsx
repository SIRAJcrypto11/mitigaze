"use client";
// MitiGaze v4.2 — Legenda: every symbol, colour and line on the map, with the real source one tap away. Collapsed by default.
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, ListChecks } from "lucide-react";
import Link from "next/link";
import { MC } from "@/lib/mapColors";
import { src, type SrcRef } from "@/lib/sources";
import { SourceLink } from "@/components/SourceLink";
import type { Basemap, Overlay } from "@/components/LiveMap";

const SW = 1.5;
interface Props { open: boolean; onOpenChange: (o: boolean) => void; lat: number; lon: number; basemap: Basemap; ov: Record<Overlay, boolean>; onToggle: (k: Overlay) => void }

export function LegendButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label="Legenda" aria-expanded={open} aria-haspopup="dialog" data-testid="legend-btn" data-tour="map-legend" title="Legenda peta"
      className={"float flex h-11 items-center justify-center gap-1.5 rounded-lg max-lg:w-11 lg:px-3 " + (open ? "bg-ink text-surface" : "bg-surface text-ink")}>
      <ListChecks className="size-5" strokeWidth={SW} /><span className="hidden text-sm font-medium lg:inline">Legenda</span>
    </button>
  );
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={"Tampilkan " + label} onClick={onClick} data-testid="legend-toggle" className="-my-2 -mr-2 flex size-11 shrink-0 items-center justify-center">
      <span className={"relative h-5 w-9 rounded-full transition-colors " + (on ? "bg-accent" : "bg-line")}><span className={"absolute top-0.5 size-4 rounded-full bg-surface shadow-sm transition-all " + (on ? "left-[18px]" : "left-0.5")} /></span>
    </button>
  );
}
function Group({ title, sub, toggle, children, links }: { title: string; sub?: string; toggle?: ReactNode; children: ReactNode; links?: ReactNode }) {
  return (
    <section className="border-t border-line py-3.5 first:border-0 first:pt-1" data-testid="legend-group">
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-[14px] font-semibold tracking-[-0.01em]">{title}</h3>{sub && <p className="text-[12px] leading-snug text-subtle">{sub}</p>}</div>{toggle}</div>
      <div className="mt-2 space-y-2">{children}</div>
      {links && <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-0 text-[13px]">{links}</p>}
    </section>
  );
}
function Item({ sw, name, desc }: { sw: ReactNode; name: string; desc?: string }) {
  return <div className="flex items-center gap-3" data-testid="legend-item"><span className="flex h-7 w-12 shrink-0 items-center justify-center">{sw}</span><span className="min-w-0 text-[13px] leading-snug"><span className="font-medium text-ink">{name}</span>{desc && <span className="block text-[12px] text-muted">{desc}</span>}</span></div>;
}
const Dot = ({ c, r = 6, ring, halo }: { c: string; r?: number; ring?: string; halo?: string }) => (
  <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className="block">{halo && <circle cx="14" cy="14" r="13" fill={halo} opacity="0.14" />}<circle cx="14" cy="14" r={r} fill={c} stroke={ring || "#fff"} strokeWidth={ring ? 3 : 1.75} /></svg>
);
const Dash = ({ c, w = 2, o = 0.9 }: { c: string; w?: number; o?: number }) => <svg width="44" height="22" viewBox="0 0 44 22" aria-hidden className="block"><rect x="3" y="4" width="38" height="14" rx="1.5" fill={c} fillOpacity="0.08" stroke={c} strokeOpacity={o} strokeWidth={w} strokeDasharray={w * 3 + " " + w * 2} /></svg>;

export function MapLegend({ open, onOpenChange, lat, lon, basemap, ov, onToggle }: Props) {
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") onOpenChange(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open, onOpenChange]);
  useEffect(() => { const h = () => onOpenChange(true); window.addEventListener("mg:open-legend", h); return () => window.removeEventListener("mg:open-legend", h); }, [onOpenChange]);
  if (!open || typeof document === "undefined") return null;
  const p = { lat, lon }; const sat = basemap !== "terang";
  const line = sat ? MC.riverLineSat : MC.riverLineLight; const fill = sat ? MC.waterFillSat : MC.waterFill;
  const L = (s: SrcRef, label: string) => <SourceLink s={s} label={label} className="min-h-9" />;
  const RISK: [string, string, string][] = [["Aman", "bg-ok", "Tidak ada sinyal bahaya. Tetap pantau."], ["Waspada", "bg-warn", "Sinyal awal. Siapkan tas siaga."], ["Siaga", "bg-alert", "Risiko tinggi. Bersiap mengungsi."], ["Awas", "bg-danger", "Bahaya. Ikuti arahan BPBD, evakuasi."]];
  return createPortal(
    <div className="fixed inset-0 z-[250] flex items-end justify-center lg:pointer-events-none lg:items-start lg:justify-end lg:pr-[600px] lg:pt-[68px]" data-testid="legend-layer">
      <button aria-label="Tutup legenda" onClick={() => onOpenChange(false)} className="absolute inset-0 bg-ink/40 lg:hidden" />
      <div role="dialog" aria-label="Legenda peta" data-testid="legend-panel" className="appear pointer-events-auto relative flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-2xl lg:max-h-[calc(100dvh-84px)] lg:w-[368px] lg:rounded-xl lg:ring-1 lg:ring-line">
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-1 pt-3">
          <div><p className="text-[12px] font-medium uppercase tracking-[0.08em] text-subtle">Peta · simbol & sumber</p><h2 className="text-[18px] font-semibold tracking-[-0.02em]">Legenda</h2></div>
          <button onClick={() => onOpenChange(false)} aria-label="Tutup" data-testid="legend-close" className="-mr-2 flex size-11 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink"><X className="size-5" strokeWidth={SW} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <Group title="Tingkat risiko lokasi" sub="Warna titik & skor 0–100 pada panel" links={L(src("bmkg-warning", p), "Peringatan resmi BMKG")}>
            {RISK.map(([n, c, d]) => <Item key={n} sw={<span className={"size-3.5 rounded-full ring-2 ring-surface " + c} />} name={n} desc={d} />)}
          </Group>
          <Group title="Radar hujan" sub="RainViewer · warna = intensitas hujan" toggle={<Toggle on={ov.radar} label="radar hujan" onClick={() => onToggle("radar")} />} links={L(src("rainviewer", p), "Buka RainViewer")}>
            <div data-testid="legend-radar-ramp"><div className="h-3 w-full rounded-full ring-1 ring-inset ring-line" style={{ background: "linear-gradient(90deg," + MC.radarRamp.join(",") + ")" }} role="img" aria-label="Biru muda ke biru ke kuning ke oranye ke merah" />
              <div className="mt-1 flex justify-between text-[12px] text-muted"><span>Biru · ringan</span><span>Kuning · sedang</span><span>Oranye/merah · lebat</span></div></div>
          </Group>
          <Group title="Aliran sungai & bantaran" sub="OSM via OpenFreeMap · selalu tampil dari hulu ke muara" toggle={<Toggle on={ov.rivers} label="aliran sungai" onClick={() => onToggle("rivers")} />} links={<>{L(src("osm", p), "Buka OpenStreetMap")}{L(src("openfreemap", p), "OpenFreeMap")}</>}>
            <Item sw={<svg width="44" height="22" viewBox="0 0 44 22" aria-hidden className="block"><path d="M2 15 C14 15 18 6 28 8 S40 7 42 6" fill="none" stroke={MC.riverGlow} strokeWidth="11" strokeLinecap="round" /><path d="M2 15 C14 15 18 6 28 8 S40 7 42 6" fill="none" stroke={line} strokeWidth="3" strokeLinecap="round" /></svg>} name="Sungai & kanal" desc="Garis biru muda + sorot transparan = bantaran rawan" />
            <Item sw={<svg width="44" height="22" viewBox="0 0 44 22" aria-hidden className="block"><path d="M2 12 H42" stroke={MC.riverLineSat} strokeWidth="1.4" strokeLinecap="round" /></svg>} name="Anak sungai & parit" desc="Tipis, muncul saat peta diperbesar" />
            <Item sw={<span className="block h-4 w-9 rounded-[5px] ring-1 ring-inset ring-sky-500/30" style={{ background: fill, opacity: 0.5 }} />} name="Badan air" desc="Danau, waduk, muara" />
          </Group>
          <Group title="Lintasan satelit Sentinel" sub="Garis putus-putus = area yang disapu satelit (bukan banjir)" toggle={<Toggle on={ov.sentinel} label="lintasan satelit" onClick={() => onToggle("sentinel")} />} links={<>{L(src("copernicus-browser", p), "Buka Copernicus Browser")}{L(src("copernicus-cdse", p), "Data Space")}</>}>
            <Item sw={<Dash c={MC.s1} w={2} />} name="Sentinel-1 SAR (teal)" desc="Radar, tembus awan: mendeteksi genangan" />
            <Item sw={<Dash c={MC.s2} w={1.5} o={0.6} />} name="Sentinel-2 optik (oranye)" desc="Citra kamera, terhalang awan" />
          </Group>
          <Group title="Titik & peringatan di peta" sub="Ketuk simbol untuk kartu detail + sumber asli">
            <Item sw={<Dot c={MC.point} r={6} halo={MC.point} />} name="Lokasi terpilih" desc="Titik yang sedang dianalisis (lingkaran navy, cincin putih)" />
            <div className="flex items-start justify-between gap-2"><div className="min-w-0 flex-1"><Item sw={<Dot c={MC.quake} r={6} halo={MC.quake} />} name="Gempa bumi BMKG" desc="Makin besar lingkaran = makin kuat magnitudo" /></div><Toggle on={ov.quakes} label="gempa" onClick={() => onToggle("quakes")} /></div>
            <p className="-mt-1 pl-[60px] text-[13px]">{L(src("inatews", p), "BMKG InaTEWS")}</p>
            <div className="flex items-start justify-between gap-2"><div className="min-w-0 flex-1"><Item sw={<span className="block h-4 w-9 rounded-[4px] border-[1.5px]" style={{ background: "rgba(29,78,216,0.35)", borderColor: MC.flood }} />} name="Genangan banjir aktif" desc="Area banjir dari PetaBencana.id" /></div><Toggle on={ov.floods} label="genangan" onClick={() => onToggle("floods")} /></div>
            <div className="flex items-start justify-between gap-2"><div className="min-w-0 flex-1"><Item sw={<Dot c={MC.reportPB} r={5.5} />} name="Laporan banjir PetaBencana.id" desc="Laporan warga lewat media sosial/aplikasi" /></div><Toggle on={ov.reports} label="laporan warga" onClick={() => onToggle("reports")} /></div>
            <p className="-mt-1 pl-[60px] text-[13px]">{L(src("petabencana", p), "PetaBencana.id")}</p>
            <Item sw={<Dot c={MC.reportCommunity} r={5.5} />} name="Laporan kamera warga MitiGaze" desc="Foto langsung, lolos cek keaslian" />
            <Item sw={<Dot c={MC.reportCommunity} r={5} ring={MC.aidRing} />} name="Butuh bantuan" desc="Cincin merah = permintaan evakuasi, air, makanan, medis" />
            <p className="pl-[60px] text-[13px]"><Link href="/lapor" data-testid="src-link" data-internal="1" className="motion font-medium text-accent underline-offset-2 hover:underline">Lapor kejadian →</Link></p>
          </Group>
          <p className="border-t border-line pt-3 text-[12px] leading-relaxed text-subtle">Semua tautan membuka sumber asli di tab baru, berpusat di titik {lat.toFixed(3)}, {lon.toFixed(3)}. MitiGaze melengkapi, bukan menggantikan, peringatan resmi BMKG/BNPB/BPBD.</p>
        </div>
      </div>
    </div>, document.body);
}
