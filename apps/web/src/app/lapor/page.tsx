"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { LocateFixed, Loader2, CloudOff, Waves, Droplets, Mountain, Activity, TreePine, Construction, CircleHelp, CheckCircle2, type LucideIcon } from "lucide-react";
import { API_ORIGIN } from "@/lib/api";
import { enqueue, listQueued, flushQueue } from "@/lib/offlineQueue";
import { j, wib, ago, PageHead, Sec, CrossView, TYPE_LABEL, btnPri, btnSec, field, type Rep } from "@/lib/v3";
import { CameraCapture, type CapturedPhoto } from "@/components/CameraCapture";
import { PhotoBadge } from "@/lib/photo";

const PinPicker = dynamic(() => import("@/components/PinPicker"), { ssr: false, loading: () => <div className="skel h-56 w-full" /> });
const TYPES = ["banjir", "genangan", "longsor", "gempa", "pohon_tumbang", "jalan_putus", "lainnya"];
const TYPE_ICON: Record<string, LucideIcon> = { banjir: Waves, genangan: Droplets, longsor: Mountain, gempa: Activity, pohon_tumbang: TreePine, jalan_putus: Construction, lainnya: CircleHelp };
type Feed = { id: string; geometry: { coordinates: [number, number] }; properties: { type: string; depth_cm: number | null; text: string | null; created_at: string; status?: string; verdict?: string | null } };
const STATUS: Record<string, string> = { pending: "menunggu verifikasi", field_confirmed: "dikonfirmasi relawan", verified: "terverifikasi", flagged: "ditandai petugas", resolved: "selesai" };
const mine = (): string[] => { try { return JSON.parse(localStorage.getItem("mg:myreports") || "[]"); } catch { return []; } };
const send = async (p: Record<string, unknown>) => { const r = await j<Rep>("/api/v2/reports", { method: "POST", json: p }); localStorage.setItem("mg:myreports", JSON.stringify([r.id, ...mine().filter((x) => x !== r.id)].slice(0, 20))); return r; };

