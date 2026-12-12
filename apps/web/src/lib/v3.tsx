"use client";
import { useEffect, useState, type ReactNode } from "react";
import { API_ORIGIN, getToken } from "./api";
import { cachedLoad, ttlForPath, invalidateAfterWrite } from "./cache";

export type Lvl = "normal" | "waspada" | "siaga" | "bahaya";
export const LV_LABEL: Record<Lvl, string> = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", bahaya: "Bahaya" };
export const LV_DOT: Record<Lvl, string> = { normal: "bg-ok", waspada: "bg-warn", siaga: "bg-alert", bahaya: "bg-danger" };
export const LV_TXT: Record<Lvl, string> = { normal: "text-ok-ink", waspada: "text-warn-ink", siaga: "text-alert-ink", bahaya: "text-danger" };
export const LV_RULE: Record<Lvl, string> = { normal: "border-ok", waspada: "border-warn", siaga: "border-alert", bahaya: "border-danger" };
export const ROLE_LABEL: Record<string, string> = { public: "Tamu", citizen: "Warga", volunteer: "Relawan", official: "Petugas BPBD", admin: "Admin BPBD", owner: "Owner" };
export const TYPE_LABEL: Record<string, string> = { banjir: "Banjir", genangan: "Genangan", longsor: "Longsor", gempa: "Gempa", pohon_tumbang: "Pohon tumbang", jalan_putus: "Jalan putus", lainnya: "Lainnya", flood: "Banjir", wind: "Angin kencang", earthquake: "Gempa", haze: "Kabut asap", volcano: "Gunung api", fire: "Kebakaran" };

export async function j<T>(path: string, init: RequestInit & { json?: unknown; force?: boolean } = {}): Promise<T> {
  const ttl = !init.method || init.method === "GET" ? ttlForPath(path) : 0;
  // v4.3: public read-only endpoints go through the shared cache (one Worker call per TTL, in-flight de-duplicated); pass { force: true } to bypass.
  if (ttl > 0) return cachedLoad<T>(API_ORIGIN + path, () => jFetch<T>(path, init), { ttlMs: ttl, force: init.force });
  return jFetch<T>(path, init);
}
async function jFetch<T>(path: string, init: RequestInit & { json?: unknown; force?: boolean } = {}): Promise<T> {
  const h: Record<string, string> = { Accept: "application/json" }; const t = getToken(); if (t) h.Authorization = "Bearer " + t;
  if (init.json !== undefined) h["Content-Type"] = "application/json";
  const r = await fetch(API_ORIGIN + path, { ...init, headers: h, body: init.json !== undefined ? JSON.stringify(init.json) : init.body, cache: "no-store" });
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error((b && (b.detail || b.message)) || "Terjadi kesalahan. Coba lagi nanti.");
  if (init.method && init.method !== "GET") invalidateAfterWrite();
  try { if (!init.method || init.method === "GET") { localStorage.setItem("mg:c:" + path, JSON.stringify(b)); localStorage.setItem("mg:last-sync", new Date().toISOString()); } } catch {}
  return b as T;
}
/** GET with last-known-good fallback (plan 74). */
export async function jc<T>(path: string, force = false): Promise<{ data: T; stale: boolean }> {
  try { return { data: await j<T>(path, { force }), stale: false }; }
  catch (e) { const c = typeof window !== "undefined" ? localStorage.getItem("mg:c:" + path) : null; if (c) return { data: JSON.parse(c) as T, stale: true }; throw e; }
}
export const wib = (iso?: string | null, date = true) => !iso ? "—" : new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", ...(date ? { day: "numeric", month: "short" } : {}) }).replace(/\./g, ":") + " WIB";
export const ago = (iso?: string | null) => { if (!iso) return "—"; const s = (Date.now() - Date.parse(iso)) / 1000; return s < 60 ? "baru saja" : s < 3600 ? Math.round(s / 60) + " mnt lalu" : s < 86400 ? Math.round(s / 3600) + " jam lalu" : Math.round(s / 86400) + " hari lalu"; };

