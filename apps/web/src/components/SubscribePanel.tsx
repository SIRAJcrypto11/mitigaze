"use client";
import { useCallback, useEffect, useState } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { api, ApiError, type Kelurahan } from "@/lib/api";
import { useApp } from "@/lib/store";
import { Button, ConfirmDialog, Field, SectionTitle, SW, Toggle, inputCls } from "@/components/ui";
import { LoginGate } from "@/components/LoginGate";

interface Sub { subscribed: boolean; channels?: Record<string, boolean>; min_level?: string; quiet_start?: string | null; quiet_end?: string | null; push_devices?: number; family?: { id: string; name: string; phone: string; opted_in: boolean }[]; }

export function SubscribePanel() {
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