export default function LaporPage() {
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [type, setType] = useState(""); const [depth, setDepth] = useState(""); const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false); const [locating, setLocating] = useState(false);
  const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState<Rep | null>(null); const [queuedMsg, setQueuedMsg] = useState<string | null>(null);
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null); const [feed, setFeed] = useState<Feed[] | null>(null); const [my, setMy] = useState<Rep[]>([]); const [queued, setQueued] = useState(0);

  const load = useCallback(() => {
    fetch(API_ORIGIN + "/api/v2/reports").then((r) => r.json()).then((d) => setFeed(d.features)).catch(() => setFeed((f) => f ?? []));
    const ids = mine(); if (ids.length) j<{ items: Rep[] }>("/api/v3/reports/lookup?ids=" + ids.join(",")).then((d) => setMy(d.items.sort((a, b) => b.created_at.localeCompare(a.created_at)))).catch(() => undefined);
    listQueued().then((q) => setQueued(q.length)).catch(() => undefined);
  }, []);
  const flush = useCallback(async () => { if (!navigator.onLine) return; const n = await flushQueue(async (p) => { await send(p); }).catch(() => 0); if (n) { setQueuedMsg(n + " laporan dari antrean offline terkirim."); load(); } }, [load]);
  useEffect(() => {
    const u = new URLSearchParams(location.search); const lat = Number(u.get("lat")), lon = Number(u.get("lon"));
    if (lat && lon) setPos({ lat, lon }); load(); flush();
    window.addEventListener("online", flush); const t = setInterval(load, 30_000);
    return () => { window.removeEventListener("online", flush); clearInterval(t); };
  }, [load, flush]);
  const gps = () => { setLocating(true); setErr(null); navigator.geolocation?.getCurrentPosition((p) => { setLocating(false); setPos({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }); }, () => { setLocating(false); setErr("Lokasi tidak terbaca. Izinkan akses lokasi atau ketuk titik di peta."); }, { enableHighAccuracy: true, timeout: 12000 }); };
  const submit = async () => {
    if (!pos) { setErr("Tentukan lokasi: pakai GPS atau ketuk peta."); return; }
    if (!type) { setErr("Pilih jenis kejadian."); return; }
    setBusy(true); setErr(null); setDone(null); setQueuedMsg(null);
    const payload: Record<string, unknown> = { lat: pos.lat, lon: pos.lon, type, depth_cm: depth || null, description: desc, client_id: crypto.randomUUID(), ...(photo ? { photo: photo.dataUrl, photo_attestation: photo.attestation, photo_original_head: photo.originalHead || null } : {}) };
    const offline = async () => { await enqueue({ ...payload, queued_at: new Date().toISOString() }); setQueued((q) => q + 1); setQueuedMsg("Tersimpan di perangkat" + (photo ? " beserta foto" : "") + ". Terkirim otomatis saat online."); setType(""); setDepth(""); setDesc(""); setPhoto(null); };
    try {
      if (!navigator.onLine) await offline();
      else { const r = await send(payload); setDone(r); setType(""); setDepth(""); setDesc(""); setPhoto(null); load(); }
    } catch (e) { const m = e instanceof Error ? e.message : ""; if (/fetch|network|Failed/i.test(m)) await offline(); else setErr(m || "Laporan gagal dikirim. Periksa koneksi."); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Lapor" title="Laporkan kondisi" sub="Tanpa akun dan tanpa nama. Lokasi, foto kamera langsung, dan kondisi dicek otomatis terhadap Sentinel, hujan, dan laporan sekitar, lalu ditinjau petugas." />
      <div className="mt-6 gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="space-y-6">
          <Sec label="1. Pilih lokasi">
            <div className="mt-3"><PinPicker pos={pos} onPick={setPos} /></div>
            <div className="mt-2 flex items-center gap-3">
              <button onClick={gps} className={btnSec + " shrink-0 whitespace-nowrap"}>{locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" strokeWidth={1.75} />}Pakai GPS</button>
              <span className="min-w-0 text-[14px] leading-snug tabular-nums text-muted" data-testid="coords">{pos ? pos.lat.toFixed(5) + ", " + pos.lon.toFixed(5) : "Ketuk peta untuk menaruh pin"}</span>
            </div>
          </Sec>
          <Sec label="2. Jenis kejadian">
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Jenis kejadian">{TYPES.map((k) => { const I = TYPE_ICON[k]; const on = type === k; return <button key={k} role="radio" aria-checked={on} onClick={() => setType(k)} data-testid="type-tile" className={"motion press flex min-h-[52px] items-center gap-2.5 rounded-xl px-3 text-left text-[15px] " + (on ? "bg-accent/10 font-medium text-ink ring-2 ring-inset ring-accent" : "bg-surface text-ink ring-1 ring-inset ring-line hover:bg-raised")}><I className={"size-5 shrink-0 " + (on ? "text-accent" : "text-muted")} strokeWidth={1.75} /><span className="min-w-0 leading-tight">{TYPE_LABEL[k]}</span></button>; })}</div>
            <div className="mt-4 grid gap-4 sm:grid-cols-[140px_1fr]">
              <label className="block"><span className="text-[14px] font-medium">Kedalaman air</span><span className="relative mt-1.5 block"><input inputMode="numeric" aria-label="Kedalaman air dalam cm" value={depth} onChange={(e) => setDepth(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="0" className={field + " pr-10 font-mono"} /><span className="pointer-events-none absolute right-3 top-3 text-[13px] text-subtle">cm</span></span></label>
              <label className="block"><span className="text-[14px] font-medium">Keterangan <span className="font-normal text-subtle">opsional · {desc.length}/280</span></span>
                <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 280))} rows={2} placeholder="Air masuk jalan depan pasar, motor tidak bisa lewat" className={field + " mt-1.5 h-auto py-2"} /></label>
            </div>
          </Sec>
          <Sec label="3. Foto kondisi langsung" aside="opsional" id="photo-step">
            <div className="mt-3"><CameraCapture value={photo} onChange={setPhoto} /></div>
          </Sec>
          {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
          {queuedMsg && <p role="status" className="flex items-center gap-2 text-[14px] text-warn-ink" data-testid="queued-msg"><CloudOff className="size-4" />{queuedMsg}</p>}
          <button onClick={submit} disabled={busy} className={btnPri + " h-12 w-full"} data-testid="submit">{busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Mengirim dan mengecek data satelit" : "Kirim laporan"}</button>
          {done && (
            <div role="status" className="card p-4" data-testid="report-done">
              <p className="flex items-center gap-2 text-[16px] font-semibold"><CheckCircle2 className="size-5 text-ok-ink" />Laporan diterima · {wib(done.created_at)}</p>
              <p className="mt-1 text-[14px] text-muted">ID <span className="font-mono">{done.id.slice(0, 8)}</span> · status {done.status_label.toLowerCase()} · tampil di peta dan antrean petugas.</p>
              {done.photo_auth_status && <div className="mt-2"><PhotoBadge status={done.photo_auth_status} score={done.photo_auth_score} /></div>}
              {done.crosscheck && <div className="mt-2"><CrossView c={done.crosscheck} /></div>}
            </div>
          )}
        </div>
        <div className="mt-10 space-y-8 lg:mt-0">
          {(my.length > 0 || queued > 0) && (
            <Sec label="Laporan saya" id="my-reports" aside={queued ? queued + " di antrean offline" : undefined}>
              <ul className="mt-1 divide-y divide-line">{my.map((r) => <li key={r.id} className="py-2.5 text-[13px]"><p className="flex justify-between gap-2"><span className="font-medium">{TYPE_LABEL[r.type]}{r.depth_cm ? " · " + r.depth_cm + " cm" : ""}</span><span className={r.status === "verified" || r.status === "resolved" ? "text-ok-ink" : r.status === "rejected" ? "text-danger" : "text-warn-ink"}>{r.status_label}</span></p>
                <p className="text-[12px] text-muted">{wib(r.created_at)} · cek data {r.crosscheck ? r.crosscheck.label.toLowerCase() + " " + r.crosscheck.score + "/100" : "berjalan"}</p></li>)}</ul>
            </Sec>
          )}
          <Sec label="Laporan warga · 7 hari" aside={feed ? feed.length + " laporan" : undefined}>
            {feed === null ? <div className="mt-3 space-y-2"><div className="skel h-12" /><div className="skel h-12" /></div>
              : feed.length === 0 ? <p className="mt-3 text-[14px] text-muted">Belum ada laporan. Laporan pertama Anda tampil di sini.</p>
              : <ul className="mt-1 divide-y divide-line" data-testid="community-feed">{feed.slice(0, 15).map((r) => <li key={r.id} className="py-2.5"><p className="flex justify-between gap-2 text-[13px]"><span className="font-medium">{TYPE_LABEL[r.properties.type] || r.properties.type}{r.properties.depth_cm ? " · " + r.properties.depth_cm + " cm" : ""}</span><span className="shrink-0 text-[12px] text-muted">{ago(r.properties.created_at)}</span></p>
                  <p className="text-[12px] text-muted">{STATUS[r.properties.status || "pending"] || r.properties.status}{r.properties.verdict ? " · cek data: " + r.properties.verdict.toLowerCase() : ""} · <span className="font-mono">{r.geometry.coordinates[1].toFixed(3)}, {r.geometry.coordinates[0].toFixed(3)}</span></p>{r.properties.text && <p className="mt-0.5 text-[13px]">{r.properties.text}</p>}</li>)}</ul>}
          </Sec>
        </div>
      </div>
    </div>
  );
}
