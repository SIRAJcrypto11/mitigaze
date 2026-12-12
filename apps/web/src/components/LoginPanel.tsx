"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck, UserRound, Building2, ArrowRight } from "lucide-react";
import { useApp } from "@/lib/store";
import type { Role } from "@/lib/api";
import { j, ROLE_LABEL, field, btnPri, btnSec } from "@/lib/v3";
import { startSnishopSso, type SnishopSso } from "@/lib/sso";

interface SsoStatus { snishop_sso?: SnishopSso; methods: { google: { active: boolean; client_id: string | null; note: string }; snishop_sso: { active: boolean; url: string | null; note: string }; staff_code: { active: boolean; note: string }; guest: { active: boolean } } }
type GsiWin = Window & { google?: { accounts: { id: { initialize: (o: Record<string, unknown>) => void; renderButton: (el: HTMLElement, o: Record<string, unknown>) => void } } } };

export const ROLE_ACCESS: { k: string; role: string; sees: string }[] = [
  { k: "citizen", role: "Warga", sees: "Peta live, peringatan, lapor + foto kamera, minta bantuan, lokasi pantauan" },
  { k: "volunteer", role: "Relawan", sees: "Semua hak Warga + konfirmasi laporan & permintaan bantuan di lapangan" },
  { k: "official", role: "Petugas BPBD", sees: "Ruang operasi: triase, forensik foto, cek satelit, publikasi alert" },
  { k: "admin", role: "Admin / Owner", sees: "Semua hak petugas + audit log, kesehatan sistem, pengaturan integrasi" },
];

const ENV_GID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

function GoogleButton({ clientId, onToken }: { clientId: string; onToken: (cred: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    const render = () => { const g = (window as GsiWin).google; if (off || !g || !ref.current) return;
      g.accounts.id.initialize({ client_id: clientId, callback: (r: { credential?: string }) => r.credential && onToken(r.credential), ux_mode: "popup", auto_select: false, itp_support: true });
      g.accounts.id.renderButton(ref.current, { theme: "outline", size: "large", text: "signin_with", shape: "rectangular", locale: "id", width: Math.min(360, ref.current.clientWidth || 320) }); };
    if ((window as GsiWin).google) render();
    else { let s = document.getElementById("gsi-client") as HTMLScriptElement | null;
      if (!s) { s = document.createElement("script"); s.id = "gsi-client"; s.src = "https://accounts.google.com/gsi/client"; s.async = true; document.head.appendChild(s); }
      s.addEventListener("load", render); s.addEventListener("error", () => setErr("Layanan Google tidak dapat dimuat.")); }
    return () => { off = true; };
  }, [clientId, onToken]);
  return <div><div ref={ref} data-testid="google-btn" className="min-h-11" />{err && <p className="mt-1 text-[12px] text-danger">{err}</p>}</div>;
}

