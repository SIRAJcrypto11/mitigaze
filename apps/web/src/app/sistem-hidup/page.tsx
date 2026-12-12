"use client";
/* /sistem-hidup — bukti publik bahwa sistem benar-benar berjalan (v4.4).
   Semua angka berasal dari GET /api/v4/status: probe langsung ke sumber resmi,
   jejak pipeline proaktif, dan hitungan laporan. Tanpa PII, tanpa data pribadi. */
import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ExternalLink, Activity, CheckCircle2, AlertTriangle, Sparkles } from "lucide-react";
import { jc, wib, ago, PageHead, Sec } from "@/lib/v3";
import { visibleInterval } from "@/lib/cache";
import { SW } from "@/components/ui";

type Tone = "hijau" | "kuning" | "merah";
interface Upstream { key: string; label: string; role: string; docs: string; ok: boolean; http: number; latency_ms: number; state: Tone }
interface Run { started_at: string; finished_at: string | null; trigger_type: string | null; regions_scanned: number | null; anomalies_detected: number | null; validated_count: number | null; notifications_emitted: number | null; engine_mode: string | null; status: string | null }
interface Status {
  version: string; checked_at: string; edge_ms: number; runtime: string;
  summary: { upstream_ok: number; upstream_total: number; state: Tone };
  upstreams: Upstream[];
  ai: { mode: string | null; label: string | null; breaker: string | null };
  heartbeat_at: string | null;
  latest_scene: { id: string; acquired_at: string; platform: string | null } | null;
  pipeline: { runs_24h: number; recent: Run[] };
  reports_7d: Record<string, number>;
  advisories_active: Record<string, number>;
}

const TONE: Record<Tone, { pill: string; dot: string; text: string; label: string }> = {
  hijau: { pill: "bg-success/10 ring-success/30", dot: "bg-success-dot", text: "text-success", label: "Semua sumber merespons" },
  kuning: { pill: "bg-warning-dot/15 ring-warning-dot/40", dot: "bg-warning-dot", text: "text-warning", label: "Sebagian sumber tertunda" },
  merah: { pill: "bg-danger/10 ring-danger/40", dot: "bg-danger-dot", text: "text-danger", label: "Gangguan sumber data" },
};
/** Normal / Lambat / Gagal — never expose the raw colour name to readers. */
const stateWord = (u: Upstream) => (!u.ok ? "Gagal" : u.latency_ms > 2500 ? "Lambat" : "Normal");

