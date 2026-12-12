"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Trash2, Moon, Sun, Monitor, Loader2 } from "lucide-react";
import { api, ApiError, type Role, type Kelurahan } from "@/lib/api";
import { useApp, RANK, type ThemePref } from "@/lib/store";
import { listQueued } from "@/lib/offlineQueue";
import { ConfirmDialog, Toggle } from "@/components/ui";
import { PageHead, Sec, ago, ROLE_LABEL, btnPri, btnSec, field } from "@/lib/v3";
import { DevCredit } from "@/components/About";
import { startTour } from "@/components/OnboardingTour";
import { LoginPanel } from "@/components/LoginPanel";

const ROLES: { r: Exclude<Role, "public">; can: string; staff?: boolean }[] = [
  { r: "citizen", can: "Kirim laporan, simpan lokasi, langganan peringatan" }, { r: "volunteer", can: "Konfirmasi laporan di lapangan" },
  { r: "official", can: "Verifikasi, tandai, tolak laporan; publikasi alert", staff: true }, { r: "admin", can: "Semua hak petugas + selesaikan laporan, lihat audit", staff: true },
  { r: "owner", can: "Ringkasan sistem, pengguna per peran, kesehatan sumber", staff: true },
];
interface Loc { id: string; kelurahan: string | null; kotkab: string | null; radius_m: number; is_primary: boolean; label: string | null; kelurahan_code: string }

