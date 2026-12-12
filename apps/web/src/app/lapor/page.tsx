"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { LocateFixed, Loader2, CloudOff, Waves, Droplets, Mountain, Activity, TreePine, Construction, CircleHelp, CheckCircle2, LifeBuoy, GlassWater, UtensilsCrossed, Stethoscope, Tent, Megaphone, type LucideIcon } from "lucide-react";
import { API_ORIGIN } from "@/lib/api";
import { cachedFetchJson, invalidateCache, visibleInterval } from "@/lib/cache";
import { enqueue, listQueued, flushQueue } from "@/lib/offlineQueue";
import { j, wib, ago, PageHead, Sec, CrossView, TYPE_LABEL, AID_LABEL, aidPill, btnPri, btnSec, field, type Rep } from "@/lib/v3";
import { CameraCapture, type CapturedPhoto } from "@/components/CameraCapture";
import { PhotoBadge } from "@/lib/photo";

const PinPicker = dynamic(() => import("@/components/PinPicker"), { ssr: false, loading: () => <div className="skel h-56 w-full" /> });
const TYPES = ["banjir", "genangan", "longsor", "gempa", "pohon_tumbang", "jalan_putus", "lainnya"];
const TYPE_ICON: Record<string, LucideIcon> = { banjir: Waves, genangan: Droplets, longsor: Mountain, gempa: Activity, pohon_tumbang: TreePine, jalan_putus: Construction, lainnya: CircleHelp };
const AIDS = ["evakuasi", "air_bersih", "makanan", "medis", "pengungsian"];
const AID_ICON: Record<string, LucideIcon> = { evakuasi: LifeBuoy, air_bersih: GlassWater, makanan: UtensilsCrossed, medis: Stethoscope, pengungsian: Tent };
type Mode = "hazard" | "aid";
type Feed = { id: string; geometry: { coordinates: [number, number] }; properties: { report_kind?: string; aid_category?: string | null; people_count?: number | null; type: string; depth_cm: number | null; text: string | null; created_at: string; status?: string; verdict?: string | null } };
const STATUS: Record<string, string> = { pending: "menunggu verifikasi", field_confirmed: "dikonfirmasi relawan", verified: "terverifikasi", flagged: "ditandai petugas", resolved: "selesai" };
const mine = (): string[] => { try { return JSON.parse(localStorage.getItem("mg:myreports") || "[]"); } catch { return []; } };
const send = async (p: Record<string, unknown>) => { const r = await j<Rep>("/api/v2/reports", { method: "POST", json: p }); localStorage.setItem("mg:myreports", JSON.stringify([r.id, ...mine().filter((x) => x !== r.id)].slice(0, 20))); return r; };

