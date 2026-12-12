"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ShieldCheck, ShieldAlert, ShieldQuestion, X } from "lucide-react";
import { API_ORIGIN, getToken } from "./api";
import type { PhotoStatus, PhotoSignals } from "./v3";

const META: Record<PhotoStatus, { label: string; tone: string; Icon: typeof ShieldCheck }> = {
  verified_live: { label: "Foto kamera langsung · Terverifikasi", tone: "bg-ok/10 text-ok-ink", Icon: ShieldCheck },
  needs_review: { label: "Foto perlu tinjauan", tone: "bg-warn/15 text-warn-ink", Icon: ShieldQuestion },
  flagged_synthetic: { label: "Ditandai AI/edit · Perlu tinjauan", tone: "bg-danger/10 text-danger", Icon: ShieldAlert },
};
export function PhotoBadge({ status, score, compact = false }: { status: PhotoStatus; score?: number | null; compact?: boolean }) {
  const m = META[status]; if (!m) return null; const I = m.Icon;
  return <span data-testid="photo-badge" data-status={status} className={"inline-flex h-7 max-w-full items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[12px] font-medium tabular-nums " + m.tone}><I className="size-3.5 shrink-0" />{compact ? (status === "verified_live" ? "Foto langsung" : status === "flagged_synthetic" ? "Foto ditandai" : "Foto ditinjau") : m.label}{score != null && <span className="opacity-70">· {score}</span>}</span>;
}
const DOT: Record<string, string> = { pass: "bg-ok", warn: "bg-warn", fail: "bg-danger", info: "bg-subtle" };
export function PhotoForensics({ s }: { s: PhotoSignals }) {
  return (
    <div data-testid="photo-forensics">
      <ul className="space-y-1.5">{s.signals.map((x) => <li key={x.key} className="flex gap-2 text-[13px] leading-snug"><span aria-hidden className={"mt-1.5 size-1.5 shrink-0 rounded-full " + DOT[x.outcome]} /><span className="min-w-0 flex-1"><span className={x.outcome === "fail" ? "font-medium text-ink" : "text-ink"}>{x.label}</span><span className="block break-words text-muted">{x.detail}</span></span>{x.delta !== 0 && <span className={"shrink-0 font-mono text-[12px] tabular-nums " + (x.delta > 0 ? "text-ok-ink" : "text-danger")}>{x.delta > 0 ? "+" : ""}{x.delta}</span>}</li>)}</ul>
      <p className="mt-2 text-[12px] text-subtle">{s.engine} · {s.format?.toUpperCase()} {s.width}×{s.height} · {Math.round((s.bytes || 0) / 1024)} KB</p>
    </div>
  );
}
/** Photos of reports that are not public yet need a staff token: load as blob URL. Public verified photos load directly. */
export function useReportPhoto(path: string | null | undefined, enabled = true) {
  const [src, setSrc] = useState<string | null>(null); const [err, setErr] = useState(false);
  useEffect(() => {
    if (!path || !enabled) return; let url: string | null = null; let dead = false;
    const t = getToken(); fetch(API_ORIGIN + path, { headers: t ? { Authorization: "Bearer " + t } : {} }).then((r) => { if (!r.ok) throw 0; return r.blob(); }).then((b) => { if (dead) return; url = URL.createObjectURL(b); setSrc(url); }).catch(() => !dead && setErr(true));
    return () => { dead = true; if (url) URL.revokeObjectURL(url); };
  }, [path, enabled]);
  return { src, err };
}

/** Progressive-disclosure surface: bottom drawer on mobile, right slide-over on desktop. */
export function Drawer({ open, onClose, title, kicker, children, footer, testId = "detail-drawer" }: { open: boolean; onClose: () => void; title: ReactNode; kicker?: ReactNode; children: ReactNode; footer?: ReactNode; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null); const y0 = useRef<number | null>(null);
  useEffect(() => {
    if (!open) return; const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; ref.current?.focus();
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80]" role="presentation">
      <div className="drawer-fade absolute inset-0 bg-ink/35" onClick={onClose} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" data-testid={testId}
        className="drawer-in absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-2xl bg-surface shadow-[0_-8px_30px_rgba(15,23,42,.18)] focus:outline-none lg:inset-y-0 lg:left-auto lg:right-0 lg:max-h-none lg:w-[480px] lg:rounded-none lg:rounded-l-2xl"
        onTouchStart={(e) => { y0.current = e.touches[0].clientY; }} onTouchEnd={(e) => { const s = y0.current; y0.current = null; if (s == null) return; const sc = ref.current?.querySelector(".drawer-scroll"); if ((sc?.scrollTop ?? 0) > 0) return; if (e.changedTouches[0].clientY - s > 80) onClose(); }}>
        <div className="flex h-6 shrink-0 items-center justify-center lg:hidden"><span className="h-1 w-10 rounded-full bg-line" /></div>
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 pb-3 lg:pt-5">
          <div className="min-w-0">{kicker && <div className="text-[13px] text-muted">{kicker}</div>}<h2 className="mt-0.5 text-[20px] font-semibold leading-snug tracking-[-0.02em]">{title}</h2></div>
          <button onClick={onClose} aria-label="Tutup" className="motion -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink"><X className="size-5" strokeWidth={1.75} /></button>
        </header>
        <div className="drawer-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <footer className="shrink-0 border-t border-line px-5 py-3 pb-[calc(12px+var(--safe-b))] lg:pb-3">{footer}</footer>}
      </div>
    </div>
  );
}
