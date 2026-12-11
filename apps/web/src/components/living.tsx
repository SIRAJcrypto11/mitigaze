"use client";
/* Agentic AI + Living System UI (plans 54-56, 58, 60, 65, 66, 71, 73, 74). Short copy, status = dot + word, AI always labelled. */
import { useEffect, useState } from "react";
import { Sparkles, ShieldCheck, Siren, TrendingUp, TrendingDown, Minus, X, MapPin, Radio } from "lucide-react";
import { api, timeAgo, LEVEL_LABEL, type Level } from "@/lib/api";
import { SW } from "./ui";

export interface AiFactor { key: string; label: string; weight: number; value: number; contribution: number; note: string }
export interface AiBrief {
  label: string; kelurahan: string; adm4: string; headline: string; recommendation: string; actions: string[]; confidence: number; forecast_hours: number;
  trend: "naik" | "stabil" | "turun"; projected_level: Level; projected_alert_level: number; peak: { h: number; score: number; level: Level };
  trajectory: { h: number; score: number; level: Level }[]; factors: AiFactor[]; reasoning_summary: string;
  deescalation: { eligible: boolean; message: string | null }; mode: "gateway_live" | "deterministic_fallback"; model: string; generated_at: string;
  human_override?: { risk_level: Level; note: string; at: string } | null;
}
export interface LivingSource { key: "bmkg" | "sentinel" | "ai"; label: string; last_sync: string | null; state: "hijau" | "kuning" | "merah"; mode?: string; note?: string; latest_scene?: string | null }
export interface LivingStatus {
  heartbeat_at: string; uptime_s: number; sources: LivingSource[]; ai: { mode: string; label: string; model: string };
  active_alerts: Record<string, number>; active_alerts_total: number; verified_reports_24h: number; pending_reports: number;
  flood_polygons_72h: { n: number; area_km2: number }; delivery_success_24h: number | null; dlq_size: number;
  loop: { last_run: string; last_ok: string | null; details: Record<string, unknown> } | null;
}
export interface AreaStatus { adm4: string; kelurahan: string; level: Level; level_num: number; label: string; message: string; score: number; deescalated: boolean }

export const modeLabel = (m?: string) => (m === "gateway_live" ? "AI Gateway" : "Mode Resilien");
const LEVEL_DOT: Record<Level, string> = { normal: "bg-success-dot", waspada: "bg-warning-dot", siaga: "bg-warning-dot", bahaya: "bg-danger-dot" };
const LEVEL_TEXT: Record<Level, string> = { normal: "text-success", waspada: "text-warning", siaga: "text-warning", bahaya: "text-danger" };
const SRC_DOT = { hijau: "bg-success-dot", kuning: "bg-warning-dot", merah: "bg-danger-dot" } as const;
const SRC_WORD = { hijau: "Normal", kuning: "Terbatas", merah: "Gangguan" } as const;

export function LevelBadge({ level, className = "" }: { level: Level; className?: string }) {
  return <span className={"inline-flex items-center gap-1.5 text-sm font-medium " + LEVEL_TEXT[level] + " " + className}><span aria-hidden className={"size-2 rounded-full " + LEVEL_DOT[level]} />{LEVEL_LABEL[level]}</span>;
}

export function AiBadge({ mode, at }: { mode?: string; at?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ai" data-testid="ai-badge">
      <Sparkles className="size-3.5" strokeWidth={SW} />Rekomendasi AI · {modeLabel(mode)}{at && <span className="num text-subtle">· {timeAgo(at)}</span>}
    </span>
  );
}

