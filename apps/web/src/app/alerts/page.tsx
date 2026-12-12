"use client";
import { useCallback, useEffect, useState } from "react";
import { MapPin, Smartphone, MessageCircle, Mail, Trash2, UserPlus } from "lucide-react";
import { api, ApiError, fmtWib, type Alert, type Kelurahan } from "@/lib/api";
import { useApp } from "@/lib/store";
import { Button, ConfirmDialog, EmptyState, ErrorState, Field, ListSkeleton, Notice, SectionTitle, StatusDot, SW, Toggle, inputCls } from "@/components/ui";
import { LoginGate } from "@/components/LoginGate";
import { API_ORIGIN } from "@/lib/api";
import Link from "next/link";

type Live = { location: { name: string; detail: string }; risk: { score: number; level: "normal" | "waspada" | "siaga" | "bahaya"; label: string; computed_at: string }; ai: { headline: string; actions: string[]; mode: string } };
type Qk = { id: string; magnitude: number; location: string; occurred_at: string; depth_km: number; felt: string | null; tsunami: string | null };

const FILTERS = [["semua", "Semua"], ["bahaya", "Bahaya"], ["siaga", "Siaga"], ["waspada", "Waspada"]] as const;
const CH_ICON = { push: Smartphone, whatsapp: MessageCircle, email: Mail };

