"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, Loader2, BellRing, BellOff, Play, MapPin, CheckCircle2, Clock } from "lucide-react";
import { j, wib, ago, Sec, btnPri, btnSec } from "./v3";

export type Sev = "pantau" | "waspada" | "siaga" | "bahaya";
export const SEV_DOT: Record<Sev, string> = { pantau: "bg-subtle", waspada: "bg-warn", siaga: "bg-alert", bahaya: "bg-danger" };
export const SEV_TXT: Record<Sev, string> = { pantau: "text-muted", waspada: "text-warn-ink", siaga: "text-alert-ink", bahaya: "text-danger" };
export const SEV_RULE: Record<Sev, string> = { pantau: "border-line", waspada: "border-warn", siaga: "border-alert", bahaya: "border-danger" };
export const SEV_PILL: Record<Sev, string> = { pantau: "bg-raised text-muted", waspada: "bg-warn/15 text-warn-ink", siaga: "bg-alert/12 text-alert-ink", bahaya: "bg-danger/10 text-danger" };
export interface Evidence { source: string; group: string; metric: string; value: string; observed_at: string | null; url?: string | null; triggered: boolean }
export interface StructRec { key: string; title: string; action: string; evidence: string; priority: string }
export interface Advisory { stage_summary?: { telusuri?: { mitigation?: { elevation_m: number | null; pre_event_window: string; structural_recommendations: StructRec[] } | null } | null } | null; id: string; run_id: string; region_name: string; province: string | null; lat: number; lon: number; severity: Sev; severity_label: string; status: string; corroboration: string; headline: string; preventive_action: string; confidence_score: number; created_at: string; updated_at: string; notified_at: string | null; evidence_sources: Evidence[] }
export interface Stage { stage: string; label: string; count: number; ms?: number; detail: string; sources?: string[] }
export interface Run { id: string; started_at: string; finished_at: string; trigger_type: string; regions_scanned: number; anomalies_detected: number; validated_count: number; notifications_emitted: number; next_run_at: string | null; engine_mode: string; status: string; pipeline_trace: Stage[] }
export interface Engine { schedule: string; scheduler: string; alarm_active: boolean; last_run_at: string | null; last_status: string | null; next_run_at: string | null; engine_mode: string; total_advisories: number; sources: string[] }
export interface Feed { generated_at: string; engine: Engine; advisories: Advisory[]; runs: Run[]; latest_run: Run | null; new_count: number; new_ids: string[]; method: string }

// ---------- one global poller (60 s) shared by every screen ----------
const SEEN = "mg:pa:seen", NOTIFIED = "mg:pa:notified", OPTIN = "mg:pa:optin";
let state: { feed: Feed | null; err: string | null; unread: number } = { feed: null, err: null, unread: 0 };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const ls = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lset = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };
let timer: ReturnType<typeof setInterval> | null = null; let onNew: ((a: Advisory[]) => void) | null = null;
function unreadOf(f: Feed | null) { const seen = ls(SEEN) || ""; return f ? f.advisories.filter((a) => a.notified_at && a.notified_at > seen).length : 0; }
export async function refreshProactive() {
  try {
    const since = ls(NOTIFIED);
    const f = await j<Feed>("/api/v2/proactive/feed" + (since ? "?since=" + encodeURIComponent(since) : ""));
    const fresh = since ? f.advisories.filter((a) => a.notified_at && a.notified_at > since) : [];
    if (!since && !ls(SEEN)) lset(SEEN, new Date(Date.now() - 6 * 3600_000).toISOString());
    const newest = f.advisories.map((a) => a.notified_at || "").sort().pop(); if (newest && (!since || newest > since)) lset(NOTIFIED, newest);
    state = { feed: f, err: null, unread: unreadOf(f) }; emit();
    if (fresh.length && onNew) onNew(fresh);
  } catch (e) { state = { ...state, err: e instanceof Error ? e.message : "Gagal memuat" }; emit(); }
}
export function startProactiveWatcher(cb: (a: Advisory[]) => void) {
  onNew = cb; if (timer) return; refreshProactive(); timer = setInterval(() => { if (document.visibilityState === "visible") refreshProactive(); }, 60_000);
}
export function markProactiveSeen() { lset(SEEN, new Date().toISOString()); state = { ...state, unread: 0 }; emit(); }
export function useProactive() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state); }

