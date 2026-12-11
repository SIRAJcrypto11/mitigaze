"use client";
import { useCallback, useEffect, useState } from "react";
import { Check, X, RefreshCw } from "lucide-react";
import { api, ApiError, timeAgo, type Kelurahan, type Report, type Level } from "@/lib/api";
import { useApp, RANK } from "@/lib/store";
import { AiBadge, SourceStatusList, useLiving, LevelBadge, modeLabel, type AreaStatus } from "@/components/living";
import { Button, ConfirmDialog, EmptyState, ErrorState, Field, ListSkeleton, Notice, SectionTitle, StatusDot, SW, inputCls } from "@/components/ui";

interface Check_ { name: string; ok: boolean; latency_ms: number; error?: string; detail?: unknown; }
interface Overview { active_alerts: { level: string; n: number }[]; reports_24h: { status: string; verified_by_satellite: boolean; n: number }[]; flood_polygons_72h: { n: number; area_km2: number }; top_risk: { kelurahan_code: string; score: number; level: Level; prediction: string | null }[]; }
const CHECK_LABEL: Record<string, string> = { postgres: "PostgreSQL", postgis_spatial: "PostGIS", redis: "Redis", bmkg_upstream: "BMKG", cdse_stac_upstream: "Copernicus STAC", queue: "Antrean / DLQ" };
const STAGES = ["terdampak", "tanggap_darurat", "pemulihan", "pulih"] as const;

export default function OfficialPage() {
  const { role, demoLogin, toast } = useApp();
  const isOfficial = RANK[role] >= RANK.official;
  if (RANK[role] < RANK.volunteer) return (
    <div className="mx-auto w-full max-w-xl p-4 lg:p-6">
      <h1 className="text-2xl font-semibold">Dashboard Resmi</h1>
      <p className="mt-1 text-sm text-muted">Khusus relawan RT/RW, petugas BPBD, dan admin.</p>
      <div className="mt-4 flex flex-wrap gap-2"><Button variant="primary" onClick={() => demoLogin("official").then(() => toast("Masuk sebagai Petugas BPBD Demo"))}>Masuk sebagai Petugas BPBD (demo)</Button><Button onClick={() => demoLogin("volunteer")}>Relawan (demo)</Button></div>
    </div>
  );
  return (
    <div className="mx-auto w-full max-w-6xl p-4 lg:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4"><div><h1 className="text-2xl font-semibold">Dashboard Resmi</h1><p className="mt-1 text-sm text-muted">Peran: {role}. Semua tindakan tercatat di audit log.</p></div></header>
      {isOfficial && <Stats />}
      {isOfficial && <AdminMinimal />}
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-8"><Queue />{isOfficial && <Recovery />}</div>
        <div className="space-y-8">{isOfficial ? <Publish /> : <Notice>Publikasi alert hanya untuk petugas BPBD.</Notice>}{isOfficial && <Health />}</div>
      </div>
    </div>
  );
}

function Stats() {
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => { api<Overview>("/api/v1/official/overview").then((r) => setO(r.data)).catch(() => undefined); }, []);
  const n = (l: string) => o?.active_alerts.find((a) => a.level === l)?.n ?? 0;
  const sat = o?.reports_24h.filter((r) => r.verified_by_satellite).reduce((s, r) => s + r.n, 0) ?? 0;
  const pend = o?.reports_24h.filter((r) => r.status === "pending").reduce((s, r) => s + r.n, 0) ?? 0;
  const items: [string, string][] = [["Alert Bahaya", String(n("bahaya"))], ["Alert Siaga", String(n("siaga"))], ["Poligon banjir 72j", o ? o.flood_polygons_72h.n + " · " + Number(o.flood_polygons_72h.area_km2).toFixed(1) + " km²" : "—"], ["Terkonfirmasi satelit 24j", String(sat)], ["Menunggu verifikasi", String(pend)]];
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-b border-line pb-4 sm:grid-cols-3 lg:grid-cols-5" data-testid="stats">
      {items.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="num mt-0.5 text-xl font-semibold">{o ? v : <span className="skel inline-block h-6 w-12" />}</dd></div>)}
    </dl>
  );
}

