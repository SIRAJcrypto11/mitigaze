"use client";
import { SourceFooter } from "@/components/SourceLink";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Map, Bell, Megaphone, User, ShieldCheck, WifiOff, CheckCircle2, AlertTriangle, Info, CircleHelp, Activity } from "lucide-react";
import { OnboardingTour, startTour } from "./OnboardingTour";
import { useApp, RANK } from "@/lib/store";
import { BrandMark, Wordmark } from "./BrandMark";
import { SW } from "./ui";
import { LivingPulse } from "./living";
import { AboutSheet } from "./About";
import { timeAgo } from "@/lib/api";
import { startProactiveWatcher, useProactive, optedIn, showProactiveNotification } from "@/lib/proactive";

const NAV = [
  { href: "/", label: "Peta", icon: Map },
  { href: "/alerts", label: "Peringatan", icon: Bell },
  { href: "/lapor", label: "Lapor", icon: Megaphone },
  { href: "/sistem-hidup", label: "Sistem", icon: Activity },
  { href: "/saya", label: "Profil", icon: User },
];

export const DISCLAIMER = "MitiGaze bukan pengganti peringatan resmi BMKG/BNPB/BPBD.";

export function AttributionBar() {
  return (
    <div data-testid="attribution" className="border-t border-line bg-canvas px-3 py-1.5 text-[12px] leading-snug text-muted">
      <SourceFooter />
      <span className="hidden sm:inline"> — </span>
      <span className="block sm:inline">{DISCLAIMER}</span>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { online, toasts, role, userName, toast } = useApp();
  const showOfficial = RANK[role] >= RANK.volunteer;
  const isMap = path === "/";
  const { unread } = useProactive();
  const [about, setAbout] = useState(false);
  useEffect(() => { const h = () => setAbout(true); window.addEventListener("mg:about", h); return () => window.removeEventListener("mg:about", h); }, []);
  useEffect(() => { setAbout(false); }, [path]);
  useEffect(() => { startProactiveWatcher((fresh) => {
    const top = fresh[0]; if (!top) return;
    if (optedIn()) fresh.slice(0, 3).forEach((a) => showProactiveNotification(a));
    toast("AI proaktif · " + top.severity_label + " " + top.region_name + (fresh.length > 1 ? " +" + (fresh.length - 1) + " deteksi baru" : ": " + top.headline.split(" — ")[1]), "info");
  }); }, [toast]);
  const lastSync = typeof window !== "undefined" ? localStorage.getItem("mg:last-sync") : null;

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const items = showOfficial ? [...NAV, { href: "/official", label: "Ops", icon: ShieldCheck }] : NAV;

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-[90] focus:m-2 focus:rounded-md focus:bg-surface focus:p-3">Lewati ke konten</a>
      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-canvas lg:flex">
        <div className="flex h-14 items-center justify-between border-b border-line px-4"><Link href="/" className="flex items-center gap-2.5"><BrandMark size={26} /><Wordmark /></Link><span className="flex items-center gap-0.5"><Link href="/updates" data-testid="version-pill" aria-label="Pembaruan v4.4" className={"motion rounded-full px-2 py-0.5 font-mono text-[11px] ring-1 ring-inset ring-line hover:bg-raised " + (path.startsWith("/updates") ? "text-accent" : "text-muted")}>v4.4</Link><button onClick={() => startTour()} aria-label="Panduan · Mulai panduan halaman ini" title="Panduan · Mulai panduan halaman ini" data-testid="tour-btn" className="motion inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink"><CircleHelp className="size-[18px]" strokeWidth={SW} /></button><button onClick={() => setAbout(true)} aria-label="Tentang MitiGaze" title="Tentang MitiGaze" data-testid="about-btn" className="motion -mr-2 inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink"><Info className="size-[18px]" strokeWidth={SW} /></button></span></div>
        <nav className="flex-1 space-y-0.5 p-2" aria-label="Navigasi utama">
          {items.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
              className={"motion flex h-11 items-center gap-3 rounded-md px-3 text-sm " + (active(href) ? "bg-raised font-medium text-ink" : "text-muted hover:bg-surface hover:text-ink")}>
              <span className="relative"><Icon className={"size-5 " + (active(href) ? "text-accent" : "")} strokeWidth={SW} />{href === "/alerts" && unread > 0 && <span data-testid="unread-dot" aria-label={unread + " deteksi baru"} className="absolute -right-1 -top-0.5 size-2 rounded-full bg-danger-dot ring-2 ring-canvas" />}</span>{label === "Ops" ? "Ruang operasi" : label}
            </Link>
          ))}
        </nav>
        <div className="space-y-3 border-t border-line p-4 text-xs text-muted">
          <LivingPulse />
          <div className="flex items-center gap-2"><span className={"size-2 rounded-full " + (online ? "bg-success-dot" : "bg-danger-dot")} />{online ? "Terhubung" : "Mode offline"}</div>
          <div className="mt-1 truncate">{role === "public" ? "Tamu · belum masuk" : (userName || "Pengguna") + " · " + ({ citizen: "Warga", volunteer: "Relawan", official: "Petugas BPBD", admin: "Admin BPBD", owner: "Owner" } as Record<string, string>)[role]}</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <header className={"sticky top-0 z-40 h-12 items-center justify-between border-b border-line bg-canvas px-3 lg:hidden " + (isMap ? "hidden" : "flex")}>
          <Link href="/" className="flex items-center gap-2"><BrandMark size={22} /><Wordmark /></Link>
          <div className="flex items-center gap-2"><Link href="/updates" data-testid="version-pill-m" className="flex h-11 items-center font-mono text-[11px] text-muted"><span className="rounded-full px-2 py-0.5 ring-1 ring-inset ring-line">v4.4</span></Link><span className="max-[379px]:hidden">{online ? <LivingPulse variant="inline" /> : <span className="flex items-center gap-2 text-xs text-muted"><span className="size-2 rounded-full bg-danger-dot" />Offline</span>}</span><button onClick={() => startTour()} aria-label="Panduan · Mulai panduan halaman ini" data-testid="tour-btn-m" className="motion inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink"><CircleHelp className="size-5" strokeWidth={SW} /></button><button onClick={() => setAbout(true)} aria-label="Tentang MitiGaze" data-testid="about-btn-m" className="motion -mr-2 inline-flex size-11 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-ink"><Info className="size-5" strokeWidth={SW} /></button></div>
        </header>
        {!online && (
          <div role="status" data-testid="offline-banner" className="flex items-center gap-2 border-b border-line bg-raised px-3 py-2 text-sm text-warning">
            <WifiOff className="size-4 shrink-0" strokeWidth={SW} /><span className="min-w-0 truncate">Mode offline · Data terakhir {lastSync ? timeAgo(lastSync) : "tersimpan"}</span>
          </div>
        )}
        <main id="main" className={"flex min-h-0 flex-1 flex-col " + (isMap ? "" : "pb-[calc(var(--nav-h)+var(--safe-b))] lg:pb-0")}>
          {children}
        </main>
        {!isMap && <div className="mb-[calc(var(--nav-h)+var(--safe-b))] lg:mb-0"><AttributionBar /></div>}
      </div>

      {/* Mobile bottom nav */}
      <nav aria-label="Navigasi utama" className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-canvas pb-[var(--safe-b)] lg:hidden">
        <div className="flex h-14">
          {items.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
              className={"motion flex flex-1 flex-col items-center justify-center gap-0.5 text-[12px] " + (active(href) ? "font-medium text-ink" : "text-muted")}>
              <span className="relative"><Icon className={"size-6 " + (active(href) ? "text-accent" : "")} strokeWidth={SW} />{href === "/alerts" && unread > 0 && <span data-testid="unread-dot-m" aria-label={unread + " deteksi baru"} className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-danger-dot ring-2 ring-canvas" />}</span>{label}
            </Link>
          ))}
        </div>
      </nav>

      <AboutSheet open={about} onClose={() => setAbout(false)} />
      <OnboardingTour />
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-14 z-[80] flex flex-col items-center gap-2 px-3 lg:top-4">
        {toasts.map((t) => (
          <div key={t.id} className="appear pointer-events-auto flex max-w-md items-start gap-2 rounded-md border border-line bg-raised px-3 py-2.5 text-sm" data-testid="toast">
            {t.kind === "success" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={SW} /> : t.kind === "error" ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" strokeWidth={SW} /> : <Info className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={SW} />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
