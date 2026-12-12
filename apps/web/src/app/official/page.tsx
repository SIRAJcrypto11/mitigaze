"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Loader2, Satellite, ChevronDown, Camera, LifeBuoy } from "lucide-react";
import { PhotoBadge, PhotoForensics, useReportPhoto } from "@/lib/photo";
import { visibleInterval } from "@/lib/cache";
import { useApp, RANK } from "@/lib/store";
import { Publish } from "@/components/PublishAlert";
import { ProactiveRunLog } from "@/lib/proactive";
import { SourceLink, SourceBadge } from "@/components/SourceLink";
import { src, type SourceKey } from "@/lib/sources";
import { j, wib, ago, PageHead, Sec, Level, AreaChips, CrossView, TYPE_LABEL, ROLE_LABEL, aidPill, btnPri, btnSec, type Rep, type Hazards, type Brief, type Cross } from "@/lib/v3";

interface Health { status: string; checks: { name: string; ok: boolean; latency_ms: number; detail?: unknown; error?: string }[]; time: string }
interface Audit { id: string; role: string; role_label: string; action: string; target: string; details: Record<string, unknown> | null; created_at: string; display_name: string | null }
interface Overview { users: Record<string, number>; reports: Record<string, number>; audit_total: number; audit_24h: number; ai: { mode: string; label: string } }
const CHECK: Record<string, string> = { d1: "Data store", geofence: "Geofence", bmkg: "BMKG gempa", cdse_stac: "Copernicus STAC", ai_layer: "AI layer", open_meteo: "Open-Meteo", glofas: "GloFAS", petabencana: "PetaBencana" };
const ACT: Record<string, string> = { "auth.login": "masuk", "report.create": "kirim laporan", "report.crosscheck": "cek satelit", "report.confirm": "konfirmasi lapangan", "report.verify": "verifikasi", "report.flag": "tandai", "report.reject": "tolak", "report.resolve": "selesaikan", "photo.flagged_synthetic": "foto ditandai AI/edit", "photo.needs_review": "foto perlu tinjauan", "aid.request": "minta bantuan", "alert.publish": "publikasi alert" };
const ST_TONE: Record<string, string> = { pending: "text-warn-ink", field_confirmed: "text-accent", verified: "text-ok-ink", flagged: "text-alert-ink", rejected: "text-danger", resolved: "text-muted" };

export default function OfficialPage() {
  const { role, userName } = useApp();
  if (RANK[role] < RANK.volunteer) return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Ruang operasi" title="Ruang operasi" sub="Untuk relawan, petugas BPBD, admin, dan owner. Masuk dulu dengan peran yang sesuai." />
      <Link href="/saya" data-tour="ops-gate" className={btnPri + " mt-6"}>Pilih peran di Profil</Link>
    </div>
  );
  return <Ops role={role} name={userName} />;
}