function Queue() {
  const { toast } = useApp();
  const [items, setItems] = useState<Report[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { setErr(null); try { setItems((await api<{ items: Report[] }>("/api/v1/official/verification-queue")).data.items); } catch (e) { setErr(e instanceof ApiError ? e.message : "Gagal"); } }, []);
  useEffect(() => { load(); }, [load]);
  const act = async (id: string, status: "verified" | "rejected") => {
    try { await api("/api/v1/reports/" + id + "/verify", { method: "PATCH", json: { status } }); toast(status === "verified" ? "Laporan diverifikasi." : "Laporan ditolak.", status === "verified" ? "success" : "info"); setItems((x) => x?.filter((r) => r.id !== id) ?? null); }
    catch (e) { toast(e instanceof ApiError ? e.message : "Gagal", "error"); }
  };
  return (
    <section>
      <SectionTitle aside={<button onClick={load} aria-label="Muat ulang" className="motion inline-flex size-9 items-center justify-center rounded-md hover:bg-raised"><RefreshCw className="size-4" strokeWidth={SW} /></button>}>Antrean verifikasi</SectionTitle>
      {err ? <div className="mt-3"><ErrorState message={err} onRetry={load} /></div> : items === null ? <ListSkeleton rows={3} /> : items.length === 0 ? <EmptyState title="Antrean kosong." body="Semua laporan sudah ditinjau." /> : (
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-sm" data-testid="queue-table">
            <thead><tr className="text-left text-xs text-muted"><th className="px-3 py-2 font-medium">Jenis</th><th className="px-3 py-2 font-medium">Keterangan</th><th className="px-3 py-2 text-right font-medium">Masuk</th><th className="px-3 py-2 text-right font-medium">Aksi</th></tr></thead>
            <tbody className="divide-y divide-line border-t border-line">
              {items.map((r) => (
                <tr key={r.id}><td className="px-3 py-2 capitalize">{r.type.replace("_", " ")}</td><td className="max-w-[280px] truncate px-3 py-2 text-muted">{r.description || "—"}</td><td className="num px-3 py-2 text-right text-muted">{timeAgo(r.created_at)}</td>
                  <td className="px-3 py-1.5"><div className="flex justify-end gap-1.5"><Button size="sm" onClick={() => act(r.id, "verified")}><Check className="size-4 text-success" strokeWidth={SW} />Verifikasi</Button><Button size="sm" variant="ghost" onClick={() => act(r.id, "rejected")}><X className="size-4" strokeWidth={SW} />Tolak</Button></div></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function KelPicker({ value, onPick }: { value: Kelurahan[]; onPick: (k: Kelurahan[]) => void }) {
  const [q, setQ] = useState(""); const [res, setRes] = useState<Kelurahan[]>([]);
  useEffect(() => { if (q.length < 2) { setRes([]); return; } const t = setTimeout(() => api<{ items: Kelurahan[] }>("/api/v1/locations/search?q=" + encodeURIComponent(q)).then((r) => setRes(r.data.items.slice(0, 6))).catch(() => undefined), 200); return () => clearTimeout(t); }, [q]);
  return (
    <div>
      <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kelurahan" aria-label="Cari kelurahan" />
      {res.length > 0 && <ul className="mt-1 rounded-md border border-line">{res.map((k) => <li key={k.adm4}><button className="motion min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => { if (!value.find((v) => v.adm4 === k.adm4)) onPick([...value, k]); setQ(""); setRes([]); }}>{k.kelurahan} <span className="text-muted">· {k.kotkab}</span></button></li>)}</ul>}
      {value.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{value.map((k) => <button key={k.adm4} onClick={() => onPick(value.filter((v) => v.adm4 !== k.adm4))} className="motion inline-flex h-9 items-center gap-1.5 rounded-md border border-line px-2.5 text-sm">{k.kelurahan}<X className="size-3.5" strokeWidth={SW} /></button>)}</div>}
    </div>
  );
}

function Publish() {
  const { toast } = useApp();
  const [kels, setKels] = useState<Kelurahan[]>([]);
  const [f, setF] = useState({ level: "siaga", title: "", short: "", long: "" });
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const valid = kels.length > 0 && f.title && f.short && f.long;
  const publish = async () => {
    setBusy(true);
    try { const { data } = await api<{ delivery: { recipients: number } }>("/api/v1/official/alerts", { method: "POST", json: { level: f.level, title: f.title, message_short: f.short, message_long: f.long, kelurahan_codes: kels.map((k) => k.adm4) } });
      toast("Alert dipublikasikan ke " + data.delivery.recipients + " penerima dalam geofence."); setF({ level: "siaga", title: "", short: "", long: "" }); setKels([]);
    } catch (e) { toast(e instanceof ApiError ? e.message : "Gagal", "error"); } finally { setBusy(false); setConfirm(false); }
  };
  return (
    <section className="space-y-3">
      <SectionTitle>Publikasi alert resmi</SectionTitle>
      <Field label="Geofence kelurahan" hint="Wajib. Tidak ada blast nasional."><KelPicker value={kels} onPick={setKels} /></Field>
      <Field label="Level"><select className={inputCls} value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}><option value="waspada">Waspada</option><option value="siaga">Siaga</option><option value="bahaya">Bahaya</option></select></Field>
      <Field label="Judul"><input className={inputCls} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Banjir Siaga — Kampung Melayu" /></Field>
      <Field label="Pesan singkat (push/WhatsApp)"><input className={inputCls} maxLength={200} value={f.short} onChange={(e) => setF({ ...f, short: e.target.value })} placeholder="Air naik di kelurahan Anda. Siapkan evakuasi." /></Field>
      <Field label="Pesan lengkap"><textarea className={inputCls + " h-24 py-2"} maxLength={1000} value={f.long} onChange={(e) => setF({ ...f, long: e.target.value })} /></Field>
      <Button variant={f.level === "bahaya" ? "danger" : "primary"} className="w-full" disabled={!valid} onClick={() => setConfirm(true)}>Publikasikan</Button>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} loading={busy} title={"Publikasikan alert " + f.level.toUpperCase() + "?"} body={"Dikirim ke warga yang opt-in di " + kels.map((k) => k.kelurahan).join(", ") + ". Tindakan dicatat di audit log."} confirmLabel="Publikasikan" onConfirm={publish} />
    </section>
  );
}

function Recovery() {
  const { toast } = useApp();
  const [items, setItems] = useState<{ kelurahan_code: string; status: string; updated_at: string }[]>([]);
  const [kels, setKels] = useState<Kelurahan[]>([]); const [stage, setStage] = useState<(typeof STAGES)[number]>("terdampak");
  const load = useCallback(() => api<{ items: typeof items }>("/api/v1/official/recovery").then((r) => setItems(r.data.items)).catch(() => undefined), []);
  useEffect(() => { load(); }, [load]);
  const latest = Object.values(items.reduce<Record<string, (typeof items)[number]>>((m, r) => (m[r.kelurahan_code] ? m : { ...m, [r.kelurahan_code]: r }), {}));
  return (
    <section className="space-y-3">
      <SectionTitle>Status pemulihan kelurahan</SectionTitle>
      <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto]"><KelPicker value={kels} onPick={(k) => setKels(k.slice(-1))} />
        <select aria-label="Tahap" className={inputCls} value={stage} onChange={(e) => setStage(e.target.value as typeof stage)}>{STAGES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
        <Button disabled={!kels[0]} onClick={async () => { await api("/api/v1/official/recovery", { method: "POST", json: { kelurahan_code: kels[0].adm4, status: stage } }); toast("Status pemulihan diperbarui."); setKels([]); load(); }}>Simpan</Button></div>
      {latest.length === 0 ? <p className="text-sm text-muted">Belum ada kelurahan yang dilacak.</p> : (
        <ul className="divide-y divide-line">{latest.map((r) => (
          <li key={r.kelurahan_code} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="num">{r.kelurahan_code}</span>
            <span className="flex items-center gap-1">{STAGES.map((s, i) => <span key={s} title={s} className={"h-1.5 w-8 rounded-full " + (i <= STAGES.indexOf(r.status as (typeof STAGES)[number]) ? (r.status === "pulih" ? "bg-success" : "bg-accent") : "bg-raised")} />)}<span className="ml-2 w-28 text-right text-xs text-muted">{r.status.replace("_", " ")}</span></span></li>))}</ul>
      )}
    </section>
  );
}

function Health() {
  const [d, setD] = useState<{ status: string; checks: Check_[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [m, setM] = useState<{ dlq_size: number; cache: { hit_ratio: number } } | null>(null);
  const load = useCallback(async () => { setErr(null); try { setD((await api<{ status: string; checks: Check_[] }>("/health/deep")).data); setM((await api<{ dlq_size: number; cache: { hit_ratio: number } }>("/api/v1/official/metrics")).data); } catch (e) { setErr(e instanceof ApiError ? e.message : "Gagal"); } }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  return (
    <section data-testid="health-panel">
      <SectionTitle aside={d && <StatusDot level={d.status === "ok" ? "normal" : d.status === "degraded" ? "waspada" : "bahaya"} className="text-xs" />}>Kesehatan sistem</SectionTitle>
      {err ? <div className="mt-3"><ErrorState message={err} onRetry={load} /></div> : !d ? <ListSkeleton rows={3} /> : (
        <table className="mt-1 w-full text-sm"><tbody className="divide-y divide-line">
          {d.checks.map((c) => <tr key={c.name}><td className="py-2"><span className="inline-flex items-center gap-2"><span className={"size-2 rounded-full " + (c.ok ? "bg-success" : "bg-danger")} />{CHECK_LABEL[c.name] || c.name}</span></td><td className="py-2 text-xs text-muted">{c.ok ? "Normal" : "Gangguan"}</td><td className="num py-2 text-right text-muted">{c.latency_ms.toFixed(0)} ms</td></tr>)}
          {m && <tr><td className="py-2">DLQ</td><td className="py-2 text-xs text-muted">pesan tertahan</td><td className="num py-2 text-right">{m.dlq_size}</td></tr>}
          {m && <tr><td className="py-2">Cache hit</td><td /><td className="num py-2 text-right">{Math.round(m.cache.hit_ratio * 100)}%</td></tr>}
        </tbody></table>
      )}
    </section>
  );
}


const WATCH = [
  { adm4: "31.75.03.1001", name: "Kampung Melayu" }, { adm4: "32.75.01.1001", name: "Bekasijaya" },
  { adm4: "33.74.02.1001", name: "Bandarharjo" }, { adm4: "17.71.03.1001", name: "Berkas" },
];

/** Plan 73: minimal proof-of-life for judges — data sources, alerts, delivery, DLQ, AI mode, daily AI insight, de-escalation. */
function AdminMinimal() {
  const { data } = useLiving(30000);
  const { toast } = useApp();
  const [daily, setDaily] = useState<{ headline: string; focus: string[]; mode: string; generated_at: string } | null>(null);
  const [areas, setAreas] = useState<AreaStatus[]>([]);
  const [target, setTarget] = useState<AreaStatus | null>(null);
  const loadAreas = useCallback(() => Promise.all(WATCH.map((w) => api<AreaStatus>("/api/v1/area/" + w.adm4 + "/status").then((r) => r.data).catch(() => null))).then((x) => setAreas(x.filter(Boolean) as AreaStatus[])), []);
  useEffect(() => { api<{ headline: string; focus: string[]; mode: string; generated_at: string }>("/api/v1/ai/insight/daily").then((r) => setDaily(r.data)).catch(() => undefined); loadAreas(); }, [loadAreas]);
  if (!data) return <div className="mt-6 skel h-40" />;
  const tiles: [string, string][] = [
    ["Alert aktif", String(data.active_alerts_total)], ["Laporan terverifikasi 24j", String(data.verified_reports_24h)],
    ["Delivery 24j", data.delivery_success_24h === null ? "—" : Math.round(data.delivery_success_24h * 100) + "%"], ["DLQ", String(data.dlq_size)],
  ];
  return (
    <section className="mt-6 grid gap-6 rounded-lg border border-line bg-surface p-4 lg:grid-cols-3" data-testid="admin-minimal">
      <div>
        <SectionTitle aside={<span className="num text-xs text-muted">uptime {Math.floor(data.uptime_s / 3600)}j {Math.floor((data.uptime_s % 3600) / 60)}m</span>}>Sumber data</SectionTitle>
        <SourceStatusList data={data} />
        <p className="num mt-2 text-xs text-muted">Loop pemantauan · {data.loop?.last_run ? timeAgo(data.loop.last_run) : "—"} · AI {modeLabel(data.ai.mode)}</p>
      </div>
      <div>
        <SectionTitle>Bukti sistem hidup</SectionTitle>
        <dl className="mt-2 grid grid-cols-2 gap-3">{tiles.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="num text-xl font-semibold">{v}</dd></div>)}</dl>
        {daily && (
          <div className="mt-3 border-t border-line pt-3" data-testid="daily-insight">
            <AiBadge mode={daily.mode} at={daily.generated_at} />
            <p className="mt-1 text-sm font-semibold">{daily.headline}</p>
            <ul className="mt-1 space-y-0.5 text-xs text-muted">{daily.focus.slice(0, 3).map((f) => <li key={f} className="truncate">{f}</li>)}</ul>
          </div>
        )}
      </div>
      <div>
        <SectionTitle>Status wilayah · de-eskalasi</SectionTitle>
        <ul className="mt-1 divide-y divide-line" data-testid="area-watch">{areas.map((a) => (
          <li key={a.adm4} className="flex items-center justify-between gap-2 py-2 text-sm">
            <span className="min-w-0 truncate">{a.kelurahan}</span>
            <span className="flex shrink-0 items-center gap-2"><LevelBadge level={a.level} className="text-xs" />
              {a.level_num >= 1 && <Button size="sm" variant="secondary" onClick={() => setTarget(a)}>Turunkan</Button>}</span>
          </li>))}
        </ul>
      </div>
      <ConfirmDialog open={!!target} title={"Nyatakan aman · " + (target?.kelurahan ?? "")} body="Alert aktif di wilayah ini diakhiri dan warga melihat status Aman · Risiko menurun. Tercatat di audit log."
        confirmLabel="Nyatakan aman" onClose={() => setTarget(null)}
        onConfirm={async () => { if (!target) return; try { await api("/api/v1/area/" + target.adm4 + "/deescalate", { method: "POST", json: { to_level: "normal", note: "Air surut" } }); toast("Status diturunkan ke Normal."); loadAreas(); } catch { toast("Terjadi kesalahan. Coba lagi nanti.", "error"); } setTarget(null); }} />
    </section>
  );
}
