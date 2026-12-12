"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, Loader2, BellRing, Play, MapPin } from "lucide-react";
import { j, wib, ago, Sec, btnPri, btnSec } from "./v3";

export type Sev = "pantau" | "waspada" | "siaga" | "bahaya";
export const SEV_DOT: Record<Sev, string> = { pantau: "bg-subtle", waspada: "bg-warn", siaga: "bg-alert", bahaya: "bg-danger" };
export const SEV_TXT: Record<Sev, string> = { pantau: "text-muted", waspada: "text-warn-ink", siaga: "text-alert-ink", bahaya: "text-danger" };
export const SEV_RULE: Record<Sev, string> = { pantau: "border-line", waspada: "border-warn", siaga: "border-alert", bahaya: "border-danger" };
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

export function Heartbeat({ feed, compact = false }: { feed: Feed; compact?: boolean }) {
  const e = feed.engine, r = feed.latest_run;
  const stages = r?.pipeline_trace.filter((s) => s.stage !== "galat") || [];
  return (
    <div data-testid="proactive-heartbeat">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
        <span className="inline-flex items-center gap-2 font-medium"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-ok" /></span>Aktif rutin tiap 15 mnt</span>
        <span className="text-muted">Pindai terakhir <span className="font-mono text-ink">{wib(e.last_run_at, false)}</span></span>
        <span className="text-muted">Berikutnya <span className="font-mono text-ink">{wib(e.next_run_at, false)}</span></span>
        {!compact && <span className="text-subtle">{e.scheduler} · {e.engine_mode}</span>}
      </div>
      <ol className="mt-3 grid grid-cols-4 border-y border-line" aria-label="Pipeline AI proaktif" data-testid="proactive-pipeline">
        {stages.map((s, i) => (
          <li key={s.stage} className={"min-w-0 py-2.5 " + (i ? "border-l border-line pl-3" : "pr-2")} title={s.detail}>
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-subtle">{String(i + 1).padStart(2, "0")} {s.label}</p>
            <p className="font-mono text-[22px] font-medium leading-tight tabular-nums">{s.count}</p>
            {!compact && <p className="mt-0.5 line-clamp-3 text-[11px] leading-snug text-muted">{s.detail}</p>}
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
      if (p === "granted") { lset(OPTIN, "1"); setOn(true); setMsg("Notifikasi proaktif aktif. Anda diberi tahu saat ada deteksi baru atau eskalasi."); }
      else setMsg(p === "denied" ? "Izin ditolak di browser. Deteksi baru tetap tampil sebagai banner di aplikasi; ubah izin di pengaturan situs untuk notifikasi sistem." : "Izin belum diberikan.");
    } finally { setBusy(false); }
  };
  const off = () => { lset(OPTIN, "0"); setOn(false); setMsg("Notifikasi sistem dimatikan. Banner di aplikasi tetap aktif."); };
  const test = async () => { const f = state.feed?.advisories[0]; const ok = await showProactiveNotification(f || { id: "uji", severity_label: "Pantau", region_name: "MitiGaze", headline: "Ini notifikasi uji dari mesin AI proaktif.", preventive_action: "" }, true); setMsg(ok ? "Notifikasi uji terkirim " + wib(new Date().toISOString(), false) + "." : "Gagal menampilkan notifikasi di browser ini."); };
  return (
    <div data-testid="proactive-notify" className="flex flex-wrap items-center gap-2">
      {on && perm === "granted" ? <>
        <span className="inline-flex h-11 items-center gap-2 text-[14px] font-medium text-ok-ink"><BellRing className="size-4" />Notifikasi proaktif aktif</span>
        <button onClick={test} className={btnSec + " px-3"} data-testid="notify-test">Kirim uji notifikasi</button>
        <button onClick={off} className="h-11 px-2 text-[13px] text-muted underline underline-offset-4">Matikan</button>
      </> : <button onClick={enable} disabled={busy} className={btnPri} data-testid="notify-enable">{busy ? <Loader2 className="size-4 animate-spin" /> : <BellRing className="size-4" />}Aktifkan Notifikasi Proaktif</button>}
      {msg && <p className="w-full text-[12px] text-muted" role="status">{msg}</p>}
    </div>
  );
}

function AdvRow({ a, onShow }: { a: Advisory; onShow?: (a: Advisory) => void }) {
  const [open, setOpen] = useState(false);
  const isNew = a.status === "baru" || a.status === "eskalasi";
  return (
    <li id={"pa-" + a.id} className={"border-l-[3px] py-3 pl-3 " + SEV_RULE[a.severity]} data-testid="proactive-advisory">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-snug">{a.region_name}<span className="font-normal text-muted">{a.province ? ", " + a.province : ""}</span>{isNew && <span className="ml-2 align-middle font-mono text-[10px] uppercase tracking-[0.08em] text-accent">{a.status}</span>}</p>
          <p className="mt-0.5 text-[13px] leading-snug">{a.headline}</p>
        </div>
        <div className="shrink-0 text-right"><SevTag s={a.severity} /><p className="font-mono text-[12px] tabular-nums text-subtle">{a.confidence_score}/100</p></div>
      </div>
      <p className="mt-1.5 text-[13px] text-muted">{a.preventive_action}</p>
      {(a.stage_summary?.telusuri?.mitigation?.structural_recommendations?.length ?? 0) > 0 && (
        <div className="mt-2 text-[12px]" data-testid="proactive-structural"><p className="font-mono text-[10px] uppercase tracking-[0.08em] text-subtle">Mitigasi struktural · DEM {a.stage_summary!.telusuri!.mitigation!.elevation_m ?? "—"} m</p>
          <ul className="mt-0.5 space-y-0.5">{a.stage_summary!.telusuri!.mitigation!.structural_recommendations.slice(0, 3).map((r) => <li key={r.key}><span className="font-medium text-ink">{r.title}</span> <span className="text-subtle">— {r.evidence}</span></li>)}</ul></div>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[12px] text-subtle"><span>{a.corroboration}</span><span className="font-mono">terdeteksi {wib(a.created_at, false)} · diperbarui {wib(a.updated_at, false)}</span></div>
      <div className="mt-1 flex flex-wrap gap-x-4">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex h-11 items-center gap-1 text-[13px] font-medium text-ink">Sumber & bukti data · {a.evidence_sources.length}<ChevronDown className={"size-4 transition-transform " + (open ? "rotate-180" : "")} /></button>
        {onShow && <button onClick={() => onShow(a)} className="inline-flex h-11 items-center gap-1 text-[13px] font-medium text-accent"><MapPin className="size-4" />Fokus di peta</button>}
      </div>
      {open && (
        <table className="appear mt-1 w-full text-[12px]" data-testid="proactive-evidence"><tbody className="divide-y divide-line">
          {a.evidence_sources.map((e, i) => (
            <tr key={i} className="align-top"><td className="w-4 py-2"><span aria-hidden className={"mt-1 block size-1.5 rounded-full " + (e.triggered ? "bg-accent" : "bg-line")} /></td>
              <td className="py-2 pr-2"><span className={e.triggered ? "font-medium text-ink" : "text-muted"}>{e.source}</span><span className="block text-muted">{e.metric}</span></td>
              <td className="py-2 text-right"><span className="block font-mono tabular-nums text-ink">{e.value}</span><span className="block font-mono text-subtle">{e.observed_at ? wib(e.observed_at) : "—"}</span>
                {e.url && <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 text-accent underline underline-offset-2">buka sumber<ExternalLink className="size-3" /></a>}</td></tr>
          ))}
        </tbody></table>
      )}
    </li>
  );
}

export function ProactivePanel({ onShow }: { onShow?: (a: Advisory) => void }) {
  const { feed, err } = useProactive();
  useEffect(() => { refreshProactive(); markProactiveSeen(); }, []);
  return (
    <Sec label="Deteksi proaktif AI" id="proactive" aside={feed ? feed.advisories.length + " peringatan dini aktif" : undefined}>
      <p className="mt-2 max-w-2xl text-[13px] text-muted">Mesin berjalan sendiri tiap 15 menit: mendeteksi sinyal dari satelit, hujan, debit sungai, gempa, dan laporan lapangan, menelusuri lintasan Sentinel, memvalidasi silang antarsumber, lalu memberi tahu Anda. Setiap angka menyebut sumber dan waktunya.</p>
      {err && !feed ? <p className="mt-3 text-[14px] text-muted">{err} <button onClick={refreshProactive} className="h-11 font-medium text-ink underline underline-offset-4">Coba lagi</button></p>
        : !feed ? <div className="mt-3 space-y-2"><div className="skel h-5 w-64" /><div className="skel h-16" /><div className="skel h-20" /></div>
        : <>
          <div className="mt-3"><Heartbeat feed={feed} /></div>
          <div className="mt-3"><NotifyControl /></div>
          {feed.advisories.length === 0 ? <p className="mt-3 text-[14px] text-muted">Tidak ada sinyal dini di atas ambang pada pemindaian terakhir.</p>
            : <ul className="mt-2 divide-y divide-line">{feed.advisories.slice(0, 12).map((a) => <AdvRow key={a.id} a={a} onShow={onShow} />)}</ul>}
          <p className="mt-2 text-[11px] text-subtle">{feed.method} Bukan pengganti peringatan resmi BMKG/BNPB/BPBD.</p>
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
    <Sec label="Mesin AI proaktif · log pemindaian" id="proactive-runs" aside={feed ? "berikutnya " + wib(feed.engine.next_run_at, false) : undefined}>
      {canRun && <div className="mt-3"><button onClick={runNow} disabled={busy} className={btnPri} data-testid="proactive-run">{busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}Jalankan Pemindaian AI Sekarang</button>{msg && <p className="mt-2 text-[12px] text-muted" role="status">{msg}</p>}</div>}
      {!feed ? <div className="skel mt-3 h-24" /> : (
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[420px] text-[12px]"><thead><tr className="text-left font-mono text-[10px] uppercase tracking-[0.08em] text-subtle"><th className="py-1.5 font-normal">Waktu</th><th className="font-normal">Pemicu</th><th className="text-right font-normal">Area</th><th className="text-right font-normal">Deteksi</th><th className="text-right font-normal">Valid</th><th className="text-right font-normal">Notif</th></tr></thead>
          <tbody className="divide-y divide-line">{feed.runs.map((r) => (
            <tr key={r.id} title={r.pipeline_trace.map((s) => s.label + ": " + s.detail).join("\n")}><td className="py-2 font-mono">{wib(r.started_at, false)}</td><td className="text-muted">{r.trigger_type.replace("manual:", "manual · ")}{r.status !== "ok" && <span className="text-danger"> galat</span>}</td>
              <td className="text-right font-mono tabular-nums">{r.regions_scanned}</td><td className="text-right font-mono tabular-nums">{r.anomalies_detected}</td><td className="text-right font-mono tabular-nums">{r.validated_count}</td><td className="text-right font-mono tabular-nums">{r.notifications_emitted}</td></tr>))}</tbody></table></div>
      )}
      {feed?.latest_run && <ol className="mt-3 space-y-1 border-l border-line pl-3 text-[12px]">{feed.latest_run.pipeline_trace.map((s) => <li key={s.stage}><span className="font-medium">{s.label}</span> <span className="text-muted">· {s.detail}</span>{s.ms != null && <span className="font-mono text-subtle"> · {s.ms} ms</span>}</li>)}</ol>}
    </Sec>
  );
}
export { ago };