export function LoginPanel({ compact = false }: { compact?: boolean }) {
  const { applyToken, demoLogin, toast, signedIn, role, userName, logout } = useApp();
  const [st, setSt] = useState<SsoStatus | null>(null); const [stErr, setStErr] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); const [staffRole, setStaffRole] = useState<"official" | "admin">("official"); const [code, setCode] = useState("");
  useEffect(() => { j<SsoStatus>("/api/v3/auth/sso-status").then(setSt).catch(() => setStErr(true)); }, []);
  const gid = ENV_GID || st?.methods.google.client_id || "";
  const ssoOn = st?.snishop_sso?.enabled === true;
  const onGoogle = async (credential: string) => {
    setBusy("google");
    try { const r = await j<{ access_token: string; role: Role; display_name: string }>("/api/v3/auth/google", { method: "POST", json: { credential } }); await applyToken(r.access_token, r.role); toast("Masuk sebagai " + r.display_name + " · " + ROLE_LABEL[r.role]); }
    catch (e) { toast(e instanceof Error ? e.message : "Gagal masuk dengan Google", "error"); } finally { setBusy(null); }
  };
  const onSnishop = async () => { setBusy("snishop"); try { await startSnishopSso(st?.snishop_sso); } catch { setBusy(null); toast("Tidak dapat memulai login SNISHOP.COM.", "error"); } };
  const guest = async () => { setBusy("guest"); try { await demoLogin("citizen"); toast("Masuk sebagai Warga tanpa akun."); } catch (e) { toast(e instanceof Error ? e.message : "Gagal", "error"); } finally { setBusy(null); } };
  const staff = async () => { if (!code) return; setBusy("staff"); try { await demoLogin(staffRole, code); toast("Masuk sebagai " + ROLE_LABEL[staffRole] + "."); setCode(""); } catch (e) { toast(e instanceof Error ? e.message : "Kode akses salah", "error"); } finally { setBusy(null); } };
  const row = "flex min-h-14 items-center gap-3 border-t border-line py-3";
  const note = (t: string) => <span className="block text-[12px] text-muted">{t}</span>;

  return (
    <div data-testid="login-panel" className="min-w-0">
      {signedIn && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-raised px-3 py-2.5" data-testid="login-active">
          <span className="min-w-0 text-[14px]">Masuk sebagai <b className="font-medium">{userName || "Pengguna"}</b> · <span className="text-accent">{ROLE_LABEL[role]}</span></span>
          <button onClick={logout} className="text-[13px] text-muted underline underline-offset-4">Keluar</button>
        </div>
      )}
      <div className={row + " border-t-0"} data-testid="login-google">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md ring-1 ring-inset ring-line font-semibold text-[15px]" aria-hidden>G</span>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">Masuk dengan Google</span>
          {gid ? <span className="mt-2 block">{busy === "google" ? <Loader2 className="size-4 animate-spin" /> : <GoogleButton clientId={gid} onToken={onGoogle} />}</span> : note(st ? "Menunggu Client ID Google dari tim SNISHOP.COM · tombol aktif otomatis" : stErr ? "Status login tidak dapat dimuat" : "Memeriksa status…")}</span>
      </div>
      <div className={row} data-testid="login-snishop">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-ink text-surface"><Building2 className="size-4" strokeWidth={1.75} /></span>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">Masuk dengan Akun SNISHOP.COM</span>{note(ssoOn ? "Satu akun untuk ekosistem SNISHOP · data tersimpan terpusat · PKCE S256" : st ? "Menunggu aktivasi secret SSO · tombol aktif otomatis" : stErr ? "Status login tidak dapat dimuat" : "Memeriksa status…")}</span>
        {ssoOn ? <button onClick={onSnishop} disabled={busy === "snishop"} data-testid="snishop-sso-btn" aria-label="Masuk dengan Akun SNISHOP.COM" className={btnSec + " shrink-0"}>{busy === "snishop" ? <Loader2 className="size-4 animate-spin" /> : "Masuk"}</button> : <span data-testid="snishop-sso-pending" className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] text-subtle ring-1 ring-inset ring-line">menunggu</span>}
      </div>
      <div className={row} data-testid="login-guest">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md ring-1 ring-inset ring-line"><UserRound className="size-4" strokeWidth={1.75} /></span>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">Masuk sebagai Warga (tanpa akun)</span>{note("Langsung pakai peta, lapor, dan lokasi pantauan · sesi 7 hari di perangkat ini")}</span>
        <button onClick={guest} disabled={busy === "guest"} className={btnSec + " shrink-0"}>{busy === "guest" ? <Loader2 className="size-4 animate-spin" /> : "Mulai"}</button>
      </div>
      <div className={row + " flex-wrap"} data-testid="login-staff">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md ring-1 ring-inset ring-line"><ShieldCheck className="size-4" strokeWidth={1.75} /></span>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">Akses Petugas / Admin</span>{note(st && !st.methods.staff_code.active ? "Kode akses belum diaktifkan" : "Butuh kode akses dari koordinator BPBD")}</span>
        <div className="flex w-full flex-wrap gap-2 sm:pl-12">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-raised p-1" role="radiogroup" aria-label="Peran staf">
            {(["official", "admin"] as const).map((r) => <button key={r} role="radio" aria-checked={staffRole === r} onClick={() => setStaffRole(r)} className={"motion h-9 rounded px-3 text-[13px] " + (staffRole === r ? "bg-surface font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,.12)]" : "text-muted")}>{r === "official" ? "Petugas" : "Admin"}</button>)}
          </div>
          <input className={field + " min-w-0 flex-1 basis-40 font-mono uppercase"} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="MGZ-000000" aria-label="Kode akses petugas" onKeyDown={(e) => e.key === "Enter" && staff()} />
          <button className={btnPri} disabled={!code || busy === "staff"} onClick={staff}>{busy === "staff" ? <Loader2 className="size-4 animate-spin" /> : "Masuk"}</button>
        </div>
      </div>
      {!compact && (
        <div className="mt-6" data-testid="role-access">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-subtle">Ringkasan akses per peran</p>
          <ul className="mt-2 divide-y divide-line">{ROLE_ACCESS.map((x) => <li key={x.k} className="flex min-w-0 items-baseline gap-3 py-2"><span className="w-28 shrink-0 text-[14px] font-medium">{x.role}</span><span className="min-w-0 text-[13px] text-muted">{x.sees}</span></li>)}</ul>
        </div>
      )}
      <p className="mt-4 text-[12px] leading-relaxed text-subtle">Sesi ditandatangani server (HS256, 7 hari). Kata sandi tidak pernah disimpan MitiGaze. Keamanan dipantau SNIJaga · SNISHOP.COM. {compact && <Link href="/login" className="text-accent underline underline-offset-4">Semua opsi masuk <ArrowRight className="inline size-3" /></Link>}</p>
    </div>
  );
}
