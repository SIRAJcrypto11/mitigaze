"use client";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api, ApiError, type Kelurahan } from "@/lib/api";
import { useApp } from "@/lib/store";
import { Button, ConfirmDialog, Field, SectionTitle, SW, inputCls } from "@/components/ui";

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

export function Publish() {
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

