"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { FOOTER_DATA, FOOTER_MAP, src, type LL, type SrcRef } from "@/lib/sources";

/** Clickable source reference. External -> new tab (noopener noreferrer). Internal MitiGaze routes -> client navigation. Never renders an unlinked label. */
export function SourceLink({ s, label, className = "", children, suffix = true, testId = "src-link" }: { s: SrcRef | null | undefined; label?: string; className?: string; children?: ReactNode; suffix?: boolean; testId?: string }) {
  if (!s) return null;
  const cls = "motion inline-flex items-center gap-0.5 font-medium text-accent underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " + className;
  const body = <>{children ?? label ?? s.name}{suffix && !s.internal && <span aria-hidden className="ml-0.5">↗</span>}</>;
  if (s.internal) return <Link href={s.url} data-testid={testId} data-source={s.key} data-internal="1" className={cls} title={s.note}>{body}</Link>;
  return <a href={s.url} target="_blank" rel="noopener noreferrer" data-testid={testId} data-source={s.key} className={cls} title={s.note ? s.note + " — " + s.url.replace(/^https:\/\//, "").slice(0, 60) : undefined}>{body}</a>;
}

/** Small tile footer badge: "Open-Meteo ↗". Large enough to tap (min 28px tall). */
export function SourceBadge({ s, className = "" }: { s: SrcRef | null | undefined; className?: string }) {
  return <SourceLink s={s} testId="src-badge" className={"min-h-7 text-[11px] " + className} />;
}

/** Footer attribution as real links, coordinate-aware. */
export function SourceFooter({ p, className = "" }: { p?: LL | null; className?: string }) {
  return (
    <span className={className} data-testid="source-footer">
      Data:{" "}
      {FOOTER_DATA.map((k, i) => { const s = src(k, p); const label = k === "copernicus-browser" ? "Copernicus Sentinel (CDSE)" : k === "glofas" ? "GloFAS/Copernicus EMS" : k === "osm" ? "OpenStreetMap (sungai)" : s.name; return <span key={k}>{i > 0 && ", "}<SourceLink s={s} label={label} className="font-normal underline" /></span>; })}
      . Peta: {FOOTER_MAP.map((m, i) => <span key={m.name}>{i > 0 && ", "}<a href={m.url} target="_blank" rel="noopener noreferrer" data-testid="src-link" className="underline underline-offset-2 hover:text-ink">{m.name} ↗</a></span>)}.
    </span>
  );
}

/** Prominent "Buka sumber asli ↗" button used in detail cards/drawers. */
export function SourceButton({ s, label = "Buka sumber asli", className = "" }: { s: SrcRef | null | undefined; label?: string; className?: string }) {
  if (!s) return null;
  const cls = "motion press mt-1.5 flex h-11 w-full items-center justify-between gap-2 rounded-lg bg-ink px-3.5 text-[14px] font-medium text-surface hover:bg-ink/90 " + className;
  const body = <><span className="min-w-0 truncate">{label}</span><span aria-hidden className="shrink-0 text-[15px]">{s.internal ? "→" : "↗"}</span></>;
  if (s.internal) return <Link href={s.url} data-testid="src-button" data-source={s.key} data-internal="1" className={cls}>{body}</Link>;
  return <a href={s.url} target="_blank" rel="noopener noreferrer" data-testid="src-button" data-source={s.key} className={cls}>{body}</a>;
}