function Ops({ role, name }: { role: string; name: string | null }) {
  const off = RANK[role as keyof typeof RANK] >= RANK.official, adm = RANK[role as keyof typeof RANK] >= RANK.admin;
  const [reps, setReps] = useState<Rep[] | null>(null); const [counts, setCounts] = useState<Record<string, number>>({}); const [aidOpen, setAidOpen] = useState(0);
  const [hz, setHz] = useState<Hazards | null>(null); const [brief, setBrief] = useState<Brief | null>(null); const [health, setHealth] = useState<Health | null>(null);
  const [audit, setAudit] = useState<Audit[] | null>(null); const [ov, setOv] = useState<Overview | null>(null); const [err, setErr] = useState<string | null>(null);
  const loadReps = useCallback(() => j<{ items: Rep[]; counts: Record<string, number>; aid_open?: number }>("/api/v3/reports").then((d) => { setReps(d.items); setCounts(d.counts); setAidOpen(d.aid_open || 0); setErr(null); }).catch((e) => setErr(e.message)), []);
  const loadAudit = useCallback(() => { if (off) j<{ items: Audit[] }>("/api/v3/audit").then((d) => setAudit(d.items)).catch(() => undefined); }, [off]);
  const loadAll = useCallback((force?: boolean) => {
    const f = force === true; // v4.3: triage reports/audit are never cached; public feeds reuse the shared cache unless "Muat ulang" is pressed
    loadReps(); loadAudit();
    j<Hazards>("/api/v3/hazards", { force: f }).then(setHz).catch(() => undefined); j<Brief>("/api/v3/briefing", { force: f }).then(setBrief).catch(() => undefined);
    j<Health>("/health/deep", { force: f }).then(setHealth).catch(() => undefined);
    if (adm) j<Overview>("/api/v3/admin/overview").then(setOv).catch(() => undefined);
  }, [loadReps, loadAudit, adm]);
  useEffect(() => { loadAll(); return visibleInterval(() => loadAll(), 2 * 60_000); }, [loadAll]);
  const router = useRouter();
  const showArea = (a: { lat: number; lon: number }) => { localStorage.setItem("mg:pt", JSON.stringify({ lat: a.lat, lon: a.lon })); router.push("/"); };
  const open = (counts.pending || 0) + (counts.field_confirmed || 0) + (counts.flagged || 0);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-8 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker={"Ruang operasi · " + ROLE_LABEL[role]} title="Ruang operasi" sub={(name || ROLE_LABEL[role]) + ". Laporan warga, area aktif, kesehatan sumber data, dan jejak audit dalam satu layar."}
        aside={<div className="flex items-center gap-2"><Link href="/updates" className="h-11 px-2 text-[13px] leading-[44px] text-muted underline underline-offset-4">Pembaruan v4.3</Link><button onClick={() => loadAll(true)} className={btnSec} aria-label="Muat ulang"><RefreshCw className="size-4" />Muat ulang</button></div>} />
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-b border-line pb-5 sm:grid-cols-4 lg:grid-cols-6" data-testid="stats">
        <Tile k="Area Waspada+" v={hz ? hz.active.length : null} />
        <Tile k="Laporan terbuka" v={reps ? open : null} />
        <Tile k="Terverifikasi" v={reps ? (counts.verified || 0) + (counts.resolved || 0) : null} />
        <Tile k="PetaBencana 48 jam" v={hz ? hz.petabencana_48h : null} s={src("petabencana")} />
        <Tile k="Gempa 72 jam" v={hz ? hz.quakes_72h.length : null} s={src("inatews")} />
        <Tile k="Sumber sehat" v={health ? health.checks.filter((c) => c.ok).length + "/" + health.checks.length : null} />
      </dl>
      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-8">
          <Sec label="Briefing operasional AI" id="ai-briefing" aside={brief ? brief.mode + " · " + wib(brief.generated_at, false) : undefined}>
            {!brief ? <div className="skel mt-3 h-20" /> : (
              <div className="mt-3">
                <p className="text-[18px] font-semibold leading-snug tracking-[-0.02em]">{brief.headline}</p>
                <ul className="mt-2 space-y-1.5 text-[15px] leading-relaxed text-muted">{brief.focus.map((f) => <li key={f}>{f}</li>)}</ul>
                <p className="mt-4 text-[14px] font-semibold">Tindakan</p>
                <ol className="mt-1.5 space-y-1.5 text-[15px] leading-relaxed">{brief.actions.map((a, i) => <li key={a} className="flex gap-2.5"><span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-raised text-[11px] tabular-nums">{i + 1}</span>{a}</li>)}</ol>
                <p className="mt-2 text-[11px] text-subtle">Hanya dari data live (<SourceLink s={src("petabencana")} className="font-normal" />, <SourceLink s={src("open-meteo")} className="font-normal" />, <SourceLink s={src("glofas")} className="font-normal" />, <SourceLink s={src("inatews")} label="BMKG" className="font-normal" />). Tanpa data pribadi.</p>
              </div>
            )}
          </Sec>
          <ProactiveRunLog canRun={off} />
          <Sec label={"Triase laporan warga" + (reps ? " · " + reps.length : "")} id="triage" tour="ops-triage" aside={(aidOpen ? aidOpen + " butuh bantuan · " : "") + open + " terbuka"}>
            {err ? <p className="mt-3 text-[14px] text-danger">{err}</p> : !reps ? <div className="mt-3 space-y-2"><div className="skel h-14" /><div className="skel h-14" /></div>
              : reps.length === 0 ? <p className="mt-3 text-[14px] text-muted">Belum ada laporan.</p>
              : <ul className="mt-1 divide-y divide-line" data-testid="triage-list">{reps.map((r) => <RepRow key={r.id} r={r} role={role} onDone={() => { loadReps(); loadAudit(); }} />)}</ul>}
          </Sec>
          <Sec label="Area aktif · Indonesia" id="national-monitor" tour="ops-monitor" aside={hz ? ago(hz.generated_at) : undefined}>
            {!hz ? <div className="skel mt-3 h-24" /> : hz.active.length === 0 ? <p className="mt-3 text-[15px] text-muted">Tidak ada area Waspada ke atas saat ini.</p> : <ul className="mt-1 divide-y divide-line">{hz.active.slice(0, 10).map((a) => (
              <li key={a.key}><button onClick={() => showArea(a)} data-testid="ops-area-row" className="motion -mx-2 flex w-[calc(100%+16px)] items-start justify-between gap-3 rounded-lg px-2 py-3 text-left hover:bg-raised/70">
                <span className="min-w-0"><span className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.01em]">{a.name}</span><AreaChips a={a} /></span>
                <span className="shrink-0 text-right"><Level l={a.level} /><span className="block text-[13px] tabular-nums text-subtle">{a.score}/100</span></span></button></li>))}</ul>}
          </Sec>
        </div>
        <div className="space-y-8">
          <Sec label="Sistem hidup · sumber data" id="health-panel" tour="ops-ai" aside={health ? (health.status === "ok" ? "semua normal" : health.status) : undefined}>
            {!health ? <div className="skel mt-3 h-40" /> : <table className="mt-1 w-full text-[13px]"><tbody className="divide-y divide-line">{health.checks.map((c) => (
              <tr key={c.name}><td className="py-2"><span className="inline-flex items-center gap-2"><span className={"size-2 rounded-full " + (c.ok ? "bg-ok" : "bg-danger")} />{CHECK_SRC[c.name] ? <SourceLink s={src(CHECK_SRC[c.name])} label={CHECK[c.name] || c.name} className="font-normal text-ink underline" testId="health-src" /> : (CHECK[c.name] || c.name)}</span></td><td className="max-w-[150px] truncate py-2 text-[12px] text-muted" title={String(c.detail ?? c.error ?? "")}>{c.ok ? String(c.detail ?? "ok").replace(/T(\d\d:\d\d).*$/, " $1 UTC") : c.error}</td><td className="py-2 text-right font-mono tabular-nums text-subtle">{c.latency_ms}ms</td></tr>))}</tbody></table>}
          </Sec>
          {adm && ov && (
            <Sec label={role === "owner" ? "Ringkasan owner" : "Ringkasan admin"} id="owner-overview">
              <dl className="mt-3 grid grid-cols-3 gap-3">{["citizen", "volunteer", "official", "admin", "owner"].map((k) => <div key={k}><dt className="text-[12px] text-muted">{ROLE_LABEL[k]}</dt><dd className="font-mono text-[18px] tabular-nums">{ov.users[k] || 0}</dd></div>)}
                <div><dt className="text-[12px] text-muted">Audit 24 jam</dt><dd className="font-mono text-[18px] tabular-nums">{ov.audit_24h}</dd></div></dl>
              <p className="mt-2 text-[12px] text-muted">Laporan: {Object.entries(ov.reports).map(([k, v]) => k + " " + v).join(" · ") || "0"} · AI {ov.ai.label}</p>
            </Sec>
          )}
          {off && (
            <Sec label="Jejak audit" id="audit-log" aside={audit ? audit.length + " terbaru" : undefined}>
              {!audit ? <div className="skel mt-3 h-24" /> : <ol className="mt-1 max-h-[420px] divide-y divide-line overflow-y-auto">{audit.slice(0, 40).map((a) => (
                <li key={a.id} className="py-2 text-[12px]"><p className="flex justify-between gap-2"><span><span className="font-medium text-ink">{a.role_label}</span> <span className="text-muted">{ACT[a.action] || a.action}</span></span><span className="shrink-0 font-mono text-subtle">{wib(a.created_at, false)}</span></p>
                  <p className="truncate font-mono text-[11px] text-subtle">{a.target?.slice(0, 8)}{a.details && "to" in a.details ? " → " + String(a.details.to) : ""}{a.details && "verdict" in a.details ? " · " + String(a.details.verdict) + " " + String(a.details.score) : ""}</p></li>))}</ol>}
            </Sec>
          )}
          {off && <Publish />}
        </div>
      </div>
    </div>
  );
}

