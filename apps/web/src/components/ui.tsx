"use client";
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, RefreshCw, X, Loader2 } from "lucide-react";
import { LEVEL_LABEL, type Level } from "@/lib/api";

export const SW = 1.75;

const DOT: Record<Level, string> = { normal: "bg-success", waspada: "bg-accent", siaga: "bg-accent", bahaya: "bg-danger" };

/** Status = dot + word (plan 25). Siaga gets a ring to stay distinguishable from Waspada without relying on colour alone. */
export function StatusDot({ level, className = "" }: { level: Level; className?: string }) {
  return (
    <span className={"inline-flex items-center gap-2 text-sm font-medium " + className}>
      <span aria-hidden className={"inline-block size-2 rounded-full " + DOT[level] + (level === "siaga" ? " ring-2 ring-warning-dot/40" : "")} />
      <span className={level === "bahaya" ? "text-danger" : level === "normal" ? "text-success" : "text-warning"}>{LEVEL_LABEL[level]}</span>
    </span>
  );
}

type BtnVariant = "primary" | "secondary" | "danger" | "ghost";
const VARIANT: Record<BtnVariant, string> = {
  primary: "bg-accent text-accent-ink hover:opacity-90",
  secondary: "bg-surface text-ink border border-line hover:bg-raised",
  danger: "bg-danger text-white hover:opacity-90",
  ghost: "text-ink hover:bg-raised",
};

export function Button({ variant = "secondary", size = "md", loading, className = "", children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  const h = size === "sm" ? "h-9 px-3 text-sm" : size === "lg" ? "h-12 px-5 text-base" : "h-11 px-4 text-sm";
  return (
    <button {...rest} disabled={rest.disabled || loading}
      className={"motion press inline-flex items-center justify-center gap-2 rounded-md font-medium disabled:opacity-50 disabled:pointer-events-none " + h + " " + VARIANT[variant] + " " + className}>
      {loading && <Loader2 className="size-4 animate-spin" strokeWidth={SW} />}
      {children}
    </button>
  );
}

export function Skeleton({ className = "" }: { className?: string }) { return <div className={"skel " + className} aria-hidden />; }

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line" aria-busy="true" aria-label="Memuat">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 py-4">
          <Skeleton className="mt-1 size-2 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/2" /></div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="py-10 text-center">
      <p className="text-base font-medium">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-sm text-sm text-muted">{body}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-md border border-danger/40 bg-danger/5 p-4">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" strokeWidth={SW} />
      <div className="flex-1">
        <p className="text-sm font-medium">{message}</p>
        {onRetry && <button onClick={onRetry} className="motion mt-2 inline-flex h-11 items-center gap-2 text-sm font-medium text-ink underline-offset-4 hover:underline"><RefreshCw className="size-4" strokeWidth={SW} />Coba lagi</button>}
      </div>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "danger"; children: ReactNode }) {
  const c = tone === "danger" ? "border-danger/40 text-danger" : tone === "warn" ? "border-accent/40 text-accent" : "border-line text-muted";
  return <div className={"rounded-md border px-3 py-2 text-sm " + c}>{children}</div>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-sm text-danger">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputCls = "motion h-11 w-full rounded-sm border border-line bg-surface px-3 text-base text-ink placeholder:text-muted focus:border-focus focus:outline-none";

export function Toggle({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
      className="motion flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left disabled:opacity-50">
      <span><span className="block text-sm font-medium">{label}</span>{sub && <span className="block text-xs text-muted">{sub}</span>}</span>
      <span className={"motion relative h-6 w-10 shrink-0 rounded-full border " + (checked ? "border-accent bg-accent" : "border-line bg-raised")}>
        <span className={"motion absolute top-0.5 size-4.5 rounded-full " + (checked ? "left-[18px] bg-accent-ink" : "left-0.5 bg-muted")} />
      </span>
    </button>
  );
}

/** Bottom sheet on mobile, centered dialog on desktop (plan 25). */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-canvas/70 lg:items-center" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="sheet-in max-h-[85dvh] w-full overflow-y-auto rounded-t-lg border border-line bg-surface p-4 pb-[calc(16px+var(--safe-b))] focus:outline-none lg:max-w-md lg:rounded-lg lg:pb-4">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Tutup" className="motion -mr-2 inline-flex size-11 items-center justify-center rounded-md hover:bg-raised"><X className="size-5" strokeWidth={SW} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onClose, loading }:
  { open: boolean; title: string; body: string; confirmLabel: string; onConfirm: () => void; onClose: () => void; loading?: boolean }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <p className="text-sm text-muted">{body}</p>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button onClick={onClose}>Batal</Button>
        <Button variant="danger" onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </div>
    </Sheet>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4 border-b border-line pb-2">
      <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">{children}</h2>
      {aside}
    </div>
  );
}