export default function SayaPage() {
  const { theme, setTheme, role, userName, signedIn, demoLogin, logout, toast, online } = useApp();
  const [code, setCode] = useState(""); const [busy, setBusy] = useState<string | null>(null); const [pick, setPick] = useState<Exclude<Role, "public"> | null>(null);
  const [locs, setLocs] = useState<Loc[]>([]); const [q, setQ] = useState(""); const [res, setRes] = useState<Kelurahan[]>([]);
  const [queued, setQueued] = useState(0); const [lastSync, setLastSync] = useState<string | null>(null); const [confirm, setConfirm] = useState(false); const [low, setLow] = useState(false);
  const loadLocs = useCallback(async () => { try { setLocs((await api<{ items: Loc[] }>("/api/v1/locations/me")).data.items); } catch { setLocs([]); } }, []);
  useEffect(() => { if (signedIn) loadLocs(); }, [signedIn, loadLocs]);
  useEffect(() => { listQueued().then((x) => setQueued(x.length)).catch(() => undefined); setLastSync(localStorage.getItem("mg:last-sync")); setLow(localStorage.getItem("mg:lowdata") === "1"); }, []);
  useEffect(() => { if (q.length < 2) { setRes([]); return; } const t = setTimeout(() => api<{ items: Kelurahan[] }>("/api/v1/locations/search?q=" + encodeURIComponent(q)).then((r) => setRes(r.data.items.slice(0, 6))).catch(() => undefined), 220); return () => clearTimeout(t); }, [q]);

  const login = async (r: Exclude<Role, "public">) => {
    const staff = ROLES.find((x) => x.r === r)?.staff; if (staff && !code) { setPick(r); return; }
    setBusy(r); try { await demoLogin(r, staff ? code : undefined); toast("Masuk sebagai " + ROLE_LABEL[r] + "."); setPick(null); } catch (e) { toast(e instanceof Error ? e.message : "Gagal masuk", "error"); } finally { setBusy(null); }
  };
  const addLoc = async (k: Kelurahan) => { try { await api("/api/v1/locations", { method: "POST", json: { kelurahan_code: k.adm4, radius_m: 2000 } }); setQ(""); setRes([]); loadLocs(); toast("Lokasi " + k.kelurahan + " dipantau."); } catch (e) { toast(e instanceof ApiError ? e.message : "Gagal", "error"); } };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Profil" title={signedIn ? (userName || "Pengguna") : "Profil"} sub={signedIn ? "Peran aktif: " + ROLE_LABEL[role] + ". Setiap tindakan dicatat di audit log." : "Belum masuk. Peta, peringatan, dan lapor tetap bisa dipakai tanpa akun."}
        aside={signedIn ? <button onClick={logout} className={btnSec}>Keluar</button> : undefined} />
      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <div className="space-y-8">
          <Sec label="Akun" id="account" aside="Google · SNISHOP.COM · Petugas">
            <div className="mt-2"><LoginPanel compact /></div>
          </Sec>
          <Sec label="Uji peran (sesi demo)" id="role-switcher" tour="saya-roles" aside="sesi uji 7 hari">
            <ul className="mt-1 divide-y divide-line">{ROLES.map((x) => (
              <li key={x.r}><button onClick={() => login(x.r)} aria-pressed={role === x.r} data-role={x.r} className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left hover:bg-raised/60">
                <span className="min-w-0"><span className="block text-[15px] font-medium">{ROLE_LABEL[x.r]}{x.staff && <span className="ml-2 font-mono text-[11px] text-subtle">KODE</span>}</span><span className="block text-[12px] text-muted">{x.can}</span></span>
                <span className="shrink-0 text-[13px]">{busy === x.r ? <Loader2 className="size-4 animate-spin" /> : role === x.r ? <span className="font-medium text-accent">Aktif</span> : <span className="text-subtle">Masuk</span>}</span></button></li>))}</ul>
            {pick && (
              <div className="appear mt-3 space-y-2" data-testid="staff-code">
                <label className="block text-[13px] font-medium">Kode akses petugas untuk {ROLE_LABEL[pick]}<input className={field + " mt-1.5 font-mono uppercase"} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="MGZ-000000" autoFocus /></label>
                <div className="flex gap-2"><button className={btnPri} disabled={!code} onClick={() => login(pick)}>Masuk</button><button className={btnSec} onClick={() => setPick(null)}>Batal</button></div>
              </div>
            )}
            {RANK[role] >= RANK.volunteer && <p className="mt-2 text-[13px]"><Link href="/official" className="font-medium text-accent underline underline-offset-4">Buka ruang operasi</Link></p>}
          </Sec>
          {!signedIn && (
            <Sec label="Lokasi dipantau" id="saved-locations" tour="saya-locations" aside="0/5">
              <p className="mt-3 text-[14px] text-muted">Masuk sebagai Warga untuk menyimpan hingga 5 wilayah pantauan dan menerima peringatan untuk area itu.</p>
              <button onClick={() => login("citizen")} className={btnSec + " mt-3"}>Masuk sebagai Warga</button>
            </Sec>
          )}
          {signedIn && (
            <Sec label="Lokasi dipantau" id="saved-locations" tour="saya-locations" aside={locs.length + "/5"}>
              {locs.length === 0 ? <p className="mt-3 text-[14px] text-muted">Belum ada lokasi. Cari kelurahan untuk mulai menerima peringatan.</p> : (
                <ul className="mt-1 divide-y divide-line">{locs.map((l) => <li key={l.id} className="flex items-center justify-between gap-2 py-2"><span className="min-w-0"><span className="block text-[14px] font-medium">{l.label || l.kelurahan}{l.is_primary && <span className="ml-2 text-[12px] font-normal text-subtle">utama</span>}</span><span className="block text-[12px] text-muted">{l.kotkab} · radius {(l.radius_m / 1000).toFixed(1)} km</span></span>
                  <button aria-label="Hapus lokasi" onClick={async () => { await api("/api/v1/locations/" + l.id, { method: "DELETE" }); loadLocs(); }} className="motion inline-flex size-11 items-center justify-center rounded-md hover:bg-raised"><Trash2 className="size-4" strokeWidth={1.75} /></button></li>)}</ul>
              )}
              <input className={field + " mt-3"} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kelurahan" aria-label="Cari kelurahan" />
              {res.length > 0 && <ul className="mt-1 divide-y divide-line rounded-md ring-1 ring-line">{res.map((k) => <li key={k.adm4}><button onClick={() => addLoc(k)} className="min-h-11 w-full px-3 py-2 text-left text-[14px] hover:bg-raised">{k.kelurahan} <span className="text-muted">· {k.kotkab}</span></button></li>)}</ul>}
              <p className="mt-2 text-[12px] text-subtle">Channel dan jam diam diatur di <Link href="/alerts" className="underline underline-offset-4">Peringatan</Link>.</p>
            </Sec>
          )}
        </div>
        <div className="space-y-8">
          <Sec label="Sinkronisasi" id="sync-status">
            <dl className="mt-3 grid grid-cols-3 gap-3">
              <div><dt className="text-[12px] text-muted">Koneksi</dt><dd className={"text-[15px] font-medium " + (online ? "text-ok-ink" : "text-warn-ink")}>{online ? "Online" : "Offline"}</dd></div>
              <div><dt className="text-[12px] text-muted">Antrean</dt><dd className="font-mono text-[15px] font-medium tabular-nums">{queued} laporan</dd></div>
              <div><dt className="text-[12px] text-muted">Sinkron</dt><dd className="text-[15px] font-medium">{ago(lastSync)}</dd></div>
            </dl>
          </Sec>
          <Sec label="Tampilan">
            <div className="mt-3 grid grid-cols-3 gap-1 rounded-md bg-raised p-1" role="radiogroup" aria-label="Tema" data-testid="theme-toggle">
              {([["light", "Terang", Sun], ["dark", "Gelap", Moon], ["system", "Sistem", Monitor]] as [ThemePref, string, typeof Sun][]).map(([k, l, I]) => (
                <button key={k} role="radio" aria-checked={theme === k} data-theme-option={k} onClick={() => setTheme(k)} className={"motion flex h-11 items-center justify-center gap-2 rounded text-[14px] " + (theme === k ? "bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,.12)]" : "text-muted")}><I className="size-4" strokeWidth={1.75} />{l}</button>))}
            </div>
            <div className="mt-2" data-testid="lowdata"><Toggle checked={low} onChange={(v) => { setLow(v); localStorage.setItem("mg:lowdata", v ? "1" : "0"); }} label="Hemat data" sub="Radar dan citra dimuat saat dibuka saja." /></div>
          </Sec>
          <Sec label="Panduan & tentang aplikasi" id="about" tour="saya-guide">
            <button onClick={() => startTour("/")} data-testid="saya-tour" className="mt-1 flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left hover:bg-raised/60"><span className="min-w-0"><span className="block text-[15px] font-medium">Mulai panduan interaktif</span><span className="block text-[12px] text-muted">Langkah demi langkah di Peta, Peringatan, Lapor, Profil, Ruang operasi</span></span><span className="shrink-0 text-[12px] text-accent">Mulai →</span></button>
            <Link href="/updates" data-testid="updates-link" className="flex min-h-14 items-center justify-between gap-3 border-t border-line py-2 hover:bg-raised/60"><span className="min-w-0"><span className="block text-[15px] font-medium">Pembaruan</span><span className="block text-[12px] text-muted">Versi live v4.2 · riwayat rilis</span></span><span className="shrink-0 font-mono text-[12px] text-accent">v4.2 →</span></Link>
            <Link href="/tentang" data-testid="tentang-link" className="flex min-h-14 items-center justify-between gap-3 border-t border-line py-2 hover:bg-raised/60"><span className="min-w-0"><span className="block text-[15px] font-medium">Tentang MitiGaze</span><span className="block text-[12px] text-muted">Misi, pengembang, cara melapor, sumber data · ID / EN</span></span><span className="shrink-0 text-[12px] text-muted">→</span></Link>
          </Sec>
          <Sec label="Privasi">
            <p className="mt-3 text-[14px] text-muted">Laporan tanpa nama. Koordinat publik dibulatkan ±100 m di daftar status. Lokasi pantauan hanya dipakai untuk geofence.</p>
            {signedIn && <button onClick={() => setConfirm(true)} className={btn2}>Hapus akun dan data</button>}
          </Sec>
        </div>
      </div>
      <DevCredit className="mt-10" />
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="Hapus akun?" body="Akun, lokasi, preferensi, dan kontak keluarga dihapus permanen. Laporan tetap ada tanpa identitas." confirmLabel="Hapus permanen"
        onConfirm={async () => { try { await api("/api/v1/auth/me", { method: "DELETE" }); logout(); toast("Akun dihapus.", "info"); } catch { toast("Terjadi kesalahan. Coba lagi nanti.", "error"); } setConfirm(false); }} />
    </div>
  );
}
const btn2 = "motion mt-3 inline-flex h-11 items-center rounded-md px-4 text-[14px] font-medium text-danger ring-1 ring-inset ring-danger/40 hover:bg-danger/5";