export default function LaporPage() {
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [mode, setModeRaw] = useState<Mode>("hazard"); const [aid, setAid] = useState(""); const [people, setPeople] = useState("");
  const [type, setType] = useState(""); const [depth, setDepth] = useState(""); const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false); const [locating, setLocating] = useState(false);
  const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState<Rep | null>(null); const [queuedMsg, setQueuedMsg] = useState<string | null>(null);
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null); const [feed, setFeed] = useState<Feed[] | null>(null); const [my, setMy] = useState<Rep[]>([]); const [queued, setQueued] = useState(0);

  const load = useCallback((opts?: { force?: boolean }) => {
    cachedFetchJson<{ features: Feed[] }>(API_ORIGIN + "/api/v2/reports", { ttlMs: 60_000, force: opts?.force }).then((d) => setFeed(d.features)).catch(() => setFeed((f) => f ?? []));
    const ids = mine(); if (ids.length) j<{ items: Rep[] }>("/api/v3/reports/lookup?ids=" + ids.join(",")).then((d) => setMy(d.items.sort((a, b) => b.created_at.localeCompare(a.created_at)))).catch(() => undefined);
    listQueued().then((q) => setQueued(q.length)).catch(() => undefined);
  }, []);
  const flush = useCallback(async () => { if (!navigator.onLine) return; const n = await flushQueue(async (p) => { await send(p); }).catch(() => 0); if (n) { setQueuedMsg(n + " laporan dari antrean offline terkirim."); invalidateCache("/api/v2/reports"); load({ force: true }); } }, [load]);
  useEffect(() => {
    const u = new URLSearchParams(location.search); const lat = Number(u.get("lat")), lon = Number(u.get("lon"));
    if (lat && lon) setPos({ lat, lon }); if (u.get("mode") === "bantuan") setModeRaw("aid"); load(); flush();
    window.addEventListener("online", flush); const stop = visibleInterval(() => load(), 3 * 60_000);
    return () => { window.removeEventListener("online", flush); stop(); };
  }, [load, flush]);
  const gps = () => { setLocating(true); setErr(null); navigator.geolocation?.getCurrentPosition((p) => { setLocating(false); setPos({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }); }, () => { setLocating(false); setErr("Lokasi tidak terbaca. Izinkan akses lokasi atau ketuk titik di peta."); }, { enableHighAccuracy: true, timeout: 12000 }); };
  const reset = () => { setType(""); setDepth(""); setDesc(""); setPhoto(null); setAid(""); setPeople(""); };
  const setMode = (m: Mode) => { setModeRaw(m); setErr(null); setDone(null); setQueuedMsg(null); const u = new URL(location.href); if (m === "aid") u.searchParams.set("mode", "bantuan"); else u.searchParams.delete("mode"); history.replaceState(null, "", u.pathname + u.search); };
  const submit = async () => {
    if (!pos) { setErr("Tentukan lokasi: pakai GPS atau ketuk peta."); return; }
    if (mode === "hazard" && !type) { setErr("Pilih jenis kejadian."); return; }
    if (mode === "aid" && !aid) { setErr("Pilih jenis bantuan yang dibutuhkan."); return; }
    setBusy(true); setErr(null); setDone(null); setQueuedMsg(null);
    const payload: Record<string, unknown> = { lat: pos.lat, lon: pos.lon, client_id: crypto.randomUUID(), description: desc, ...(mode === "aid" ? { report_kind: "aid", aid_category: aid, people_count: people ? Number(people) : null, type: "lainnya" } : { report_kind: "hazard", type, depth_cm: depth || null }), ...(photo ? { photo: photo.dataUrl, photo_attestation: photo.attestation, photo_original_head: photo.originalHead || null } : {}) };
    const offline = async () => { await enqueue({ ...payload, queued_at: new Date().toISOString() }); setQueued((q) => q + 1); setQueuedMsg((mode === "aid" ? "Permintaan bantuan tersimpan di perangkat" : "Tersimpan di perangkat") + (photo ? " beserta foto" : "") + ". Terkirim otomatis saat online."); reset(); };
    try {
      if (!navigator.onLine) await offline();
      else { const r = await send(payload); invalidateCache("/api/v2/reports"); setDone(r); reset(); load({ force: true }); }
    } catch (e) { const m = e instanceof Error ? e.message : ""; if (/fetch|network|Failed/i.test(m)) await offline(); else setErr(m || "Laporan gagal dikirim. Periksa koneksi."); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Lapor" title={mode === "aid" ? "Minta bantuan darurat" : "Laporkan kondisi"} sub={mode === "aid" ? "Tanpa akun dan tanpa nama. Sebutkan kebutuhan, lokasi, dan jumlah warga terdampak. Foto kamera langsung membantu petugas memprioritaskan." : "Tanpa akun dan tanpa nama. Lokasi, foto kamera langsung, dan kondisi dicek otomatis terhadap Sentinel, hujan, dan laporan sekitar, lalu ditinjau petugas."} />
      <div role="tablist" aria-label="Jenis laporan" data-testid="lapor-mode" data-tour="lapor-mode" className="mt-5 grid w-full max-w-md grid-cols-2 gap-1 rounded-lg bg-raised p-1">
        {([["hazard", "Lapor kejadian", Megaphone], ["aid", "Butuh bantuan", LifeBuoy]] as [Mode, string, LucideIcon][]).map(([m, l, I]) => <button key={m} role="tab" aria-selected={mode === m} data-mode={m} onClick={() => setMode(m)} className={"motion flex h-11 items-center justify-center gap-2 rounded-md text-[15px] " + (mode === m ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,.12)]" : "text-muted hover:text-ink")}><I className={"size-4 " + (mode === m ? (m === "aid" ? "text-danger" : "text-accent") : "")} strokeWidth={1.75} />{l}</button>)}
      </div>
      <div className="mt-6 gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="space-y-6">
          <Sec label="1. Pilih lokasi" tour="lapor-location">
            <div className="mt-3"><PinPicker pos={pos} onPick={setPos} /></div>
            <div className="mt-2 flex items-center gap-3">
              <button onClick={gps} className={btnSec + " shrink-0 whitespace-nowrap"}>{locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" strokeWidth={1.75} />}Pakai GPS</button>
              <span className="min-w-0 text-[14px] leading-snug tabular-nums text-muted" data-testid="coords">{pos ? pos.lat.toFixed(5) + ", " + pos.lon.toFixed(5) : "Ketuk peta untuk menaruh pin"}</span>
            </div>
          </Sec>
          {mode === "aid" ? (
          <Sec label="2. Kebutuhan bantuan" id="aid-step" tour="lapor-category">
            <p className="mt-1 text-[14px] text-muted" data-testid="aid-helper">Permintaan bantuan darurat masuk antrean prioritas petugas di Ruang Operasi.</p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Jenis bantuan">{AIDS.map((k) => { const I = AID_ICON[k]; const on = aid === k; return <button key={k} role="radio" aria-checked={on} onClick={() => setAid(k)} data-testid="aid-tile" data-aid={k} className={"motion press flex min-h-[52px] items-center gap-2.5 rounded-xl px-3 text-left text-[15px] sm:flex-col sm:items-start sm:justify-center sm:gap-1.5 sm:py-3 " + (on ? "bg-danger/5 font-medium text-ink ring-2 ring-inset ring-danger/70" : "bg-surface text-ink ring-1 ring-inset ring-line hover:bg-raised")}><I className={"size-5 shrink-0 " + (on ? "text-danger" : "text-muted")} strokeWidth={1.75} /><span className="min-w-0 leading-tight">{AID_LABEL[k]}</span></button>; })}</div>
            <div className="mt-4 grid gap-4 sm:grid-cols-[200px_1fr]">
              <label className="block"><span className="text-[14px] font-medium">Jumlah warga terdampak <span className="font-normal text-subtle">opsional</span></span><span className="relative mt-1.5 block"><input inputMode="numeric" aria-label="Jumlah warga terdampak (orang)" data-testid="people-count" value={people} onChange={(e) => setPeople(e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder="0" className={field + " pr-14 font-mono"} /><span className="pointer-events-none absolute right-3 top-3 text-[13px] text-subtle">orang</span></span></label>
              <label className="block"><span className="text-[14px] font-medium">Catatan singkat <span className="font-normal text-subtle">opsional · {desc.length}/280</span></span>
                <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 280))} rows={2} placeholder="3 lansia dan 2 balita terjebak di lantai 2, air setinggi dada" className={field + " mt-1.5 h-auto py-2"} /></label>
            </div>
          </Sec>
          ) : (
          <Sec label="2. Jenis kejadian" tour="lapor-category">
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Jenis kejadian">{TYPES.map((k) => { const I = TYPE_ICON[k]; const on = type === k; return <button key={k} role="radio" aria-checked={on} onClick={() => setType(k)} data-testid="type-tile" className={"motion press flex min-h-[52px] items-center gap-2.5 rounded-xl px-3 text-left text-[15px] " + (on ? "bg-accent/10 font-medium text-ink ring-2 ring-inset ring-accent" : "bg-surface text-ink ring-1 ring-inset ring-line hover:bg-raised")}><I className={"size-5 shrink-0 " + (on ? "text-accent" : "text-muted")} strokeWidth={1.75} /><span className="min-w-0 leading-tight">{TYPE_LABEL[k]}</span></button>; })}</div>
            <div className="mt-4 grid gap-4 sm:grid-cols-[140px_1fr]">
              <label className="block"><span className="text-[14px] font-medium">Kedalaman air</span><span className="relative mt-1.5 block"><input inputMode="numeric" aria-label="Kedalaman air dalam cm" value={depth} onChange={(e) => setDepth(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="0" className={field + " pr-10 font-mono"} /><span className="pointer-events-none absolute right-3 top-3 text-[13px] text-subtle">cm</span></span></label>
              <label className="block"><span className="text-[14px] font-medium">Keterangan <span className="font-normal text-subtle">opsional · {desc.length}/280</span></span>
                <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 280))} rows={2} placeholder="Air masuk jalan depan pasar, motor tidak bisa lewat" className={field + " mt-1.5 h-auto py-2"} /></label>
            </div>
          </Sec>
          )}
          <Sec label="3. Foto kondisi langsung" aside="opsional" id="photo-step" tour="lapor-photo">
            <div className="mt-3"><CameraCapture value={photo} onChange={setPhoto} /></div>
          </Sec>
          {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
          {queuedMsg && <p role="status" className="flex items-center gap-2 text-[14px] text-warn-ink" data-testid="queued-msg"><CloudOff className="size-4" />{queuedMsg}</p>}
          <button onClick={submit} disabled={busy} className={btnPri + " h-12 w-full"} data-testid="submit">{busy && <Loader2 className="size-4 animate-spin" />}{busy ? (mode === "aid" ? "Mengirim permintaan bantuan" : "Mengirim dan mengecek data satelit") : mode === "aid" ? "Kirim permintaan bantuan" : "Kirim laporan"}</button>
          {done && (
            <div role="status" className="card p-4" data-testid="report-done">
              <p className="flex items-center gap-2 text-[16px] font-semibold"><CheckCircle2 className="size-5 text-ok-ink" />{done.report_kind === "aid" ? "Permintaan bantuan diterima" : "Laporan diterima"} · {wib(done.created_at)}</p>
              <p className="mt-1 text-[14px] text-muted">ID <span className="font-mono">{done.id.slice(0, 8)}</span> · status {done.status_label.toLowerCase()} · {done.report_kind === "aid" ? aidPill(done.aid_category, done.people_count) + " · masuk antrean prioritas petugas." : "tampil di peta dan antrean petugas."}</p>
              {done.photo_auth_status && <div className="mt-2"><PhotoBadge status={done.photo_auth_status} score={done.photo_auth_score} /></div>}
              {done.crosscheck && <div className="mt-2"><CrossView c={done.crosscheck} /></div>}
            </div>
          )}
        </div>
        <div className="mt-10 space-y-8 lg:mt-0">
          {(my.length > 0 || queued > 0) && (
            <Sec label="Laporan saya" id="my-reports" aside={queued ? queued + " di antrean offline" : undefined}>
              <ul className="mt-1 divide-y divide-line">{my.map((r) => <li key={r.id} className="py-2.5 text-[13px]"><p className="flex justify-between gap-2"><span className="font-medium">{r.report_kind === "aid" ? aidPill(r.aid_category, r.people_count) : TYPE_LABEL[r.type] + (r.depth_cm ? " · " + r.depth_cm + " cm" : "")}</span><span className={r.status === "verified" || r.status === "resolved" ? "text-ok-ink" : r.status === "rejected" ? "text-danger" : "text-warn-ink"}>{r.status_label}</span></p>
                <p className="text-[12px] text-muted">{wib(r.created_at)} · cek data {r.crosscheck ? r.crosscheck.label.toLowerCase() + " " + r.crosscheck.score + "/100" : "berjalan"}</p></li>)}</ul>
            </Sec>
          )}
          <Sec label="Laporan warga · 7 hari" aside={feed ? feed.length + " laporan" : undefined}>
            {feed === null ? <div className="mt-3 space-y-2"><div className="skel h-12" /><div className="skel h-12" /></div>
              : feed.length === 0 ? <p className="mt-3 text-[14px] text-muted">Belum ada laporan. Laporan pertama Anda tampil di sini.</p>
              : <ul className="mt-1 divide-y divide-line" data-testid="community-feed">{feed.slice(0, 15).map((r) => <li key={r.id} className="py-2.5"><p className="flex justify-between gap-2 text-[13px]"><span className="font-medium">{r.properties.report_kind === "aid" ? aidPill(r.properties.aid_category, r.properties.people_count) : (TYPE_LABEL[r.properties.type] || r.properties.type) + (r.properties.depth_cm ? " · " + r.properties.depth_cm + " cm" : "")}</span><span className="shrink-0 text-[12px] text-muted">{ago(r.properties.created_at)}</span></p>
                  <p className="text-[12px] text-muted">{STATUS[r.properties.status || "pending"] || r.properties.status}{r.properties.verdict ? " · cek data: " + r.properties.verdict.toLowerCase() : ""} · <span className="font-mono">{r.geometry.coordinates[1].toFixed(3)}, {r.geometry.coordinates[0].toFixed(3)}</span></p>{r.properties.text && <p className="mt-0.5 text-[13px]">{r.properties.text}</p>}</li>)}</ul>}
          </Sec>
        </div>
      </div>
    </div>
  );
}