export default function SistemHidupPage() {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (force = false) => {
    setBusy(true);
    try { const r = await jc<Status>("/api/v4/status", force); setS(r.data); setErr(r.stale ? "offline" : null); }
    catch { setErr("gagal"); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); return visibleInterval(() => load(true), 60_000); }, [load]);

  const tone = s ? TONE[s.summary.state] : TONE.kuning;
  const runs = s?.pipeline.recent ?? [];
  const reports = s ? Object.entries(s.reports_7d) : [];
  const advisories = s ? Object.entries(s.advisories_active) : [];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(var(--nav-h)+var(--safe-b)+16px)] pt-4 lg:px-8 lg:pb-10 lg:pt-8">
      <PageHead kicker="Sistem hidup · telemetri publik" title="Sistem hidup MitiGaze"
        sub="Bukti bahwa pipeline berjalan: probe langsung ke sumber resmi, latensi, jejak proses proaktif, dan hitungan laporan. Tanpa data pribadi."
        aside={<button onClick={() => load(true)} disabled={busy} className="inline-flex h-11 items-center gap-2 rounded-lg px-3 text-[14px] font-medium ring-1 ring-inset ring-line hover:bg-raised disabled:opacity-60">
          <RefreshCw className={"size-4 " + (busy ? "animate-spin" : "")} strokeWidth={SW} />Muat ulang
        </button>} />

      {err === "offline" && <p className="mt-3 text-[13px] text-warn-ink">Mode offline · menampilkan data terakhir yang tersimpan.</p>}
      {err === "gagal" && <p className="mt-3 flex items-center gap-2 text-[13px] text-danger"><AlertTriangle className="size-4" strokeWidth={SW} />Telemetri belum bisa dimuat. Coba lagi.</p>}

      {!s ? <div className="mt-6 space-y-3"><div className="skel h-24 w-full" /><div className="skel h-40 w-full" /></div> : (
        <>
          <section className={"mt-5 flex flex-wrap items-center gap-4 rounded-2xl p-4 ring-1 ring-inset " + tone.pill} data-testid="status-summary">
            <span className={"flex size-11 shrink-0 items-center justify-center rounded-full bg-surface " + tone.text}>
              {s.summary.state === "hijau" ? <CheckCircle2 className="size-6" strokeWidth={SW} /> : <AlertTriangle className="size-6" strokeWidth={SW} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className={"text-[15px] font-semibold " + tone.text}>{tone.label}</p>
              <p className="mt-0.5 text-[13px] text-muted">
                <span className="tabular-nums">{s.summary.upstream_ok}/{s.summary.upstream_total}</span> sumber merespons · respons edge <span className="tabular-nums">{s.edge_ms} ms</span> · diperiksa {wib(s.checked_at)} ({ago(s.checked_at)})
              </p>
            </div>
          </section>
          <p className="mt-2 font-mono text-[12px] text-subtle">v{s.version} · {s.runtime} · penyegaran otomatis tiap 60 detik</p>

          <div className="mt-8 space-y-8">
            <Sec label="Sumber data langsung" id="upstreams" aside="diuji tiap 60 detik">
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {s.upstreams.map((u, i) => {
                  const t = TONE[u.state];
                  const lone = s.upstreams.length % 2 === 1 && i === s.upstreams.length - 1;
                  return (
                    <li key={u.key} className={"flex items-start gap-3 rounded-xl bg-surface px-3.5 py-3 ring-1 ring-inset ring-line" + (lone ? " sm:col-span-2" : "")} data-testid={"upstream-" + u.key}>
                      <span aria-hidden className={"mt-1.5 size-2.5 shrink-0 rounded-full " + t.dot} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-[15px] font-medium leading-snug">{u.label}</p>
                          <span className="shrink-0 whitespace-nowrap font-mono text-[13px] tabular-nums text-muted">{u.ok ? u.latency_ms + " ms" : "—"}</span>
                        </div>
                        <p className="mt-0.5 text-[13px] text-muted">{u.role}</p>
                        <p className="mt-0.5 text-[13px]">
                          <span className={"font-medium " + t.text}>{stateWord(u)}</span>
                          <span className="text-subtle"> · HTTP <span className="tabular-nums">{u.http || "—"}</span></span>
                        </p>
                        <a href={u.docs} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-accent underline underline-offset-4">
                          Halaman resmi<ExternalLink className="size-3.5 shrink-0" strokeWidth={SW} />
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Sec>

            <Sec label="Layanan internal" id="ai" aside="bukan sumber eksternal">
              <div className="mt-3 flex items-start gap-3 rounded-xl bg-surface px-3.5 py-3 ring-1 ring-inset ring-line" data-testid="upstream-ai">
                <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={SW} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-[15px] font-medium leading-snug">AI Gateway</p>
                    <span className={"text-[13px] font-medium " + (s.ai.breaker && s.ai.breaker !== "closed" ? "text-warning" : "text-success")}>
                      {s.ai.breaker && s.ai.breaker !== "closed" ? "Mode cadangan" : "Normal"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[13px] text-muted">Menyusun ringkasan dan saran tindakan dari data yang sudah dihitung.</p>
                  <p className="mt-1 text-[12px] leading-snug text-subtle">Bila model tidak menjawab, ringkasan tetap disusun dari aturan tetap sehingga halaman tidak kosong. Hitungan risiko tidak pernah bergantung pada model.</p>
                </div>
              </div>
            </Sec>

            <Sec label="Pipeline proaktif" id="pipeline" aside={<><span className="tabular-nums">{s.pipeline.runs_24h}</span> putaran / 24 jam</>}>
              {s.heartbeat_at && <p className="mt-3 text-[13px] text-muted">Denyut terakhir {ago(s.heartbeat_at)} · {wib(s.heartbeat_at)}{s.latest_scene ? " · Sentinel: " + (s.latest_scene.platform || s.latest_scene.id).toString().toUpperCase() + " " + ago(s.latest_scene.acquired_at) : ""}</p>}
              {runs.length === 0 ? <p className="mt-3 rounded-xl bg-raised px-3.5 py-3 text-[14px] text-muted">Belum ada putaran tercatat pada jendela ini. Pipeline berjalan saat ada permintaan dan di-ping tiap 30 menit.</p> : (
                <div className="mt-3 overflow-x-auto rounded-xl bg-surface ring-1 ring-inset ring-line">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-line text-[12px] uppercase tracking-wide text-subtle">
                        <th scope="col" className="px-3.5 py-2 font-medium">Putaran</th>
                        <th scope="col" className="px-3.5 py-2 font-medium">Waktu</th>
                        <th scope="col" className="px-3.5 py-2 text-right font-medium">Wilayah</th>
                        <th scope="col" className="px-3.5 py-2 text-right font-medium">Anomali</th>
                        <th scope="col" className="px-3.5 py-2 pr-4 text-right font-medium">Notifikasi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.map((r) => {
                        const ok = r.status === "ok" || r.status === "success";
                        return (
                          <tr key={r.started_at} className="border-t border-line first:border-0">
                            <td className="px-3.5 py-2">
                              <span className={"inline-flex items-center gap-1.5 font-medium " + (ok ? "text-success" : "text-warning")}>
                                <Activity className="size-3.5 shrink-0" strokeWidth={SW} />{ok ? "Berhasil" : (r.status || "—")}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3.5 py-2 text-muted">{wib(r.started_at)}</td>
                            <td className="px-3.5 py-2 text-right font-mono tabular-nums">{r.regions_scanned ?? 0}</td>
                            <td className="px-3.5 py-2 text-right font-mono tabular-nums">{r.anomalies_detected ?? 0}</td>
                            <td className="px-3.5 py-2 pr-4 text-right font-mono tabular-nums">{r.notifications_emitted ?? 0}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="mt-2 text-[12px] text-subtle">Satu putaran memindai wilayah pemantauan, menyaring anomali, lalu hanya mengirim notifikasi yang lolos validasi. Anomali bukan berarti bahaya: sebagian besar gugur di tahap validasi.</p>
            </Sec>

            <Sec label="Laporan & peringatan" id="counts" aside="7 hari terakhir">
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-surface px-3.5 py-3 ring-1 ring-inset ring-line">
                  <p className="text-[13px] text-muted">Laporan warga</p>
                  {reports.length === 0 ? <p className="mt-1 text-[15px]">Belum ada</p> : <ul className="mt-1.5 space-y-1 text-[15px]">{reports.map(([k, v]) => <li key={k} className="flex justify-between gap-2"><span className="capitalize text-muted">{k}</span><span className="font-mono tabular-nums">{v}</span></li>)}</ul>}
                </div>
                <div className="rounded-xl bg-surface px-3.5 py-3 ring-1 ring-inset ring-line">
                  <p className="text-[13px] text-muted">Peringatan aktif</p>
                  {advisories.length === 0 ? <p className="mt-1 text-[15px]">Tidak ada</p> : <ul className="mt-1.5 space-y-1 text-[15px]">{advisories.map(([k, v]) => <li key={k} className="flex justify-between gap-2"><span className="capitalize text-muted">{k}</span><span className="font-mono tabular-nums">{v}</span></li>)}</ul>}
                </div>
              </div>
            </Sec>

            <p className="text-[12px] leading-relaxed text-subtle">
              Telemetri ini publik dan hanya berisi status teknis: kode HTTP, latensi, jumlah putaran, dan hitungan agregat. Tidak ada koordinat pengguna, nomor telepon, foto, atau isi laporan. Angka dapat berbeda beberapa detik dari kondisi sebenarnya karena cache edge 60 detik. MitiGaze bukan pengganti peringatan resmi BMKG/BNPB/BPBD.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