function Tile({ k, v, s }: { k: string; v: number | string | null; s?: ReturnType<typeof src> }) { return <div><dt className="text-[13px] text-muted">{k}</dt><dd className="mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.02em] tabular-nums">{v === null ? <span className="skel inline-block h-6 w-10" /> : v}</dd>{s && <dd><SourceBadge s={s} /></dd>}</div>; }
const CHECK_SRC: Record<string, SourceKey> = { bmkg: "inatews", cdse_stac: "copernicus-cdse", open_meteo: "open-meteo", glofas: "glofas", petabencana: "petabencana" };

function RepRow({ r, role, onDone }: { r: Rep; role: string; onDone: () => void }) {
  const { toast } = useApp(); const rk = RANK[role as keyof typeof RANK];
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState<string | null>(null); const [cross, setCross] = useState<Cross | null>(r.crosscheck); const [tl, setTl] = useState<Rep["timeline"]>();
  useEffect(() => { if (open && !tl) j<Rep>("/api/v3/reports/" + r.id).then((d) => setTl(d.timeline)).catch(() => undefined); }, [open, tl, r.id]);
  const act = async (action: string) => { setBusy(action); try { const d = await j<Rep>("/api/v3/reports/" + r.id, { method: "PATCH", json: { action, note: "via ruang operasi" } }); setTl(d.timeline); toast("Laporan " + d.status_label.toLowerCase() + ". Tercatat di audit log."); onDone(); } catch (e) { toast(e instanceof Error ? e.message : "Gagal", "error"); } finally { setBusy(null); } };
  const recheck = async () => { setBusy("cross"); try { setCross(await j<Cross>("/api/v3/reports/" + r.id + "/crosscheck", { method: "POST" })); onDone(); } catch (e) { toast(e instanceof Error ? e.message : "Gagal", "error"); } finally { setBusy(null); } };
  const B = (a: string, label: string, pri = false) => <button key={a} onClick={() => act(a)} disabled={!!busy} data-action={a} className={(pri ? btnPri : btnSec) + " h-11 px-3"}>{busy === a && <Loader2 className="size-4 animate-spin" />}{label}</button>;
  const ph = useReportPhoto(r.photo_url, open && !!r.photo_url);
  const ago_ = wib(r.created_at, false); const aid = r.report_kind === "aid";
  return (
    <li data-report={r.id} data-testid="triage-row">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="motion -mx-2 flex w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-raised/60" data-testid="triage-toggle">
        <span className="min-w-0 flex-1">
          {aid && <span data-testid="aid-pill" className="mb-1 inline-flex h-7 items-center gap-1.5 rounded-md bg-danger/[0.07] px-2 text-[12px] font-semibold text-danger ring-1 ring-inset ring-danger/25"><LifeBuoy className="size-3.5" strokeWidth={2} />{aidPill(r.aid_category, r.people_count)}</span>}
          <span className="flex items-baseline gap-2 text-[15px] font-semibold tracking-[-0.01em]">{aid ? (r.description ? <span className="min-w-0 truncate">{r.description}</span> : "Permintaan bantuan darurat") : <>{TYPE_LABEL[r.type]}{r.depth_cm ? <span className="font-normal text-muted">· {r.depth_cm} cm</span> : null}</>}<span className="ml-auto shrink-0 text-[12px] font-normal tabular-nums text-subtle">{ago_}</span></span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className={"inline-flex h-7 items-center rounded-md bg-raised px-2 text-[12px] font-medium " + (ST_TONE[r.status] || "")}>{r.status_label}</span>
            {cross && <span className={"inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] tabular-nums " + (cross.verdict === "kuat" ? "bg-ok/10 text-ok-ink" : cross.verdict === "meragukan" ? "bg-danger/10 text-danger" : "bg-raised text-muted")} data-testid="sat-badge"><Satellite className="size-3.5" />{cross.score}</span>}
            {r.photo_auth_status ? <PhotoBadge status={r.photo_auth_status} score={r.photo_auth_score} compact /> : <span className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] text-subtle"><Camera className="size-3.5" />tanpa foto</span>}
            {!r.public_visible && <span className="inline-flex h-7 items-center rounded-md px-1.5 text-[12px] text-alert-ink">tidak publik</span>}
            <span className="font-mono text-[12px] text-subtle">{r.lat.toFixed(3)}, {r.lon.toFixed(3)}</span>
          </span>
        </span>
        <ChevronDown className={"size-4 shrink-0 text-muted transition-transform " + (open ? "rotate-180" : "")} />
      </button>
      {open && (
        <div className="appear mb-3 space-y-4 rounded-xl bg-canvas p-3.5 lg:p-4" data-testid="triage-detail">
          {aid && <dl className="grid grid-cols-2 gap-3 rounded-lg bg-danger/[0.05] px-3 py-2.5 ring-1 ring-inset ring-danger/20 sm:grid-cols-3" data-testid="aid-detail"><div><dt className="text-[12px] text-muted">Kebutuhan</dt><dd className="text-[15px] font-semibold text-danger">{r.aid_label || "Bantuan"}</dd></div><div><dt className="text-[12px] text-muted">Warga terdampak</dt><dd className="font-mono text-[15px] font-semibold tabular-nums">{r.people_count ? r.people_count + " orang" : "tidak disebut"}</dd></div><div className="col-span-2 sm:col-span-1"><dt className="text-[12px] text-muted">Lokasi</dt><dd className="font-mono text-[13px] tabular-nums">{r.lat.toFixed(4)}, {r.lon.toFixed(4)}</dd></div></dl>}
          <p className="text-[14px] leading-relaxed">{r.description || <span className="text-muted">Tanpa keterangan</span>}<span className="mt-0.5 block text-[12px] text-subtle">{wib(r.created_at)} · <span className="font-mono">{r.id.slice(0, 8)}</span>{r.reporter_role && r.reporter_role !== "public" ? " · oleh " + (ROLE_LABEL[r.reporter_role] || r.reporter_role) : " · warga anonim"}</span></p>
          {r.photo_url && (
            <section data-testid="triage-photo">
              <div className="flex items-center justify-between gap-2"><h4 className="text-[14px] font-semibold">Foto & keaslian</h4>{r.photo_auth_status && <PhotoBadge status={r.photo_auth_status} score={r.photo_auth_score} />}</div>
              {ph.src ? <img src={ph.src} alt="Foto laporan warga" className="mt-2 max-h-72 w-full rounded-lg bg-ink/90 object-contain" /> : ph.err ? <p className="mt-2 text-[13px] text-muted">Foto tidak bisa dimuat.</p> : <div className="skel mt-2 h-48 w-full" />}
              {r.photo_auth_signals && <div className="mt-3"><PhotoForensics s={r.photo_auth_signals} /></div>}
            </section>
          )}
          <section><h4 className="mb-1.5 text-[14px] font-semibold">Cek silang satelit & data</h4>{cross ? <CrossView c={cross} /> : <p className="text-[13px] text-muted">Belum dicek.</p>}
            <p className="mt-2 flex flex-wrap items-center gap-x-4 text-[13px]" data-testid="report-sources"><span className="text-[12px] text-muted">Sumber asli:</span>{(["copernicus-browser", "rainviewer", "osm", "inatews", "petabencana"] as SourceKey[]).map((k) => <SourceLink key={k} s={src(k, { lat: r.lat, lon: r.lon })} className="min-h-9" />)}</p></section>
          <div className="flex flex-wrap gap-2">
            <button onClick={recheck} disabled={!!busy} className={btnSec + " h-11 px-3"} data-action="crosscheck">{busy === "cross" ? <Loader2 className="size-4 animate-spin" /> : <Satellite className="size-4" />}Cek ulang satelit</button>
            {rk >= RANK.volunteer && r.status === "pending" && B("confirm", "Konfirmasi lapangan", rk === RANK.volunteer)}
            {rk >= RANK.official && !["verified", "resolved", "rejected"].includes(r.status) && B("verify", "Verifikasi", true)}
            {rk >= RANK.official && !["flagged", "resolved", "rejected"].includes(r.status) && B("flag", "Tandai")}
            {rk >= RANK.official && !["rejected", "resolved"].includes(r.status) && B("reject", "Tolak")}
            {rk >= RANK.admin && r.status !== "resolved" && B("resolve", "Selesaikan")}
          </div>
          {tl && <section><h4 className="mb-1.5 text-[14px] font-semibold">Linimasa audit</h4><ol className="space-y-1 border-l border-line pl-3 text-[12px]">{tl.map((e, i) => <li key={i}><span className="font-medium">{e.to_label}</span> <span className="text-muted">· {e.actor_label}{e.note ? " · " + e.note : ""}</span> <span className="font-mono text-subtle">{wib(e.created_at, false)}</span></li>)}</ol></section>}
        </div>
      )}
    </li>
  );
}