// ---------- notifications (browser Notification API + service worker) ----------
export type Perm = "granted" | "denied" | "default" | "unsupported";
export const permOf = (): Perm => (typeof window === "undefined" || !("Notification" in window) ? "unsupported" : (Notification.permission as Perm));
export const optedIn = () => ls(OPTIN) === "1" && permOf() === "granted";
export async function showProactiveNotification(a: Pick<Advisory, "id" | "severity_label" | "region_name" | "headline" | "preventive_action">, test = false) {
  const title = (test ? "Uji notifikasi · " : "") + "MitiGaze · " + a.severity_label + " " + a.region_name;
  const opts: NotificationOptions = { body: a.headline + (a.preventive_action ? "\n" + a.preventive_action.slice(0, 140) : ""), tag: "pa-" + a.id, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: "/alerts#pa-" + a.id } };
  try { const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined; if (reg) { await reg.showNotification(title, opts); return true; } } catch {}
  try { new Notification(title, opts); return true; } catch { return false; }
}

export const sevLabel = (s: Sev) => ({ pantau: "Pantau", waspada: "Waspada", siaga: "Siaga", bahaya: "Bahaya" })[s];
export function SevTag({ s, className = "" }: { s: Sev; className?: string }) {
  return <span className={"inline-flex items-center gap-1.5 text-[13px] font-medium " + SEV_TXT[s] + " " + className}><span aria-hidden className={"size-2 rounded-full " + SEV_DOT[s]} />{sevLabel(s)}</span>;
}

