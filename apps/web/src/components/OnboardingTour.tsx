"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, X } from "lucide-react";
import { useApp, RANK } from "@/lib/store";

/** MitiGaze v3.5 interactive spotlight onboarding. Targets are real UI elements marked data-tour="...". */
export const TOUR_SEEN = "mitigaze_tour_v35_seen";
export const TOUR_PAGES = "mitigaze_tour_v35_pages";
type Step = { t: string[]; title: string; body: string; prep?: string };
const ORDER = ["/", "/alerts", "/lapor", "/saya", "/official"] as const;
const LABEL: Record<string, string> = { "/": "Peta", "/alerts": "Peringatan", "/lapor": "Lapor", "/saya": "Profil", "/official": "Ruang operasi" };
const STEPS: Record<string, Step[]> = {
  "/": [
    { t: ["map-search"], title: "Cari kelurahan, kota, alamat", body: "Ketik nama lokasi lalu pilih hasilnya. Peta terbang ke titik itu dan langsung menghitung risikonya.", prep: "panel" },
    { t: ["map-layers"], title: "Lapisan peta", body: "Klik untuk menyalakan radar hujan, jejak satelit Sentinel, gempa BMKG, genangan, dan laporan warga.", prep: "panel" },
    { t: ["map-ai-chip", "map-search"], title: "Peringatan AI proaktif", body: "Chip ini menunjukkan daerah berisiko tertinggi hasil pemindaian AI. Klik untuk membuka rinciannya di Peringatan." },
    { t: ["map-panel"], title: "Ringkasan risiko & mitigasi", body: "Geser atau klik panel ini untuk melihat skor risiko, cuaca, gempa terdekat, dan rekomendasi mitigasi struktural.", prep: "panel" },
    { t: ["map-report"], title: "Laporkan kondisi", body: "Klik untuk mengirim laporan kejadian atau meminta bantuan darurat di titik yang sedang dipilih.", prep: "panel" },
  ],
  "/alerts": [
    { t: ["alerts-pipeline", "alerts-proactive"], title: "Cara kerja AI Proaktif", body: "Empat tahap: Deteksi, Telusuri, Validasi, Notifikasi. Mesin berjalan otomatis tiap 15 menit dari data langsung." },
    { t: ["alerts-notify", "alerts-proactive"], title: "Aktifkan notifikasi perangkat", body: "Klik Aktifkan untuk menerima peringatan dini langsung di perangkat ini. Bisa dimatikan kapan saja." },
    { t: ["alerts-advisory", "alerts-areas"], title: "Klik kartu untuk rincian penuh", body: "Pratinjau dibuat ringkas. Klik kartu untuk melihat langkah pencegahan, mitigasi struktural, dan sumber datanya." },
  ],
  "/lapor": [
    { t: ["lapor-mode"], title: "Lapor kejadian atau Butuh bantuan", body: "Pilih Lapor kejadian untuk bencana, atau Butuh bantuan untuk evakuasi, air bersih, makanan, dan medis." },
    { t: ["lapor-location"], title: "Tentukan lokasi akurat", body: "Geser pin di peta atau klik Pakai GPS agar petugas tahu titik persisnya." },
    { t: ["lapor-category"], title: "Pilih jenis kejadian / kebutuhan", body: "Klik satu kotak, lalu lengkapi ketinggian air atau jumlah warga terdampak." },
    { t: ["lapor-photo"], title: "Foto kamera langsung anti-AI", body: "Ambil foto langsung dari kamera untuk verifikasi keaslian otomatis. Tetap tersimpan dan antre saat offline." },
  ],
  "/saya": [
    { t: ["saya-locations"], title: "Lokasi tersimpan", body: "Simpan wilayah pantauan utama Anda agar peringatan untuk area itu langsung sampai." },
    { t: ["saya-roles"], title: "Peran pengguna", body: "Masuk sebagai warga, relawan, petugas BPBD, admin, atau owner. Peran petugas memerlukan kode akses." },
    { t: ["saya-guide"], title: "Panduan & info sistem", body: "Putar ulang panduan ini kapan saja, lihat riwayat pembaruan, atau buka Tentang MitiGaze." },
  ],
  "/official": [
    { t: ["ops-monitor"], title: "Pantauan risiko nasional", body: "Klik satu wilayah untuk membuka peta dan memeriksa indikator risikonya." },
    { t: ["ops-triage"], title: "Antrean laporan & bantuan", body: "Permintaan bantuan darurat tampil paling atas. Klik baris untuk melihat foto, skor forensik AI, dan tombol verifikasi." },
    { t: ["ops-ai"], title: "Kendali AI & kesehatan sistem", body: "Jalankan pemindaian AI manual dan pantau 8 konektor data live dari satu panel." },
  ],
};
const GATE: Step[] = [{ t: ["ops-gate"], title: "Khusus relawan & petugas", body: "Ruang operasi terbuka untuk relawan, petugas BPBD, admin, dan owner. Klik tombol ini lalu pilih peran di Profil." }];