export function useNow(ms = 30000) { const [n, setN] = useState<number | null>(null); useEffect(() => { setN(Date.now()); const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

export function PageHead({ kicker, title, sub, aside }: { kicker: string; title: string; sub?: ReactNode; aside?: ReactNode }) {
  const n = useNow();
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/80 pb-4">
      <div className="min-w-0">
        <p className="text-[13px] text-subtle" aria-label={kicker}><span className="text-muted">{kicker}</span>{n ? <span className="tabular-nums"> · {wib(new Date(n).toISOString())}</span> : null}</p>
        <h1 className="mt-1 text-[24px] font-semibold leading-[1.15] tracking-[-0.02em] [text-wrap:balance] lg:text-[30px]">{title}</h1>
        {sub && <p className="mt-1.5 max-w-[62ch] text-[15px] leading-relaxed text-muted">{sub}</p>}
      </div>
      {aside}
    </header>
  );
}
export function Sec({ label, aside, children, className = "", id, tour }: { label: string; aside?: ReactNode; children: ReactNode; className?: string; id?: string; tour?: string }) {
  return (
    <section className={className} id={id} data-testid={id} data-tour={tour}>
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2"><h2 className="min-w-0 text-[17px] font-semibold leading-snug tracking-[-0.02em] lg:text-[18px]">{label}</h2>{aside && <span className="shrink-0 text-[13px] tabular-nums text-subtle">{aside}</span>}</div>
      {children}
    </section>
  );
}
export function Level({ l, className = "" }: { l: Lvl; className?: string }) {
  return <span className={"inline-flex items-center gap-1.5 text-[13px] font-medium " + LV_TXT[l] + " " + className}><span aria-hidden className={"size-2 rounded-full " + LV_DOT[l]} />{LV_LABEL[l]}</span>;
}
const LV_BADGE: Record<Lvl, string> = { normal: "bg-ok/10 text-ok-ink", waspada: "bg-warn/15 text-warn-ink", siaga: "bg-alert/10 text-alert-ink", bahaya: "bg-danger/10 text-danger" };
/** Severity badge (pill): colour + text, never colour alone. */
export function LevelBadge({ l, className = "" }: { l: Lvl; className?: string }) {
  return <span data-testid="level-badge" className={"inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-semibold " + LV_BADGE[l] + " " + className}><span aria-hidden className={"size-2 rounded-full " + LV_DOT[l]} />{LV_LABEL[l]}</span>;
}
export function Num({ v, u, k }: { v: ReactNode; u?: string; k: string }) {
  return <div className="min-w-0"><dt className="text-[12px] text-muted">{k}</dt><dd className="font-mono text-[22px] font-medium leading-tight tabular-nums">{v}{u && <span className="ml-1 text-[12px] text-subtle">{u}</span>}</dd></div>;
}
/** Indonesian number: 4,9 · 1.250 */
export const nf = (x: number | null | undefined, d = 1) => (x == null ? "—" : x.toLocaleString("id-ID", { maximumFractionDigits: d }));
/** Compact telemetry chip: scannable in one glance (label + tabular value). */
export function Chip({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <span className={"inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md bg-raised px-2 text-[13px] tabular-nums text-ink " + tone}>{children}</span>;
}
/** Structured telemetry for a monitored area (used by /alerts and /official). */
export function AreaChips({ a }: { a: Area }) {
  const types = Object.entries(a.types || {});
  return (
    <span className="mt-2 flex flex-wrap gap-1.5" data-testid="area-chips">
      {types.length > 0 && types.map(([k, v]) => <Chip key={k}>{TYPE_LABEL[k] || k}<span className="text-muted">· {v} laporan</span></Chip>)}
      {a.community_48h > 0 && <Chip>Warga<span className="text-muted">· {a.community_48h}</span></Chip>}
      {a.rain_past24_mm != null && <Chip><span className="text-muted">Hujan</span>{nf(a.rain_past24_mm)} → {nf(a.rain_next24_mm)} mm</Chip>}
      {a.river_pct != null && <Chip tone={a.river_pct >= 85 ? "bg-alert/10 text-alert-ink" : ""}><span className={a.river_pct >= 85 ? "" : "text-muted"}>Debit</span>P{a.river_pct}</Chip>}
    </span>
  );
}
export const btn = "motion press inline-flex h-11 items-center justify-center gap-2 rounded-md px-4 text-[14px] font-medium disabled:opacity-50";
export const btnPri = btn + " bg-ink text-surface hover:bg-ink/90";
export const btnSec = btn + " bg-surface text-ink ring-1 ring-inset ring-line hover:bg-raised";
export const field = "h-11 w-full rounded-md bg-surface px-3 text-base text-ink ring-1 ring-inset ring-line placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-accent";

export type PhotoStatus = "verified_live" | "needs_review" | "flagged_synthetic";
export interface PhotoSignals { signals: { key: string; label: string; outcome: "pass" | "warn" | "fail" | "info"; detail: string; delta: number }[]; reasons: string[]; width: number | null; height: number | null; format: string; bytes: number; engine: string; checked_at: string; source: string | null }
export interface Check { key: string; label: string; ok: boolean; detail: string; scene?: { id: string; at: string; thumbnail: string | null } | null }
export interface Cross { score: number; verdict: "kuat" | "perlu_tinjau" | "meragukan"; label: string; checks: Check[]; note: string; mode: string; ms: number; checked_at: string }
export const AID_LABEL: Record<string, string> = { evakuasi: "Evakuasi", air_bersih: "Air bersih", makanan: "Makanan", medis: "Medis", pengungsian: "Pengungsian" };
export const aidPill = (cat: string | null | undefined, people: number | null | undefined) => "Butuh bantuan" + (cat ? " · " + (AID_LABEL[cat] || cat) : "") + (people ? " (" + people + " org)" : "");
export interface Rep { report_kind?: "hazard" | "aid"; aid_category?: string | null; aid_label?: string | null; people_count?: number | null; id: string; lat: number; lon: number; type: string; description: string | null; depth_cm: number | null; status: string; status_label: string; created_at: string; verified_at: string | null; reporter_role: string | null; crosscheck: Cross | null; public_visible: boolean; sentinel_pass: boolean; photo_url?: string | null; photo_auth_status?: PhotoStatus | null; photo_auth_score?: number | null; photo_auth_signals?: PhotoSignals | null; timeline?: { from_status: string | null; to_status: string; to_label: string; actor: string; actor_label: string; note: string | null; created_at: string }[] }
export interface Area { key: string; name: string; lat: number; lon: number; level: Lvl; level_num: number; label: string; score: number; trend: string; since: string; deescalated: { from: Lvl; to: Lvl; at: string } | null; reports_48h: number; community_48h: number; types: Record<string, number>; latest_report: string | null; samples: { text: string; url: string | null; at: string; depth_cm: number | null }[]; rain_past24_mm: number | null; rain_next24_mm: number | null; rain_next6_mm: number | null; river_pct: number | null; river_peak_m3s: number | null; why: string[]; source: string }
export interface Quake { id: string; magnitude: number; depth_km: number; lat: number; lon: number; location: string; felt: string | null; tsunami: string | null; occurred_at: string; shakemap_url: string | null }
export interface Hazards { generated_at: string; telemetry_at: string | null; method: string; areas: Area[]; active: Area[]; transitions: { area: string; from: Lvl; to: Lvl; at: string; kind: string }[]; quakes_72h: Quake[]; significant_quakes: Quake[]; petabencana_48h: number; petabencana_floods_active: number }
export interface Brief { mode: string; model: string; headline: string; focus: string[]; actions: string[]; generated_at: string; pending_reports: number; active_areas: number }

export function CrossView({ c, compact = false }: { c: Cross; compact?: boolean }) {
  const tone = c.verdict === "kuat" ? "text-ok-ink" : c.verdict === "perlu_tinjau" ? "text-warn-ink" : "text-danger";
  const thumb = c.checks.find((x) => x.scene?.thumbnail)?.scene;
  return (
    <div data-testid="crosscheck">
      <p className="flex items-baseline justify-between gap-2 text-[13px]"><span className={"font-medium " + tone}>{c.label}</span><span className="font-mono tabular-nums text-muted">{c.score}/100 · {wib(c.checked_at)}</span></p>
      <ul className="mt-1.5 space-y-1">{c.checks.map((x) => <li key={x.key} className="flex gap-2 text-[12px] leading-snug"><span aria-hidden className={"mt-1.5 size-1.5 shrink-0 rounded-full " + (x.ok ? "bg-ok" : "bg-subtle")} /><span className="min-w-0"><span className={x.ok ? "text-ink" : "text-muted"}>{x.label}</span><span className="block break-words text-subtle">{x.detail}</span></span></li>)}</ul>
      {!compact && thumb?.thumbnail && <img src={thumb.thumbnail} alt={"Pratinjau " + thumb.id} loading="lazy" className="mt-2 max-h-40 w-full rounded-md bg-raised object-contain" />}
      {!compact && <p className="mt-1.5 text-[11px] text-subtle">{c.note}</p>}
    </div>
  );
}