function Trajectory({ t }: { t: AiBrief["trajectory"] }) {
  const max = Math.max(100, ...t.map((x) => x.score));
  return (
    <div className="mt-3" aria-label="Prakiraan risiko 6 jam">
      <div className="flex h-10 items-end gap-1">
        {t.map((p) => (
          <div key={p.h} className="flex flex-1 flex-col items-center gap-1">
            <div className={"motion w-full rounded-sm " + LEVEL_DOT[p.level]} style={{ height: Math.max(4, (p.score / max) * 40) + "px", opacity: 0.85 }} title={"+" + p.h + " jam · " + p.score} />
          </div>
        ))}
      </div>
      <div className="num mt-1 flex justify-between text-[11px] text-subtle">{t.map((p) => <span key={p.h} className="flex-1 text-center">+{p.h}j</span>)}</div>
    </div>
  );
}

export function AIInsightCard({ ai, compact = false, testId = "ai-insight" }: { ai: AiBrief | null | undefined; compact?: boolean; testId?: string }) {
  if (!ai) return null;
  const TrendIcon = ai.trend === "naik" ? TrendingUp : ai.trend === "turun" ? TrendingDown : Minus;
  return (
    <section data-testid={testId} className="appear rounded-lg border border-line border-l-4 border-l-ai bg-surface p-3">
      <AiBadge mode={ai.mode} at={ai.generated_at} />
      <p className="mt-1.5 flex items-start gap-1.5 text-base font-semibold leading-snug"><TrendIcon className={"mt-0.5 size-4 shrink-0 " + (ai.trend === "naik" ? "text-danger" : ai.trend === "turun" ? "text-success" : "text-subtle")} strokeWidth={SW} />{ai.headline}</p>
      <p className="mt-1 text-sm text-muted">{ai.recommendation}.</p>
      {!compact && (
        <>
          <Trajectory t={ai.trajectory} />
          <ul className="mt-3 space-y-1.5">
            {ai.actions.slice(0, 4).map((a) => <li key={a} className="flex gap-2 text-sm"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={SW} />{a}</li>)}
          </ul>
          <p className="num mt-3 text-xs text-subtle">Confidence {Math.round(ai.confidence * 100)}% · Puncak +{ai.peak.h} jam · {LEVEL_LABEL[ai.projected_level]}</p>
          {ai.human_override && <p className="mt-2 text-xs font-medium">Koreksi petugas: {LEVEL_LABEL[ai.human_override.risk_level]} · {ai.human_override.note}</p>}
        </>
      )}
    </section>
  );
}

export function useLiving(intervalMs = 60000) {
  const [s, setS] = useState<{ data: LivingStatus | null; stale: boolean; at: number | null }>({ data: null, stale: false, at: null });
  useEffect(() => {
    let alive = true;
    const load = () => api<LivingStatus>("/api/v1/living/status").then(({ data, stale }) => alive && setS({ data, stale, at: Date.now() })).catch(() => undefined);
    load();
    const t = setInterval(load, intervalMs);
    return () => { alive = false; clearInterval(t); };
  }, [intervalMs]);
  return s;
}

/** Living System heartbeat: freshness of BMKG + Sentinel-1 + AI mode (plan 58). */
export function LivingPulse({ variant = "rail" }: { variant?: "rail" | "inline" }) {
  const { data, stale } = useLiving();
  if (!data) return <div className="skel h-4 w-28" />;
  const src = Object.fromEntries(data.sources.map((x) => [x.key, x])) as Record<string, LivingSource>;
  const worst = data.sources.some((x) => x.state === "merah") ? "merah" : data.sources.some((x) => x.state === "kuning" && x.key !== "ai") ? "kuning" : "hijau";
  if (variant === "inline")
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted" data-testid="living-pulse">
        <span className={"size-2 rounded-full " + SRC_DOT[stale ? "kuning" : worst]} />{stale ? "Data tersimpan" : "Live"}<span className="num max-[380px]:hidden">· BMKG {src.bmkg?.last_sync ? timeAgo(src.bmkg.last_sync) : "—"}</span>
      </span>
    );
  return (
    <div className="space-y-1 text-xs" data-testid="living-pulse">
      <p className="flex items-center gap-1.5 font-medium"><Radio className="size-3.5 text-success" strokeWidth={SW} />Sistem hidup</p>
      <p className="num text-muted">BMKG · {src.bmkg?.last_sync ? timeAgo(src.bmkg.last_sync) : "—"}</p>
      <p className="num text-muted">Sentinel-1 · {src.sentinel?.last_sync ? timeAgo(src.sentinel.last_sync) : "—"}</p>
      <p className="text-ai">AI · {modeLabel(data.ai.mode)}</p>
    </div>
  );
}