const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);
const lget = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lset = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const markPage = (p: string) => { let a: string[] = []; try { a = JSON.parse(lget(TOUR_PAGES) || "[]"); } catch {} if (!a.includes(p)) lset(TOUR_PAGES, JSON.stringify([...a, p])); };

/** Start the guided tour. page: which page to start on (navigates if needed); defaults to the current page or Peta. */
export const startTour = (page?: string) => window.dispatchEvent(new CustomEvent("mg:tour", { detail: { page } }));
export const hasTour = (p: string) => norm(p) in STEPS;

type Rect = { x: number; y: number; w: number; h: number };
function findTarget(keys: string[]): HTMLElement | null {
  for (const k of keys) {
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-tour="' + k + '"]'));
    const vis = els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; });
    const inView = vis.find((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth; });
    if (inView || vis[0]) return inView || vis[0];
  }
  return null;
}

export function OnboardingTour() {
  const path = norm(usePathname() || "/"); const router = useRouter(); const { role } = useApp();
  const [run, setRun] = useState<{ page: string; idx: number } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [rect, setRect] = useState<Rect | null>(null); const [missing, setMissing] = useState(false);
  const [vw, setVw] = useState(1280); const [vh, setVh] = useState(800);
  const cardRef = useRef<HTMLDivElement>(null); const [cardH, setCardH] = useState(220);
  const elRef = useRef<HTMLElement | null>(null);

  const steps = run ? (run.page === "/official" && RANK[role] < RANK.volunteer ? GATE : STEPS[run.page] || []) : [];
  const step = run ? steps[run.idx] : null;
  const nextPage = run ? ORDER[ORDER.indexOf(run.page as (typeof ORDER)[number]) + 1] : undefined;

  const begin = useCallback((page: string) => { if (norm(page) === path) { setRun({ page: path, idx: 0 }); setPending(null); } else { setPending(norm(page)); setRun(null); router.push(page === "/" ? "/" : page + "/"); } }, [path, router]);
  const close = useCallback((finished: boolean) => { if (run && finished) markPage(run.page); lset(TOUR_SEEN, "1"); setRun(null); setPending(null); setRect(null); elRef.current = null; }, [run]);

  // external triggers (? button, Tentang drawer, /saya)
  useEffect(() => { const h = (e: Event) => { const p = (e as CustomEvent<{ page?: string }>).detail?.page; begin(p ? norm(p) : hasTour(path) ? path : "/"); };
    window.addEventListener("mg:tour", h); return () => window.removeEventListener("mg:tour", h); }, [begin, path]);
  // pending navigation finished
  useEffect(() => { if (pending && pending === path) { const t = setTimeout(() => { setRun({ page: path, idx: 0 }); setPending(null); }, 500); return () => clearTimeout(t); } }, [pending, path]);
  // first visit to the map: auto start once
  useEffect(() => { if (path !== "/" || lget(TOUR_SEEN)) return; const t = setTimeout(() => { if (!lget(TOUR_SEEN)) setRun((r) => r || { page: "/", idx: 0 }); }, 1600); return () => clearTimeout(t); }, [path]);
  // leaving the page mid-tour (not via chain) closes the tour quietly
  useEffect(() => { if (run && run.page !== path && !pending) setRun(null); }, [path, run, pending]);

  // resolve target for the current step
  useEffect(() => {
    if (!step) return; let alive = true; let tries = 0; setMissing(false); setRect(null); elRef.current = null;
    if (step.prep) window.dispatchEvent(new CustomEvent("mg:tour-prep", { detail: step.prep }));
    const seek = () => {
      if (!alive) return; const el = findTarget(step.t);
      if (el) { elRef.current = el; const r = el.getBoundingClientRect(); const fits = r.top >= 8 && r.bottom <= window.innerHeight - 8;
        if (!fits) el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? "start" : "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); return; }
      if (++tries > 20) { setMissing(true); return; } setTimeout(seek, 150);
    };
    const t = setTimeout(seek, 60); return () => { alive = false; clearTimeout(t); };
  }, [step]);

  // track geometry every frame while active (cheap, only sets state on change)
  useEffect(() => {
    if (!run) return; let raf = 0; let last = "";
    const tick = () => {
      const w = window.innerWidth, h = document.documentElement.clientHeight || window.innerHeight; const el = elRef.current;
      let k = w + "x" + h; let nr: Rect | null = null;
      if (el && el.isConnected) { const r = el.getBoundingClientRect(); const pad = 6;
        const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), x2 = Math.min(w - 4, r.right + pad), y2 = Math.min(h - 4, r.bottom + pad);
        if (x2 > x && y2 > y) nr = { x: Math.round(x), y: Math.round(y), w: Math.round(x2 - x), h: Math.round(y2 - y) }; }
      k += nr ? ":" + nr.x + "," + nr.y + "," + nr.w + "," + nr.h : ":none";
      if (k !== last) { last = k; setVw(w); setVh(h); setRect(nr); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [run]);
  useLayoutEffect(() => { if (cardRef.current) setCardH(cardRef.current.offsetHeight); });
  useEffect(() => { if (run) cardRef.current?.focus({ preventScroll: true }); }, [run]);

  const next = useCallback(() => { if (!run) return; if (run.idx < steps.length - 1) setRun({ ...run, idx: run.idx + 1 }); else close(true); }, [run, steps.length, close]);
  const back = useCallback(() => { if (run && run.idx > 0) setRun({ ...run, idx: run.idx - 1 }); }, [run]);
  const goNext = useCallback(() => { if (!run || !nextPage) return; markPage(run.page); begin(nextPage); }, [run, nextPage, begin]);
  useEffect(() => { if (!run) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close(false); } else if (e.key === "ArrowRight") next(); else if (e.key === "ArrowLeft") back(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [run, close, next, back]);

  if (!run || !step) return null;
  const last = run.idx === steps.length - 1; const mobile = vw < 640; const W = mobile ? vw - 24 : 372; const gap = 14;
  // card placement: mobile docks top/bottom away from target; desktop anchors below/above/beside target, clamped on-screen
  let pos: React.CSSProperties;
  if (!rect) pos = mobile ? { left: 12, bottom: 12, width: W } : { left: Math.round((vw - W) / 2), top: Math.round(Math.max(12, (vh - cardH) / 2)), width: W };
  else if (mobile) { const above = rect.y, below = vh - (rect.y + rect.h); pos = below >= above ? { left: 12, bottom: "calc(12px + env(safe-area-inset-bottom))", width: W } : { left: 12, top: "calc(12px + env(safe-area-inset-top))", width: W }; }
  else {
    const cx = Math.min(Math.max(12, rect.x + rect.w / 2 - W / 2), vw - W - 12);
    if (vh - (rect.y + rect.h) >= cardH + gap + 12) pos = { left: cx, top: rect.y + rect.h + gap, width: W };
    else if (rect.y >= cardH + gap + 12) pos = { left: cx, top: rect.y - gap - cardH, width: W };
    else if (rect.x >= W + gap + 12) pos = { left: rect.x - gap - W, top: Math.min(Math.max(12, rect.y), vh - cardH - 12), width: W };
    else if (vw - (rect.x + rect.w) >= W + gap + 12) pos = { left: rect.x + rect.w + gap, top: Math.min(Math.max(12, rect.y), vh - cardH - 12), width: W };
    else pos = { right: 16, bottom: 16, width: W };
  }
  const label = LABEL[run.page] || "";
  return (
    <div className="fixed inset-0 z-[95]" data-testid="tour" data-page={run.page} data-step={run.idx}>
      {/* click shield: the guide never traps, but stray taps do not trigger the page underneath */}
      <div className={"absolute inset-0 " + (rect ? "" : "bg-[rgba(15,23,42,.55)]")} aria-hidden />
      {rect && <div aria-hidden data-testid="tour-spotlight" className="tour-spot pointer-events-none absolute rounded-xl" style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} />}
      <div ref={cardRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body" data-testid="tour-card"
        className="tour-card absolute rounded-2xl bg-surface p-4 text-ink shadow-[0_12px_40px_rgba(15,23,42,.28)] ring-1 ring-line focus:outline-none" style={pos}>
        <div className="flex items-start justify-between gap-3">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-subtle" data-testid="tour-progress">Langkah {run.idx + 1} dari {steps.length} · {label}</p>
          <button onClick={() => close(false)} aria-label="Tutup panduan" className="-mr-2 -mt-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink"><X className="size-4" strokeWidth={1.75} /></button>
        </div>
        <h2 id="tour-title" className="mt-1 text-[17px] font-semibold leading-snug tracking-[-0.015em]">{step.title}</h2>
        <p id="tour-body" className="mt-1.5 text-[14px] leading-relaxed text-muted">{step.body}{missing && <span className="mt-1 block text-[12px] text-subtle">Elemen ini belum tampil di layar Anda saat ini.</span>}</p>
        <div className="mt-3 flex items-center gap-1" aria-hidden>{steps.map((_, i) => <span key={i} className={"h-1 rounded-full transition-all " + (i === run.idx ? "w-5 bg-accent" : i < run.idx ? "w-2 bg-ink/40" : "w-2 bg-line")} />)}</div>
        {!last ? (
          <div className="mt-3 flex items-center gap-2">
            <button onClick={() => close(false)} data-testid="tour-skip" className="mr-auto inline-flex h-10 items-center rounded-md px-1 text-[14px] text-muted hover:text-ink">Lewati</button>
            {run.idx > 0 && <button onClick={back} data-testid="tour-back" className="inline-flex h-10 items-center rounded-md px-3 text-[14px] font-medium ring-1 ring-inset ring-line hover:bg-raised">Kembali</button>}
            <button onClick={next} data-testid="tour-next" className="inline-flex h-10 items-center gap-1.5 rounded-md bg-ink px-4 text-[14px] font-medium text-surface hover:bg-ink/90">Lanjut<ArrowRight className="size-4" /></button>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-2">
              {run.idx > 0 ? <button onClick={back} data-testid="tour-back" className="mr-auto inline-flex h-10 items-center rounded-md px-3 text-[14px] font-medium ring-1 ring-inset ring-line hover:bg-raised">Kembali</button> : <span className="mr-auto" />}
              <button onClick={() => close(true)} data-testid="tour-done" className={"inline-flex h-10 items-center rounded-md px-4 text-[14px] font-medium " + (nextPage ? "text-ink ring-1 ring-inset ring-line hover:bg-raised" : "bg-ink text-surface hover:bg-ink/90")}>Selesai</button>
            </div>
            {nextPage && <button onClick={goNext} data-testid="tour-next-page" className="flex h-11 w-full items-center justify-center gap-1.5 rounded-md bg-ink px-4 text-[14px] font-medium text-surface hover:bg-ink/90">Lanjut ke {LABEL[nextPage]}<ArrowRight className="size-4" /></button>}
          </div>
        )}
      </div>
    </div>
  );
}
