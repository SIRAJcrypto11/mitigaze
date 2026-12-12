"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2, Loader2, TriangleAlert } from "lucide-react";
import { useApp } from "@/lib/store";
import type { Role } from "@/lib/api";
import { API_ORIGIN } from "@/lib/api";
import { ROLE_LABEL, btnPri, btnSec } from "@/lib/v3";
import { SSO_STATE_KEY, SSO_VERIFIER_KEY, ssoRedirectUri } from "@/lib/sso";

type View = { k: "busy" } | { k: "ok"; name: string; role: Role; to: string } | { k: "err"; title: string; text: string };
const STAFF: Role[] = ["official", "admin", "owner"];
const ERRS: Record<string, string> = {
  access_denied: "Login di SNISHOP.COM dibatalkan.",
  invalid_grant: "Kode login kedaluwarsa atau sudah dipakai. Silakan masuk lagi.",
  sso_not_configured: "Login SNISHOP.COM belum diaktifkan untuk MitiGaze. Coba lagi nanti atau pakai metode masuk lain.",
  rate_limited: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
};

export default function SnishopCallback() {
  const { applyToken } = useApp();
  const router = useRouter();
  const [v, setV] = useState<View>({ k: "busy" });
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return; ran.current = true;
    const q = new URLSearchParams(window.location.search);
    const code = q.get("code") || "", state = q.get("state") || "", error = q.get("error");
    let saved: string | null = null, verifier: string | null = null;
    try { saved = sessionStorage.getItem(SSO_STATE_KEY); verifier = sessionStorage.getItem(SSO_VERIFIER_KEY); sessionStorage.removeItem(SSO_STATE_KEY); sessionStorage.removeItem(SSO_VERIFIER_KEY); } catch {}
    window.history.replaceState(null, "", window.location.pathname);
    const fail = (title: string, text: string) => setV({ k: "err", title, text });
    if (error) return fail("Login dibatalkan", ERRS[error] || "SNISHOP.COM tidak menyelesaikan proses masuk. Silakan coba lagi.");
    if (!code || !state) return fail("Tautan login tidak lengkap", "Halaman ini hanya bisa dibuka dari proses masuk SNISHOP.COM. Mulai lagi dari halaman Masuk.");
    if (!saved || !verifier || saved !== state) return fail("Sesi login tidak cocok", "Demi keamanan, proses masuk ini ditolak (state tidak cocok atau sudah kedaluwarsa). Mulai lagi dari halaman Masuk di perangkat yang sama.");
    (async () => {
      try {
        const r = await fetch(API_ORIGIN + "/api/v3/auth/snishop/exchange", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, cache: "no-store", body: JSON.stringify({ code, redirect_uri: ssoRedirectUri(), code_verifier: verifier }) });
        const b = await r.json().catch(() => null);
        if (!r.ok || !b?.ok || !b.access_token) return fail("Gagal masuk dengan SNISHOP.COM", ERRS[b?.error] || b?.detail || "Terjadi kesalahan. Coba lagi nanti.");
        const role = b.role as Role; const to = STAFF.includes(role) ? "/official" : "/saya";
        await applyToken(b.access_token, role);
        setV({ k: "ok", name: b.display_name || b.user?.display_name || "Pengguna", role, to });
        setTimeout(() => router.replace(to), 1400);
      } catch { fail("Tidak dapat terhubung", "Periksa koneksi internet lalu coba masuk lagi."); }
    })();
  }, [applyToken, router]);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col px-4 pb-10 pt-10 lg:pt-16" data-testid="sso-callback" data-state={v.k}>
      <span className="inline-flex size-11 items-center justify-center rounded-md bg-ink text-surface"><Building2 className="size-5" strokeWidth={1.75} /></span>
      <p className="mt-4 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-subtle">SNISHOP.COM · Masuk terpadu</p>
      {v.k === "busy" && <div role="status" className="mt-2"><h1 className="text-[22px] font-semibold tracking-tight">Memverifikasi akun…</h1><p className="mt-2 flex items-center gap-2 text-[14px] text-muted"><Loader2 className="size-4 animate-spin" />Menukar kode login secara aman (PKCE).</p></div>}
      {v.k === "ok" && <div role="status" className="mt-2" data-testid="sso-ok"><h1 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight"><CheckCircle2 className="size-5 text-ok-ink" />Masuk sebagai {v.name} via SNISHOP.COM</h1><p className="mt-2 text-[14px] text-muted">Peran: <span className="text-accent">{ROLE_LABEL[v.role]}</span> · mengarahkan ke {v.to === "/official" ? "Ruang operasi" : "Profil"}…</p><Link href={v.to} className={btnSec + " mt-5 w-fit"}>Lanjut sekarang</Link></div>}
      {v.k === "err" && <div role="alert" className="mt-2" data-testid="sso-error"><h1 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight"><TriangleAlert className="size-5 text-danger" />{v.title}</h1><p className="mt-2 text-[14px] leading-relaxed text-muted">{v.text}</p>
        <div className="mt-5 flex flex-wrap gap-2"><Link href="/login" className={btnPri} data-testid="sso-back-login">Kembali ke halaman Masuk</Link><Link href="/" className={btnSec}>Ke peta</Link></div></div>}
    </div>
  );
}