export function SourceStatusList({ data }: { data: LivingStatus }) {
  return (
    <ul className="divide-y divide-line" data-testid="source-status">
      {data.sources.map((x) => (
        <li key={x.key} className="flex items-center justify-between gap-3 py-2 text-sm">
          <span className="font-medium">{x.label}</span>
          <span className="flex items-center gap-3">
            <span className="num text-xs text-muted">{x.key === "ai" ? modeLabel(x.mode) : x.last_sync ? timeAgo(x.last_sync) : "—"}</span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium"><span className={"size-2 rounded-full " + SRC_DOT[x.state]} />{SRC_WORD[x.state]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Plan 60/71: Level 3 crisis banner (high contrast, one action) + de-escalation banner. Never blocks the map. */
export function CrisisBanner({ status, onFocus }: { status: AreaStatus | null; onFocus?: () => void }) {
  const [hidden, setHidden] = useState<string | null>(null);
  const [safe, setSafe] = useState(false);
  if (!status) return null;
  const key = status.adm4 + status.level + status.deescalated;
  if (hidden === key) return null;
  if (status.level_num >= 3)
    return (
      <div role="alert" data-testid="crisis-banner" className="sheet-in pointer-events-auto rounded-lg bg-crisis p-2 pl-3 text-on-danger shadow-sm">
        <div className="flex items-center gap-2">
          <Siren className="size-5 shrink-0" strokeWidth={SW} />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">Bahaya · {safe ? "Tercatat: Anda aman" : "Evakuasi sekarang"}</p>
          <button onClick={() => setHidden(key)} aria-label="Tutup" className="motion inline-flex size-9 shrink-0 items-center justify-center rounded-md"><X className="size-4" strokeWidth={SW} /></button>
        </div>
        <div className="mt-1.5 flex gap-2">
          {onFocus && <button onClick={onFocus} className="motion press inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-md bg-on-danger/15 text-sm font-medium"><MapPin className="size-4" strokeWidth={SW} />Lihat Area</button>}
          <button onClick={() => setSafe(true)} className="motion press h-11 flex-1 rounded-md bg-on-danger text-sm font-semibold text-crisis">Saya Aman</button>
        </div>
      </div>
    );
  if (status.deescalated)
    return (
      <div role="status" data-testid="deescalation-banner" className="sheet-in pointer-events-auto flex items-center gap-2 rounded-lg border border-line border-l-4 border-l-success bg-surface p-2.5 pl-3">
        <ShieldCheck className="size-5 shrink-0 text-success" strokeWidth={SW} />
        <p className="min-w-0 flex-1 text-sm"><span className="font-semibold">Aman · Risiko menurun</span><span className="block truncate text-xs text-muted">Tetap pantau update.</span></p>
        <button onClick={() => setHidden(key)} aria-label="Tutup" className="motion inline-flex size-11 items-center justify-center rounded-md"><X className="size-4" strokeWidth={SW} /></button>
      </div>
    );
  return null;
}

export function AreaStatusBar({ status }: { status: AreaStatus | null }) {
  if (!status) return <div className="skel h-11 w-full rounded-lg" />;
  return (
    <div data-testid="area-status" className="flex h-11 items-center justify-between gap-2 rounded-lg border border-line bg-surface/95 px-3">
      <span className="min-w-0 truncate text-sm"><span className="text-muted">Wilayah Anda · </span><span className="font-medium">{status.kelurahan}</span></span>
      <LevelBadge level={status.level} className="shrink-0" />
    </div>
  );
}
