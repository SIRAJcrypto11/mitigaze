"use client";
import { useCallback, useEffect, useState } from "react";
import { Trash2, Moon, Sun, Monitor, BellRing, Download } from "lucide-react";
import { api, ApiError, type Role } from "@/lib/api";
import { useApp, type ThemePref } from "@/lib/store";
import { Button, ConfirmDialog, Field, Notice, SectionTitle, SW, Toggle, inputCls } from "@/components/ui";

const ROLES: { r: Exclude<Role, "public">; label: string; sub: string }[] = [
  { r: "citizen", label: "Warga", sub: "Terima alert, kirim laporan" }, { r: "volunteer", label: "Relawan RT/RW", sub: "Verifikasi laporan" },
  { r: "official", label: "Petugas BPBD", sub: "Publikasi alert resmi" }, { r: "admin", label: "Admin", sub: "Kelola pengguna & sistem" },
];
interface Loc { id: string; kelurahan: string | null; kotkab: string | null; radius_m: number; is_primary: boolean; label: string | null; kelurahan_code: string; }

function b64ToU8(b: string) { const p = "=".repeat((4 - (b.length % 4)) % 4); const s = atob((b + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, (c) => c.charCodeAt(0)); }

export default function SayaPage() {
  const { theme, setTheme, role, userName, signedIn, demoLogin, applyToken, logout, toast } = useApp();
  const [email, setEmail] = useState(""); const [token, setTok] = useState(""); const [linkSent, setLinkSent] = useState<string | null>(null);
  const [locs, setLocs] = useState<Loc[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "loc" | "account"; id?: string } | null>(null);
  const [pushState, setPushState] = useState<"unknown" | "unsupported" | "denied" | "granted" | "default">("unknown");
  const [installed, setInstalled] = useState(false);
  const [installEvt, setInstallEvt] = useState<Event & { prompt?: () => void } | null>(null);

  const loadLocs = useCallback(async () => { try { setLocs((await api<{ items: Loc[] }>("/api/v1/locations/me")).data.items); } catch { setLocs([]); } }, []);
  useEffect(() => { if (signedIn) loadLocs(); }, [signedIn, loadLocs]);
  useEffect(() => {
    setPushState(!("Notification" in window) || !("serviceWorker" in navigator) ? "unsupported" : (Notification.permission as "denied" | "granted" | "default"));
    setInstalled(window.matchMedia("(display-mode: standalone)").matches);
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  const sendLink = async () => {
    setBusy("link");
    try { const { data } = await api<{ sent: boolean; demo?: boolean; token?: string; to: string }>("/api/v1/auth/magic-link", { method: "POST", json: { email } });
      setLinkSent(data.to); if (data.demo && data.token) { setTok(data.token); toast("Mode demo: token diisi otomatis (email belum dikonfigurasi).", "info"); } else toast("Link masuk dikirim ke " + data.to);
    } catch (e) { toast(e instanceof ApiError ? e.message : "Gagal", "error"); } finally { setBusy(null); }
  };
  const verify = async () => {
    setBusy("verify");
    try { const { data } = await api<{ access_token: string; role: Role }>("/api/v1/auth/verify", { method: "POST", json: { token } }); await applyToken(data.access_token, data.role); toast("Berhasil masuk."); setLinkSent(null); setTok(""); }
    catch (e) { toast(e instanceof ApiError ? e.message : "Gagal", "error"); } finally { setBusy(null); }
  };
  const enablePush = async () => {
    setBusy("push");
    try {
      const perm = await Notification.requestPermission(); setPushState(perm as "granted");
      if (perm !== "granted") { toast("Izin notifikasi ditolak. Aktifkan WhatsApp atau Email sebagai gantinya.", "error"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready;
      const { data } = await api<{ publicKey: string }>("/api/v1/alerts/vapid-public-key");
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(data.publicKey) });
      const j = sub.toJSON();
      await api("/api/v1/alerts/push-subscription", { method: "POST", json: { endpoint: j.endpoint, keys: j.keys } });
      toast("Notifikasi push aktif di perangkat ini.");
    } catch (e) { toast(e instanceof Error ? e.message : "Gagal mengaktifkan push", "error"); } finally { setBusy(null); }
  };
  const updateRadius = async (l: Loc, radius: number) => {
    await api("/api/v1/locations/" + l.id, { method: "DELETE" });
    await api("/api/v1/locations", { method: "POST", json: { kelurahan_code: l.kelurahan_code, radius_m: radius, is_primary: l.is_primary, label: l.label } });
    loadLocs(); toast("Radius diperbarui.");
  };

  return (
    <div className="mx-auto w-full max-w-2xl space-y-8 p-4 lg:p-6">
      <header><h1 className="text-2xl font-semibold">Saya</h1><p className="mt-1 text-sm text-muted">{signedIn ? (userName || "Pengguna") + " · peran " + role : "Belum masuk"}</p></header>

      <section className="space-y-3">
        <SectionTitle>Masuk cepat untuk juri</SectionTitle>
        <div className="grid grid-cols-2 gap-2" data-testid="role-switcher">
          {ROLES.map((x) => (
            <button key={x.r} onClick={async () => { setBusy(x.r); try { await demoLogin(x.r); toast("Masuk sebagai " + x.label); } catch { toast("Gagal masuk", "error"); } finally { setBusy(null); } }}
              aria-pressed={role === x.r} className={"motion min-h-14 rounded-md border px-3 py-2 text-left " + (role === x.r ? "border-accent bg-accent/10" : "border-line hover:bg-surface")}>
              <span className="block text-sm font-medium">{x.label}{busy === x.r ? "…" : ""}</span><span className="block text-xs text-muted">{x.sub}</span>
            </button>
          ))}
        </div>
        {!signedIn && (
          <div className="space-y-2 pt-2">
            <Field label="Atau masuk dengan email" hint="Kami kirim link sekali pakai (berlaku 15 menit)"><input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@email.com" /></Field>
            <Button onClick={sendLink} loading={busy === "link"} disabled={!email.includes("@")}>Kirim link masuk</Button>
            {linkSent && <div className="flex gap-2"><input aria-label="Token" className={inputCls} value={token} onChange={(e) => setTok(e.target.value)} placeholder="Token dari email" /><Button variant="primary" onClick={verify} loading={busy === "verify"}>Masuk</Button></div>}
          </div>
        )}
        {signedIn && <Button variant="ghost" onClick={logout}>Keluar</Button>}
      </section>

      {signedIn && (
        <section className="space-y-3">
          <SectionTitle>Lokasi tersimpan</SectionTitle>
          {locs.length === 0 ? <p className="text-sm text-muted">Belum ada lokasi. Tambahkan dari halaman Alerts.</p> : locs.map((l) => (
            <div key={l.id} className="border-b border-line pb-3">
              <div className="flex items-center justify-between gap-2"><div><p className="text-sm font-medium">{l.label || l.kelurahan}{l.is_primary && <span className="ml-2 text-xs text-muted">utama</span>}</p><p className="text-xs text-muted">{l.kotkab}</p></div>
                <button aria-label="Hapus lokasi" onClick={() => setConfirm({ kind: "loc", id: l.id })} className="motion inline-flex size-11 items-center justify-center rounded-md hover:bg-raised"><Trash2 className="size-4" strokeWidth={SW} /></button></div>
              <label className="mt-1 block text-xs text-muted">Radius <span className="num">{l.radius_m >= 1000 ? (l.radius_m / 1000).toFixed(1) + " km" : l.radius_m + " m"}</span>
                <input type="range" min={100} max={50000} step={100} defaultValue={l.radius_m} onMouseUp={(e) => updateRadius(l, +(e.target as HTMLInputElement).value)} onTouchEnd={(e) => updateRadius(l, +(e.target as HTMLInputElement).value)} className="h-11 w-full accent-[var(--accent)]" /></label>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <SectionTitle>Tampilan</SectionTitle>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tema" data-testid="theme-toggle">
          {([["light", "Terang", Sun], ["dark", "Gelap", Moon], ["system", "Sistem", Monitor]] as [ThemePref, string, typeof Moon][]).map(([k, l, I]) => (
            <button key={k} role="radio" aria-checked={theme === k} data-theme-option={k} onClick={() => setTheme(k)} className={"motion flex min-h-11 items-center justify-center gap-2 rounded-md border text-sm " + (theme === k ? "border-accent bg-accent/10 font-medium" : "border-line")}><I className="size-4" strokeWidth={SW} />{l}</button>
          ))}
        </div>
        <p className="text-xs text-muted">Default: Terang.</p>
        <LowData />
      </section>

      <section className="space-y-3">
        <SectionTitle>Perangkat ini</SectionTitle>
        <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-medium">Notifikasi push</p><p className="text-xs text-muted">{pushState === "granted" ? "Diizinkan" : pushState === "denied" ? "Ditolak di pengaturan browser — gunakan WhatsApp/Email" : pushState === "unsupported" ? "Tidak didukung browser ini" : "Belum diaktifkan"}</p></div>
          <Button onClick={enablePush} loading={busy === "push"} disabled={!signedIn || pushState === "unsupported" || pushState === "denied"}><BellRing className="size-4" strokeWidth={SW} />Aktifkan</Button></div>
        <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-medium">Aplikasi (PWA)</p><p className="text-xs text-muted">{installed ? "Terpasang" : installEvt ? "Siap dipasang" : "Pasang lewat menu browser: Tambahkan ke layar utama"}</p></div>
          <Button disabled={!installEvt} onClick={() => installEvt?.prompt?.()}><Download className="size-4" strokeWidth={SW} />Pasang</Button></div>
        {pushState === "denied" && <Notice tone="warn">Izin notifikasi ditolak. Anda tetap menerima alert lewat WhatsApp/Email dan di feed Alerts.</Notice>}
      </section>

      {signedIn && (
        <section className="space-y-3">
          <SectionTitle>Privasi</SectionTitle>
          <p className="text-sm text-muted">Lokasi hanya dipakai untuk geofence peringatan. Nomor dan email dienkripsi.</p>
          <Button variant="danger" onClick={() => setConfirm({ kind: "account" })}>Hapus akun & semua data</Button>
        </section>
      )}

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={busy === "del"}
        title={confirm?.kind === "account" ? "Hapus akun?" : "Hapus lokasi?"}
        body={confirm?.kind === "account" ? "Akun, lokasi, preferensi, kontak keluarga, dan langganan push akan dihapus permanen. Tindakan ini tidak bisa dibatalkan." : "Anda tidak akan menerima peringatan untuk lokasi ini lagi."}
        confirmLabel={confirm?.kind === "account" ? "Hapus permanen" : "Hapus lokasi"}
        onConfirm={async () => {
          setBusy("del");
          try { if (confirm?.kind === "account") { await api("/api/v1/auth/me", { method: "DELETE" }); logout(); toast("Akun dihapus.", "info"); } else if (confirm?.id) { await api("/api/v1/locations/" + confirm.id, { method: "DELETE" }); loadLocs(); toast("Lokasi dihapus.", "info"); } }
          catch (e) { toast(e instanceof ApiError ? e.message : "Gagal", "error"); } finally { setBusy(null); setConfirm(null); }
        }} />
    </div>
  );
}


/** Plan 74: low-data mode — fewer map layers, slower polling, no photos. */
function LowData() {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(localStorage.getItem("mg:lowdata") === "1"); }, []);
  return (
    <div data-testid="lowdata"><Toggle checked={on} onChange={(v: boolean) => { setOn(v); localStorage.setItem("mg:lowdata", v ? "1" : "0"); }} label="Hemat data" sub="Teks dan poligon dulu, foto ditunda." /></div>
  );
}