export default function AlertsPage() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("semua");
  const [items, setItems] = useState<Alert[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const [qk, setQk] = useState<Qk[] | null>(null);
  useEffect(() => {
    let pt = { lat: -6.225, lon: 106.87 }; try { const s = JSON.parse(localStorage.getItem("mg:pt") || "null"); if (s?.lat) pt = s; } catch {}
    fetch(API_ORIGIN + "/api/v2/point?lat=" + pt.lat.toFixed(4) + "&lon=" + pt.lon.toFixed(4)).then((r) => r.json()).then(setLive).catch(() => undefined);
    fetch(API_ORIGIN + "/api/v2/quakes").then((r) => r.json()).then((d) => setQk(d.items.filter((x: Qk) => x.felt || x.magnitude >= 5).slice(0, 8))).catch(() => setQk([]));
  }, []);
  const load = useCallback(async () => {
    setErr(null);
    try { const r = await api<{ items: Alert[] }>("/api/v1/alerts?limit=100"); setItems(r.data.items); setStale(r.stale); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Gagal memuat"); }
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  const shown = (items || []).filter((a) => filter === "semua" || a.level === filter);

  return (
    <div className="mx-auto w-full max-w-5xl gap-8 p-4 lg:grid lg:grid-cols-[1fr_340px] lg:p-6">
      <section>
        <h1 className="text-2xl font-semibold">Peringatan</h1>
        <p className="mt-1 text-sm text-muted">Dalam geofence Anda · urut keparahan.</p>
        {live && (
          <div className="mt-4 rounded-xl border border-line bg-surface p-4" data-testid="live-status">
            <div className="flex items-baseline justify-between gap-3"><p className="text-sm font-medium">{live.location.name} <span className="font-normal text-muted">· {live.location.detail}</span></p><span className="font-mono text-sm tabular-nums">{Math.round(live.risk.score)}/100</span></div>
            <div className="mt-1"><StatusDot level={live.risk.level} /></div>
            <p className="mt-2 text-sm">{live.ai.headline}</p>
            <ul className="mt-2 space-y-1 text-sm text-muted">{live.ai.actions.map((a) => <li key={a}>{a}</li>)}</ul>
            <p className="mt-2 text-[12px] text-subtle">Data live, dihitung {fmtWib(live.risk.computed_at)} · {live.ai.mode} · <Link href="/" className="underline underline-offset-4">rincian di peta</Link></p>
          </div>
        )}
        <h2 className="mt-6 text-sm font-semibold">Gempa signifikan BMKG (M5+ atau dirasakan)</h2>
        {qk === null ? <ListSkeleton rows={2} /> : qk.length === 0 ? <p className="mt-2 text-sm text-muted">Tidak ada gempa signifikan di daftar BMKG terbaru.</p> : (
          <ul className="mt-1 divide-y divide-line" data-testid="quake-alerts">{qk.map((x) => <li key={x.id} className="py-3"><p className="text-sm"><span className="font-mono font-medium">M{x.magnitude.toFixed(1)}</span> · {x.location}</p><p className="text-[12px] text-muted">{fmtWib(x.occurred_at)} · kedalaman {x.depth_km} km{x.felt ? " · dirasakan " + x.felt : ""}{x.tsunami ? " · " + x.tsunami : ""}</p></li>)}</ul>
        )}
        <h2 className="mt-6 text-sm font-semibold">Peringatan banjir di geofence Anda</h2>
        <div className="mt-4 flex gap-1.5 overflow-x-auto" role="tablist">
          {FILTERS.map(([k, l]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={"motion h-9 shrink-0 rounded-md border px-3 text-sm " + (filter === k ? "border-ink/40 bg-raised font-medium" : "border-line text-muted")}>{l}</button>
          ))}
        </div>
        {stale && <div className="mt-3"><Notice tone="warn">Mode offline. Data terakhir ditampilkan.</Notice></div>}
        <div className="mt-2">
          {err ? <div className="mt-3"><ErrorState message={err} onRetry={load} /></div> : items === null ? <ListSkeleton /> : shown.length === 0 ? <EmptyState title="Tidak ada peringatan aktif" body="Wilayah Anda aman saat ini." /> : (
            <ul className="divide-y divide-line" data-testid="alert-list">
              {shown.map((a) => (
                <li key={a.id} className="appear py-4">
                  <div className="flex items-center justify-between gap-3"><StatusDot level={a.level} /><span className="num text-xs text-muted">{fmtWib(a.starts_at)} · #{a.sequence}</span></div>
                  <h3 className="mt-1.5 text-base font-semibold">{a.title}</h3>
                  <p className="mt-1 text-sm">{a.message_short}</p>
                  <details className="mt-1 text-sm text-muted"><summary className="motion inline-flex min-h-11 cursor-pointer items-center text-ink">Detail lengkap</summary><p className="pb-2">{a.message_long}</p></details>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    {a.evacuation_point && <span className="inline-flex items-center gap-1.5 text-ink"><MapPin className="size-4 text-success" strokeWidth={SW} />{a.evacuation_point.name}</span>}
                    <span className="inline-flex items-center gap-2">{(a.level === "waspada" ? ["push"] : ["push", "whatsapp", "email"]).map((c) => { const I = CH_ICON[c as keyof typeof CH_ICON]; return <span key={c} className="inline-flex items-center gap-1"><I className="size-3.5" strokeWidth={SW} />{c === "push" ? "Push" : c === "whatsapp" ? "WhatsApp" : "Email"}</span>; })}</span>
                    <span>{a.source === "official" ? "Resmi BPBD" : "Otomatis MitiGaze"}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      <SubscribePanel />
    </div>
  );
}

interface Sub { subscribed: boolean; channels?: Record<string, boolean>; min_level?: string; quiet_start?: string | null; quiet_end?: string | null; push_devices?: number; family?: { id: string; name: string; phone: string; opted_in: boolean }[]; }

function SubscribePanel() {
  const { signedIn, toast } = useApp();
  const [sub, setSub] = useState<Sub | null>(null);
  const [ch, setCh] = useState({ push: true, whatsapp: false, email: false });
  const [minLevel, setMinLevel] = useState("waspada");
  const [quiet, setQuiet] = useState({ s: "", e: "" });
  const [phone, setPhone] = useState("");
  const [kq, setKq] = useState(""); const [kres, setKres] = useState<Kelurahan[]>([]); const [kel, setKel] = useState<Kelurahan | null>(null);
  const [radius, setRadius] = useState(2000);
  const [fam, setFam] = useState({ name: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async () => {
    try { const { data } = await api<Sub>("/api/v1/alerts/subscribe"); setSub(data); if (data.channels) setCh({ push: !!data.channels.push, whatsapp: !!data.channels.whatsapp, email: !!data.channels.email }); if (data.min_level) setMinLevel(data.min_level); setQuiet({ s: data.quiet_start?.slice(0, 5) || "", e: data.quiet_end?.slice(0, 5) || "" }); } catch { setSub({ subscribed: false }); }
  }, []);
  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);
  useEffect(() => { if (kq.length < 2) { setKres([]); return; } const t = setTimeout(() => api<{ items: Kelurahan[] }>("/api/v1/locations/search?q=" + encodeURIComponent(kq)).then((r) => setKres(r.data.items.slice(0, 6))).catch(() => undefined), 220); return () => clearTimeout(t); }, [kq]);

  if (!signedIn) return <aside className="mt-8 lg:mt-0"><SectionTitle>Langganan peringatan</SectionTitle><div className="mt-3"><LoginGate why="Masuk untuk memilih lokasi dan channel peringatan Anda." /></div></aside>;

  const save = async () => {
    setBusy(true);
    try {
      if (kel) await api("/api/v1/locations", { method: "POST", json: { kelurahan_code: kel.adm4, radius_m: radius } });
      await api("/api/v1/alerts/subscribe", { method: "POST", json: { channels: ch, min_level: minLevel, quiet_start: quiet.s || null, quiet_end: quiet.e || null, ...(phone ? { phone } : {}) } });
      toast("Langganan disimpan. Anda akan menerima peringatan untuk lokasi Anda."); setKel(null); await load();
    } catch (e) { toast(e instanceof ApiError ? e.message : "Gagal menyimpan", "error"); } finally { setBusy(false); }
  };

  return (
    <aside className="mt-8 space-y-4 lg:mt-0" data-testid="subscribe-panel">
      <SectionTitle aside={<span className="text-xs">{sub?.subscribed ? <span className="text-success">● Aktif</span> : <span className="text-muted">Belum aktif</span>}</span>}>Langganan peringatan</SectionTitle>
      <Field label="Kelurahan" hint={kel ? kel.kecamatan + " · " + kel.kotkab : "Lokasi tersimpan dikelola di halaman Saya"}>
        <input className={inputCls} value={kel ? kel.kelurahan : kq} onChange={(e) => { setKel(null); setKq(e.target.value); }} placeholder="Cari kelurahan" />
      </Field>
      {!kel && kres.length > 0 && <ul className="-mt-2 rounded-md border border-line">{kres.map((k) => <li key={k.adm4}><button className="motion min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => { setKel(k); setKres([]); }}>{k.kelurahan} <span className="text-muted">· {k.kotkab}</span></button></li>)}</ul>}
      <Field label={"Radius geofence: " + (radius >= 1000 ? (radius / 1000).toFixed(1) + " km" : radius + " m")}><input type="range" min={100} max={10000} step={100} value={radius} onChange={(e) => setRadius(+e.target.value)} className="h-11 w-full accent-[var(--accent)]" /></Field>
      <div className="divide-y divide-line border-y border-line">
        <Toggle checked={ch.push} onChange={(v) => setCh({ ...ch, push: v })} label="Push di perangkat ini" sub="Gratis, paling cepat" />
        <Toggle checked={ch.whatsapp} onChange={(v) => setCh({ ...ch, whatsapp: v })} label="WhatsApp" sub="Siaga ke atas" />
        <Toggle checked={ch.email} onChange={(v) => setCh({ ...ch, email: v })} label="Email" sub="Siaga ke atas" />
      </div>
      {ch.whatsapp && <Field label="Nomor WhatsApp" hint="Format +62…"><input className={inputCls} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+6281234567890" /></Field>}
      <Field label="Level minimal"><select className={inputCls} value={minLevel} onChange={(e) => setMinLevel(e.target.value)}><option value="waspada">Waspada</option><option value="siaga">Siaga</option><option value="bahaya">Bahaya</option></select></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Jam diam mulai"><input type="time" className={inputCls} value={quiet.s} onChange={(e) => setQuiet({ ...quiet, s: e.target.value })} /></Field><Field label="Selesai"><input type="time" className={inputCls} value={quiet.e} onChange={(e) => setQuiet({ ...quiet, e: e.target.value })} /></Field></div>
      <p className="-mt-2 text-xs text-muted">Peringatan Bahaya tetap dikirim saat jam diam.</p>
      <Button variant="primary" className="w-full" onClick={save} loading={busy}>Simpan langganan</Button>

      <SectionTitle>Kontak keluarga ({sub?.family?.length ?? 0}/3)</SectionTitle>
      {(sub?.family || []).map((f) => (
        <div key={f.id} className="flex items-center justify-between gap-2 text-sm"><span>{f.name} <span className="num text-muted">{f.phone}</span></span>
          <span className="flex items-center gap-2"><span className={"text-xs " + (f.opted_in ? "text-success" : "text-accent")}>{f.opted_in ? "● Opt-in" : "● Menunggu"}</span>
            <button aria-label={"Hapus " + f.name} className="motion inline-flex size-11 items-center justify-center rounded-md hover:bg-raised" onClick={async () => { await api("/api/v1/alerts/family/" + f.id, { method: "DELETE" }); load(); }}><Trash2 className="size-4" strokeWidth={SW} /></button></span></div>
      ))}
      {(sub?.family?.length ?? 0) < 3 && (
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <input aria-label="Nama keluarga" className={inputCls} placeholder="Nama" value={fam.name} onChange={(e) => setFam({ ...fam, name: e.target.value })} />
          <input aria-label="Nomor keluarga" className={inputCls} placeholder="+62…" inputMode="tel" value={fam.phone} onChange={(e) => setFam({ ...fam, phone: e.target.value })} />
          <Button aria-label="Tambah keluarga" onClick={async () => { try { await api("/api/v1/alerts/family", { method: "POST", json: fam }); setFam({ name: "", phone: "" }); toast("Undangan opt-in dibuat. Keluarga harus mengonfirmasi sendiri."); load(); } catch (e) { toast(e instanceof ApiError ? e.message : "Gagal", "error"); } }}><UserPlus className="size-4" strokeWidth={SW} /></Button>
        </div>
      )}
      {sub?.subscribed && <Button variant="ghost" className="w-full text-danger" onClick={() => setConfirm(true)}>Berhenti berlangganan</Button>}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="Berhenti berlangganan?" body="Anda tidak akan menerima peringatan lagi di semua channel. Lokasi tersimpan tetap ada." confirmLabel="Berhenti"
        onConfirm={async () => { await api("/api/v1/alerts/subscribe", { method: "DELETE" }); setConfirm(false); toast("Langganan dihentikan.", "info"); load(); }} />
    </aside>
  );
}