/** Short, complete captions (never truncated): the full stage detail stays in the tooltip and the staff run log. */
function caption(s: Stage, r: Run | null) {
  switch (s.stage) {
    case "deteksi": return "sinyal dari " + (r?.regions_scanned ?? "—") + " wilayah";
    case "telusuri": return "dicek ke satelit";
    case "validasi": return "lolos cek silang";
    case "notifikasi": return s.count === 1 ? "notifikasi baru" : "notifikasi baru";
    default: return s.label.toLowerCase();
  }
}
export function Heartbeat({ feed }: { feed: Feed; compact?: boolean }) {
  const e = feed.engine, r = feed.latest_run;
  const stages = r?.pipeline_trace.filter((s) => s.stage !== "galat") || [];
  return (
    <div data-testid="proactive-heartbeat">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
        <span className="inline-flex items-center gap-2 font-medium"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-ok" /></span>Pemindaian otomatis tiap 15 menit · Data langsung</span>
        <span className="inline-flex items-center gap-1.5 text-muted"><Clock className="size-3.5" />terakhir <span className="tabular-nums text-ink">{wib(e.last_run_at, false)}</span> · berikutnya <span className="tabular-nums text-ink">{wib(e.next_run_at, false)}</span></span>
      </div>
      <ol className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line ring-1 ring-line md:grid-cols-4" aria-label="Pipeline AI proaktif" data-testid="proactive-pipeline">
        {stages.map((s, i) => (
          <li key={s.stage} className="min-w-0 bg-surface px-4 py-3.5" title={s.detail} data-testid="pipeline-stage">
            <p className="flex items-center gap-2 text-[13px] font-medium text-muted"><span className="inline-flex size-5 items-center justify-center rounded-full bg-raised text-[11px] tabular-nums text-ink">{i + 1}</span>{s.label}</p>
            <p className="mt-1.5 text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums">{s.count}</p>
            <p className="mt-1 whitespace-nowrap text-[13px] text-muted" data-testid="pipeline-caption">{caption(s, r)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function NotifyControl() {
  const [perm, setPerm] = useState<Perm>("default"); const [on, setOn] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setPerm(permOf()); setOn(optedIn()); }, []);
  const enable = async () => {
    setBusy(true);
    try {
      if (permOf() === "unsupported") { lset(OPTIN, "1"); setOn(true); setMsg("Browser ini tidak mendukung notifikasi sistem. Deteksi baru tetap muncul sebagai banner di aplikasi."); return; }
      const p = (await Notification.requestPermission()) as Perm; setPerm(p);
      if (p === "granted") { lset(OPTIN, "1"); setOn(true); setMsg("Notifikasi aktif. Anda diberi tahu saat ada deteksi baru atau eskalasi."); }
      else setMsg(p === "denied" ? "Izin ditolak di browser. Deteksi baru tetap tampil sebagai banner; ubah izin di pengaturan situs untuk notifikasi sistem." : "Izin belum diberikan.");
    } finally { setBusy(false); }
  };
  const off = () => { lset(OPTIN, "0"); setOn(false); setMsg("Notifikasi sistem dimatikan. Banner di aplikasi tetap aktif."); };
  const test = async () => { const f = state.feed?.advisories[0]; const ok = await showProactiveNotification(f || { id: "uji", severity_label: "Pantau", region_name: "MitiGaze", headline: "Ini notifikasi uji dari mesin AI proaktif.", preventive_action: "" }, true); setMsg(ok ? "Notifikasi uji terkirim " + wib(new Date().toISOString(), false) + "." : "Gagal menampilkan notifikasi di browser ini."); };
  const active = on && perm === "granted";
  return (
    <div data-testid="proactive-notify">
      <div className="flex min-h-14 items-center gap-2 rounded-xl bg-raised py-1.5 pl-3.5 pr-1.5" data-testid="notify-bar">
        {active ? <BellRing className="size-[18px] shrink-0 text-ok-ink" /> : <BellOff className="size-[18px] shrink-0 text-muted" />}
        <p className="min-w-0 flex-1 text-[14px] leading-snug"><span className="font-medium">{active ? "Notifikasi aktif" : "Peringatan dini ke perangkat ini"}</span><span className="block text-[12px] text-muted max-[379px]:hidden">{active ? "deteksi baru & eskalasi" : "satu ketuk, bisa dimatikan"}</span></p>
        {active ? <>
          <button onClick={test} className="motion press inline-flex h-11 shrink-0 items-center rounded-lg bg-surface px-3 text-[14px] font-medium shadow-[0_1px_2px_rgba(15,23,42,.10)]" data-testid="notify-test">Kirim uji</button>
          <button onClick={off} className="motion inline-flex h-11 shrink-0 items-center rounded-lg px-2.5 text-[14px] text-muted hover:text-ink">Matikan</button>
        </> : <button onClick={enable} disabled={busy} className={btnPri + " shrink-0 px-3.5"} data-testid="notify-enable">{busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}Aktifkan</button>}
      </div>
      {msg && <p className="mt-1.5 px-1 text-[13px] text-muted" role="status">{msg}</p>}
    </div>
  );
}

/** Advisories created before v3.2 carry verbose GloFAS prose and the old over-sensitive river trigger: apply the v3.2 rule + crisp line on read. */
function crispRecs(recs: StructRec[]): StructRec[] {
  return recs.flatMap((r) => {
    if (!/2× median/.test(r.evidence)) return [r];
    const pk = r.evidence.match(/puncak 7 hari ([\d.]+) m³\/s \(P(\d+)/), p90 = r.evidence.match(/(\d+) hari > P90 dalam 90/);
    const pct = pk ? +pk[2] : 0, d90 = p90 ? +p90[1] : 0;
    if (r.key === "river" && pct < 85 && d90 < 12) return [];
    if (r.key === "retention" && d90 < 12) return [];
    return [{ ...r, evidence: pct >= 85 && pk ? "Debit puncak " + pk[1] + " m³/s (P" + pct + ")" : "Debit di atas P90 " + d90 + " hari dalam 90 hari" }];
  }).map((r) => ({ ...r, evidence: r.evidence.replace(/^DEM (\d+) m dpl; /, "elevasi $1 m · ").replace(/hujan 3 hari terakhir/, "hujan 3 hari lalu") }));
}
const firstSentence = (t: string) => { const m = t.match(/^.*?[.!?](\s|$)/); return (m ? m[0] : t).trim(); };
function AdvRow({ a, onShow }: { a: Advisory; onShow?: (a: Advisory) => void }) {
  const [open, setOpen] = useState(false);
  const isNew = a.status === "baru" || a.status === "eskalasi";
  const mit = a.stage_summary?.telusuri?.mitigation; const recs = crispRecs(mit?.structural_recommendations ?? []);
  const signal = a.headline.includes(" — ") ? a.headline.split(" — ").slice(1).join(" — ") : a.headline;
  const action = firstSentence(a.preventive_action);
  return (
    <li id={"pa-" + a.id} className="card p-4 lg:p-5" data-testid="proactive-advisory">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[18px] font-semibold leading-snug tracking-[-0.02em]">{a.region_name}{isNew && <span className="ml-2 inline-flex h-5 items-center rounded bg-accent/10 px-1.5 align-middle text-[11px] font-medium text-accent">{a.status === "eskalasi" ? "Naik level" : "Baru"}</span>}</h3>
          <p className="mt-0.5 text-[14px] leading-snug text-muted">{signal.replace(/(\d)\.(\d)/g, "$1,$2")}</p>
        </div>
        <span className={"inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium tabular-nums " + SEV_PILL[a.severity]} data-testid="score-pill"><span aria-hidden className={"size-1.5 rounded-full " + SEV_DOT[a.severity]} />{a.confidence_score}/100 · {sevLabel(a.severity)}</span>
      </div>
      <p className="mt-3 text-[15px] leading-relaxed text-ink">{action}</p>
      {recs.length > 0 && (
        <div className="mt-3 rounded-lg bg-canvas px-3.5 py-3" data-testid="proactive-structural">
          <p className="flex items-baseline justify-between gap-2 text-[13px]"><span className="font-semibold text-ink">Mitigasi struktural</span>{mit?.elevation_m != null && <span className="tabular-nums text-subtle">elevasi {mit.elevation_m} m</span>}</p>
          <ul className="mt-2 space-y-2.5">{recs.slice(0, 3).map((r) => (
            <li key={r.key} data-testid="struct-rec"><p className="flex items-start justify-between gap-2 text-[14px] font-medium leading-snug">{r.title}{r.priority === "segera" && <span className="shrink-0 text-[12px] font-medium text-alert-ink">Segera</span>}</p>
              <p className="mt-0.5 text-[13px] leading-snug text-muted tabular-nums">{r.evidence.replace(/(\d)\.(\d)/g, "$1,$2")}</p></li>))}</ul>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
        <span className="inline-flex items-center gap-1.5"><CheckCircle2 className={"size-4 " + (/multi/i.test(a.corroboration) ? "text-ok-ink" : "text-subtle")} />{a.corroboration}</span>
        <span className="tabular-nums text-subtle">terdeteksi {wib(a.created_at, false)}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-5 border-t border-line pt-1">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex h-11 items-center gap-1 text-[14px] font-medium text-ink">Sumber & bukti data · {a.evidence_sources.length}<ChevronDown className={"size-4 transition-transform " + (open ? "rotate-180" : "")} /></button>
        {onShow && <button onClick={() => onShow(a)} className="inline-flex h-11 items-center gap-1.5 text-[14px] font-medium text-accent"><MapPin className="size-4" />Fokus di peta</button>}
      </div>
      {open && (
        <div className="appear" data-testid="proactive-evidence">
          {a.preventive_action !== action && <p className="mb-2 text-[14px] leading-relaxed text-muted">{a.preventive_action}</p>}
          <ul className="divide-y divide-line text-[13px]">
            {a.evidence_sources.map((e, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-2.5">
                <span className="min-w-0"><span className={"inline-flex items-center gap-1.5 " + (e.triggered ? "font-medium text-ink" : "text-muted")}><span aria-hidden className={"size-1.5 rounded-full " + (e.triggered ? "bg-accent" : "bg-line")} />{e.source}</span><span className="block text-muted">{e.metric}</span>
                  {e.url && <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 text-accent underline underline-offset-2">buka sumber<ExternalLink className="size-3" /></a>}</span>
                <span className="max-w-[55%] shrink-0 text-right"><span className="block tabular-nums text-ink">{e.value}</span><span className="block tabular-nums text-subtle">{e.observed_at ? wib(e.observed_at) : "—"}</span></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

export function ProactivePanel({ onShow }: { onShow?: (a: Advisory) => void }) {
  const { feed, err } = useProactive();
  useEffect(() => { refreshProactive(); markProactiveSeen(); }, []);
  return (
    <Sec label="Deteksi proaktif AI" id="proactive" aside={feed ? feed.advisories.length + " peringatan dini aktif" : undefined}>
      <p className="mt-2.5 max-w-[62ch] text-[15px] leading-relaxed text-muted">AI membaca satelit, hujan, debit sungai, gempa, dan laporan lapangan sebelum kejadian, mengecek silang antarsumber, lalu memberi tahu Anda. Setiap angka menyebut sumber dan waktunya.</p>
      {err && !feed ? <p className="mt-3 text-[14px] text-muted">{err} <button onClick={refreshProactive} className="h-11 font-medium text-ink underline underline-offset-4">Coba lagi</button></p>
        : !feed ? <div className="mt-3 space-y-2"><div className="skel h-5 w-64" /><div className="skel h-16" /><div className="skel h-20" /></div>
        : <>
          <div className="mt-3"><Heartbeat feed={feed} /></div>
          <div className="mt-3"><NotifyControl /></div>
          {feed.advisories.length === 0 ? <p className="mt-3 text-[14px] text-muted">Tidak ada sinyal dini di atas ambang pada pemindaian terakhir.</p>
            : <ul className="mt-4 space-y-3">{feed.advisories.slice(0, 12).map((a) => <AdvRow key={a.id} a={a} onShow={onShow} />)}</ul>}
          <p className="mt-3 text-[12px] leading-relaxed text-subtle">{feed.method.replace(/\s*\(Durable Object alarm\)/, "")} Bukan pengganti peringatan resmi BMKG/BNPB/BPBD.</p>
        </>}
    </Sec>
  );
}

export function ProactiveChip() {
  const { feed, unread } = useProactive();
  if (!feed) return null; const top = feed.advisories[0];
  return (
    <Link href={top ? "/alerts#pa-" + top.id : "/alerts#proactive"} data-testid="proactive-chip" className="float pointer-events-auto flex min-h-11 max-w-full items-center gap-2 rounded-lg bg-surface px-3 py-1.5 text-[12px] text-ink">
      <span className="relative flex size-2 shrink-0"><span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-ok" /></span>
      <span className="min-w-0 truncate"><span className="font-medium">AI proaktif</span> · {top ? <><span className={SEV_TXT[top.severity]}>{top.severity_label}</span> {top.region_name}{feed.advisories.length > 1 ? " +" + (feed.advisories.length - 1) : ""}</> : "tidak ada sinyal"} · <span className="font-mono text-muted">{wib(feed.engine.last_run_at, false)}</span></span>
      {unread > 0 && <span className="ml-auto shrink-0 rounded-full bg-accent px-1.5 font-mono text-[10px] text-accent-ink">{unread}</span>}
    </Link>
  );
}

export function ProactiveRunLog({ canRun }: { canRun: boolean }) {
  const { feed } = useProactive(); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { refreshProactive(); }, []);
  const runNow = useCallback(async () => { setBusy(true); setMsg(null);
    try { const r = await j<{ ok: boolean; regions_scanned: number; anomalies_detected: number; validated_count: number; notifications_emitted: number; ms: number }>("/api/v2/proactive/run", { method: "POST" });
      setMsg("Selesai " + wib(new Date().toISOString(), false) + " · " + r.regions_scanned + " area dipindai · " + r.anomalies_detected + " anomali · " + r.validated_count + " tervalidasi · " + r.notifications_emitted + " notifikasi · " + (r.ms / 1000).toFixed(1) + " dtk"); await refreshProactive(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Gagal"); } finally { setBusy(false); } }, []);
  return (
    <Sec label="Log pemindaian AI proaktif" id="proactive-runs" aside={feed ? "berikutnya " + wib(feed.engine.next_run_at, false) : undefined}>
      {canRun && <div className="mt-3"><button onClick={runNow} disabled={busy} className={btnPri} data-testid="proactive-run">{busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}Jalankan Pemindaian AI Sekarang</button>{msg && <p className="mt-2 text-[12px] text-muted" role="status">{msg}</p>}</div>}
      {!feed ? <div className="skel mt-3 h-24" /> : (
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[420px] text-[13px] tabular-nums"><thead><tr className="text-left text-[12px] text-subtle"><th className="py-1.5 font-normal">Waktu</th><th className="font-normal">Pemicu</th><th className="text-right font-normal">Area</th><th className="text-right font-normal">Deteksi</th><th className="text-right font-normal">Valid</th><th className="text-right font-normal">Notif</th></tr></thead>
          <tbody className="divide-y divide-line">{feed.runs.map((r) => (
            <tr key={r.id} title={r.pipeline_trace.map((s) => s.label + ": " + s.detail).join("\n")}><td className="py-2 font-mono">{wib(r.started_at, false)}</td><td className="text-muted">{r.trigger_type.replace("manual:", "manual · ")}{r.status !== "ok" && <span className="text-danger"> galat</span>}</td>
              <td className="text-right font-mono tabular-nums">{r.regions_scanned}</td><td className="text-right font-mono tabular-nums">{r.anomalies_detected}</td><td className="text-right font-mono tabular-nums">{r.validated_count}</td><td className="text-right font-mono tabular-nums">{r.notifications_emitted}</td></tr>))}</tbody></table></div>
      )}
      {feed?.latest_run && <ol className="mt-3 space-y-1 border-l border-line pl-3 text-[12px]">{feed.latest_run.pipeline_trace.map((s) => <li key={s.stage}><span className="font-medium">{s.label}</span> <span className="text-muted">· {s.detail}</span>{s.ms != null && <span className="font-mono text-subtle"> · {s.ms} ms</span>}</li>)}</ol>}
    </Sec>
  );
}
export { ago };
