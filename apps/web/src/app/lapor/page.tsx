"use client";
import { useCallback, useEffect, useState } from "react";
import { Crosshair, Satellite, CloudOff, MapPin } from "lucide-react";
import { api, ApiError, timeAgo, type Kelurahan, type Report, type ReportAi } from "@/lib/api";
import { AiBadge } from "@/components/living";
import { enqueue, flushQueue, listQueued } from "@/lib/offlineQueue";
import { useApp } from "@/lib/store";
import { Button, EmptyState, ErrorState, Field, ListSkeleton, Notice, SectionTitle, SW, inputCls } from "@/components/ui";
import { LoginGate } from "@/components/LoginGate";

const TYPES = [["banjir", "Banjir"], ["genangan", "Genangan"], ["longsor", "Longsor"], ["pohon_tumbang", "Pohon tumbang"], ["jalan_putus", "Jalan putus"], ["gempa", "Gempa"], ["lainnya", "Lainnya"]] as const;
const DEPTH = [["", "—"], ["semata kaki", "Semata kaki"], ["selutut", "Selutut"], ["sepinggang", "Sepinggang"], ["sedada+", "Sedada atau lebih"]] as const;

export default function LaporPage() {
  const { signedIn, online, toast } = useApp();
  const [type, setType] = useState<string>("banjir");
  const [depth, setDepth] = useState("");
  const [desc, setDesc] = useState("");
  const [photo, setPhoto] = useState("");
  const [pos, setPos] = useState<{ lat: number; lon: number; label: string } | null>(null);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const [kq, setKq] = useState(""); const [kres, setKres] = useState<Kelurahan[]>([]);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(0);
  const [result, setResult] = useState<{ sat: boolean; text: string; ai?: ReportAi | null; status?: string } | null>(null);
  const [mine, setMine] = useState<Report[]>([]);
  const [feed, setFeed] = useState<Report[] | null>(null);
  const [feedErr, setFeedErr] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    setFeedErr(null);
    try { setFeed((await api<{ items: Report[] }>("/api/v1/reports?limit=30")).data.items); } catch (e) { setFeedErr(e instanceof ApiError && e.status !== 0 ? "Terjadi kesalahan. Coba lagi nanti." : "Mode offline. Data terakhir ditampilkan."); }
    if (localStorage.getItem("mg:token")) api<{ items: Report[] }>("/api/v1/reports/mine").then((r) => setMine(r.data.items.slice(0, 5))).catch(() => undefined);
  }, []);
  const send = useCallback(async (p: Record<string, unknown>) => { await api("/api/v1/reports", { method: "POST", json: p }); }, []);
  const refreshQueue = useCallback(async () => setQueued((await listQueued().catch(() => [])).length), []);

  useEffect(() => { loadFeed(); refreshQueue(); }, [loadFeed, refreshQueue]);
  useEffect(() => {
    if (!online || !signedIn) return;
    flushQueue(send).then((n) => { if (n) { toast(n + " laporan offline terkirim."); loadFeed(); } refreshQueue(); });
  }, [online, signedIn, send, toast, loadFeed, refreshQueue]);
  useEffect(() => { if (kq.length < 2) { setKres([]); return; } const t = setTimeout(() => api<{ items: Kelurahan[] }>("/api/v1/locations/search?q=" + encodeURIComponent(kq)).then((r) => setKres(r.data.items.slice(0, 6))).catch(() => undefined), 220); return () => clearTimeout(t); }, [kq]);

  const locate = () => {
    setGeoErr(null);
    if (!("geolocation" in navigator)) { setGeoErr("Perangkat tidak mendukung lokasi. Pilih kelurahan secara manual."); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => setPos({ lat: p.coords.latitude, lon: p.coords.longitude, label: "Lokasi Anda (±" + Math.round(p.coords.accuracy) + " m)" }),
      () => setGeoErr("Izinkan lokasi atau pilih kelurahan secara manual."), { enableHighAccuracy: true, timeout: 10000 });
  };

  const submit = async () => {
    if (!pos) { setGeoErr("Pilih lokasi kejadian dulu."); return; }
    const payload = { lat: pos.lat, lon: pos.lon, type, description: [depth && "Kedalaman air: " + depth, desc].filter(Boolean).join(". ") || null, ...(photo ? { photo_url: photo } : {}) };
    setBusy(true); setResult(null);
    try {
      if (!online) throw new ApiError(0, "offline");
      const { data } = await api<{ verified_by_satellite: boolean; message: string; status_label?: string; ai_assessment?: ReportAi | null }>("/api/v1/reports", { method: "POST", json: payload });
      setResult({ sat: data.verified_by_satellite, text: data.message, ai: data.ai_assessment, status: data.status_label }); toast(data.verified_by_satellite ? "Laporan diterima · Terkonfirmasi Satelit" : "Laporan diterima");
      setDesc(""); setDepth(""); setPhoto(""); loadFeed();
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) { await enqueue(payload); await refreshQueue(); setResult({ sat: false, text: "Mode offline. Laporan disimpan, dikirim saat online." }); toast("Laporan disimpan di perangkat.", "info"); }
      else toast(e instanceof ApiError && e.status === 429 ? "Terlalu banyak percobaan. Tunggu sebentar." : e instanceof ApiError && e.status === 422 ? "Periksa isian laporan." : "Laporan gagal dikirim. Periksa koneksi.", "error");
    } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto w-full max-w-5xl gap-8 p-4 lg:grid lg:grid-cols-[400px_1fr] lg:p-6">
      <section>
        <h1 className="text-2xl font-semibold">Laporkan kejadian</h1>
        <p className="mt-1 text-sm text-muted">Jenis, lokasi, kirim. Foto opsional.</p>
        {!signedIn ? <div className="mt-4"><LoginGate why="Laporan dikaitkan ke akun agar bisa diverifikasi dan tidak disalahgunakan." /></div> : (
          <div className="mt-4 space-y-4">
            <fieldset><legend className="mb-1.5 text-sm font-medium">1 · Jenis kejadian</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{TYPES.map(([k, l]) => <button key={k} type="button" onClick={() => setType(k)} aria-pressed={type === k} className={"motion min-h-11 rounded-md border px-3 text-sm " + (type === k ? "border-accent bg-accent/10 font-medium" : "border-line")}>{l}</button>)}</div>
            </fieldset>
            {(type === "banjir" || type === "genangan") && <Field label="Kedalaman air"><select className={inputCls} value={depth} onChange={(e) => setDepth(e.target.value)}>{DEPTH.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
            <fieldset><legend className="mb-1.5 text-sm font-medium">2 · Lokasi</legend>
              <Button className="w-full" onClick={locate}><Crosshair className="size-4" strokeWidth={SW} />Gunakan lokasi saya</Button>
              <input aria-label="Cari kelurahan" className={inputCls + " mt-2"} value={kq} onChange={(e) => setKq(e.target.value)} placeholder="atau cari kelurahan" />
              {kres.length > 0 && <ul className="mt-1 rounded-md border border-line">{kres.map((k) => <li key={k.adm4}><button className="motion min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => { setPos({ lat: k.lat, lon: k.lon, label: k.kelurahan + ", " + k.kotkab }); setKres([]); setKq(""); }}>{k.kelurahan} <span className="text-muted">· {k.kotkab}</span></button></li>)}</ul>}
              {pos && <p className="num mt-2 text-sm"><MapPin className="mr-1.5 inline size-4 text-accent" strokeWidth={SW} />{pos.label}</p>}
              {geoErr && <div className="mt-2"><Notice tone="warn">{geoErr}</Notice></div>}
            </fieldset>
            <Field label="Keterangan (opsional)"><textarea className={inputCls + " h-24 py-2"} maxLength={200} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Contoh: air setinggi lutut di jalan utama" /></Field>
            <Field label="Tautan foto (opsional)" hint="https · jpg, png, atau webp"><input className={inputCls} value={photo} onChange={(e) => setPhoto(e.target.value)} placeholder="https://…" /></Field>
            <Button variant="primary" size="lg" className="w-full" onClick={submit} loading={busy}>3 · Kirim laporan</Button>
            {queued > 0 && <Notice tone="warn"><span className="inline-flex items-center gap-2"><CloudOff className="size-4" strokeWidth={SW} />{queued} laporan menunggu dikirim (offline)</span></Notice>}
            {result && (
              <div role="status" data-testid="report-result" className={"appear rounded-lg border p-3 text-sm " + (result.sat ? "border-success/50" : "border-line")}>
                <p className={"font-semibold " + (result.sat ? "text-success" : "")}>{result.sat && <Satellite className="mr-1.5 inline size-4" strokeWidth={SW} />}{result.text}{result.status && <span className="font-normal text-muted"> · {result.status}</span>}</p>
                {result.ai && (
                  <div className="mt-2 border-t border-line pt-2" data-testid="report-ai">
                    <AiBadge mode={result.ai.mode} at={result.ai.generated_at} />
                    <p className="mt-1">{result.ai.summary}</p>
                    <ul className="mt-1.5 grid gap-1 text-xs text-muted">{result.ai.checks.map((c) => <li key={c.key} className="flex items-center gap-1.5"><span className={"size-1.5 rounded-full " + (c.ok ? "bg-success-dot" : "bg-line")} />{c.label}</li>)}</ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {signedIn && mine.length > 0 && (
          <div className="mt-8" data-testid="my-reports">
            <SectionTitle>Status laporan saya</SectionTitle>
            <ul className="mt-2 divide-y divide-line">{mine.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate capitalize">{r.type.replace("_", " ")} <span className="num text-xs text-muted">· {timeAgo(r.created_at)}</span></span>
                <span className={"inline-flex shrink-0 items-center gap-1.5 text-xs font-medium " + (r.verification_status === "terkonfirmasi_satelit" || r.verification_status === "terverifikasi_relawan" ? "text-success" : r.verification_status === "ditolak" ? "text-danger" : "text-warning")}>
                  <span className={"size-1.5 rounded-full " + (r.verification_status === "ditolak" ? "bg-danger-dot" : r.verification_status === "menunggu" ? "bg-warning-dot" : "bg-success-dot")} />{r.status_label}
                </span>
              </li>))}
            </ul>
          </div>
        )}
      </section>
      <section className="mt-10 lg:mt-0">
        <SectionTitle aside={<span className="text-xs text-muted">7 hari terakhir</span>}>Laporan komunitas</SectionTitle>
        {feedErr ? <div className="mt-3"><ErrorState message={feedErr} onRetry={loadFeed} /></div> : feed === null ? <ListSkeleton /> : feed.length === 0 ? <EmptyState title="Belum ada laporan" body="Laporkan kondisi di sekitar Anda." /> : (
          <ul className="divide-y divide-line" data-testid="report-feed">
            {feed.map((r) => (
              <li key={r.id} className="appear flex items-start gap-3 py-3">
                <span aria-hidden className={"mt-1.5 size-2 shrink-0 rounded-full " + (r.verified_by_satellite ? "bg-success-dot" : r.status === "verified" ? "bg-info" : "bg-warning-dot")} />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-3"><span className="text-sm font-medium capitalize">{r.type.replace("_", " ")}</span><span className="num shrink-0 text-xs text-muted">{timeAgo(r.created_at)}</span></div>
                  {r.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{r.description}</p>}
                  <p className={"mt-1 inline-flex items-center gap-1.5 text-xs font-medium " + (r.verified_by_satellite ? "text-success" : "text-muted")}>{r.verified_by_satellite && <Satellite className="size-3.5" strokeWidth={SW} />}{r.status_label || (r.verified_by_satellite ? "Terkonfirmasi Satelit" : r.status === "verified" ? "Terverifikasi" : "Menunggu")}<span className="num font-normal">· {Math.round(r.confidence * 100)}%</span></p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
