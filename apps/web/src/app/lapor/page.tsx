"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LocateFixed, Loader2, CheckCircle2 } from "lucide-react";
import { API_ORIGIN } from "@/lib/api";

const TYPES = [["banjir", "Banjir"], ["genangan", "Genangan"], ["longsor", "Longsor"], ["pohon_tumbang", "Pohon tumbang"], ["jalan_putus", "Jalan putus"], ["lainnya", "Lainnya"]] as const;
type Rep = { id: string; geometry: { coordinates: [number, number] }; properties: { type: string; depth_cm: number | null; text: string | null; created_at: string; source: string } };
const wib = (iso: string) => new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(".", ":") + " WIB";

export default function LaporPage() {
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [type, setType] = useState<string>("");
  const [depth, setDepth] = useState(""); const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false); const [locating, setLocating] = useState(false);
  const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState<string | null>(null);
  const [feed, setFeed] = useState<Rep[] | null>(null); const [pbCount, setPbCount] = useState<number | null>(null);

  const load = useCallback(() => {
    fetch(API_ORIGIN + "/api/v2/reports").then((r) => r.json()).then((d) => setFeed(d.features)).catch(() => setFeed([]));
    fetch(API_ORIGIN + "/api/v2/floods").then((r) => r.json()).then((d) => setPbCount(d.reports.features.length)).catch(() => undefined);
  }, []);
  useEffect(() => {
    const u = new URLSearchParams(location.search); const lat = Number(u.get("lat")), lon = Number(u.get("lon"));
    if (lat && lon) setPos({ lat, lon }); load();
  }, [load]);
  const gps = () => { setLocating(true); setErr(null); navigator.geolocation?.getCurrentPosition((p) => { setLocating(false); setPos({ lat: p.coords.latitude, lon: p.coords.longitude }); }, () => { setLocating(false); setErr("Lokasi tidak bisa dibaca. Izinkan akses lokasi, atau pilih titik dari peta."); }, { enableHighAccuracy: true, timeout: 12000 }); };
  const submit = async () => {
    if (!pos) { setErr("Tentukan lokasi dulu: pakai GPS atau pilih titik di peta."); return; }
    if (!type) { setErr("Pilih jenis kejadian."); return; }
    setBusy(true); setErr(null);
    try {
      const r = await fetch(API_ORIGIN + "/api/v2/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: pos.lat, lon: pos.lon, type, depth_cm: depth || null, description: desc }) });
      const b = await r.json(); if (!r.ok) throw new Error(b.detail || "Laporan gagal dikirim.");
      setDone("Laporan terkirim " + wib(b.created_at) + ". Tampil di peta sebagai laporan warga, status menunggu verifikasi."); setType(""); setDepth(""); setDesc(""); load();
    } catch (e) { setErr(e instanceof Error ? e.message : "Laporan gagal dikirim. Coba lagi."); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-5">
      <h1 className="text-xl font-semibold">Laporkan kondisi</h1>
      <p className="mt-1 text-sm text-muted">Laporan tampil langsung di peta untuk warga sekitar. Tanpa akun, tanpa nama. Koordinat dibulatkan ±1 m.</p>
      <div className="mt-5 space-y-5">
        <div>
          <p className="text-sm font-medium">Lokasi</p>
          <div className="mt-2 flex items-center gap-3">
            <button onClick={gps} className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium">{locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" strokeWidth={1.5} />}Pakai GPS</button>
            <span className="min-w-0 font-mono text-[13px] text-muted">{pos ? pos.lat.toFixed(5) + ", " + pos.lon.toFixed(5) : "Belum ada titik"}</span>
          </div>
          <p className="mt-1 text-[12px] text-subtle">Atau ketuk titik di <Link href="/" className="underline underline-offset-4">peta</Link>, lalu pilih "Laporkan kondisi di titik ini".</p>
        </div>
        <fieldset>
          <legend className="text-sm font-medium">Jenis kejadian</legend>
          <div className="mt-2 flex flex-wrap gap-2">{TYPES.map(([k, l]) => <button key={k} aria-pressed={type === k} onClick={() => setType(k)} className={"h-11 rounded-lg px-4 text-sm " + (type === k ? "bg-ink text-surface" : "border border-line bg-surface text-ink")}>{l}</button>)}</div>
        </fieldset>
        <label className="block"><span className="text-sm font-medium">Kedalaman air (cm, opsional)</span>
          <input inputMode="numeric" value={depth} onChange={(e) => setDepth(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="contoh: 40" className="mt-2 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base focus:border-accent focus:outline-none" /></label>
        <label className="block"><span className="text-sm font-medium">Keterangan singkat (opsional)</span>
          <textarea value={desc} onChange={(e) => setDesc(e.target.value.slice(0, 280))} rows={3} placeholder="Contoh: air masuk jalan depan pasar, motor tidak bisa lewat" className="mt-2 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base focus:border-accent focus:outline-none" />
          <span className="block text-right font-mono text-[11px] text-subtle">{desc.length}/280</span></label>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        {done && <p role="status" className="flex gap-2 text-sm text-ok-ink"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />{done}</p>}
        <button onClick={submit} disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-ink text-sm font-medium text-surface disabled:opacity-60">{busy && <Loader2 className="size-4 animate-spin" />}Kirim laporan</button>
      </div>
      <section className="mt-8">
        <div className="flex items-baseline justify-between"><h2 className="text-sm font-semibold">Laporan warga 7 hari</h2>{pbCount != null && <span className="text-[12px] text-subtle">+ {pbCount} laporan PetaBencana.id di peta</span>}</div>
        {feed === null ? <div className="mt-3 space-y-2"><div className="skel h-12" /><div className="skel h-12" /></div>
          : feed.length === 0 ? <p className="mt-2 text-sm text-muted">Belum ada laporan warga lewat MitiGaze dalam 7 hari. Laporan pertama Anda akan muncul di sini.</p>
          : <ul className="mt-2 divide-y divide-line">{feed.map((r) => <li key={r.id} className="py-2.5"><p className="text-sm capitalize">{r.properties.type.replace("_", " ")}{r.properties.depth_cm ? " · " + r.properties.depth_cm + " cm" : ""}</p>
              <p className="text-[12px] text-muted">{wib(r.properties.created_at)} · {r.geometry.coordinates[1].toFixed(3)}, {r.geometry.coordinates[0].toFixed(3)} · menunggu verifikasi</p>{r.properties.text && <p className="mt-0.5 text-[13px]">{r.properties.text}</p>}</li>)}</ul>}
      </section>
    </div>
  );
}
