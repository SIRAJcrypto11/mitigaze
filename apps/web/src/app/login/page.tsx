"use client";
import Link from "next/link";
import { PageHead } from "@/lib/v3";
import { LoginPanel } from "@/components/LoginPanel";
import { DevCredit } from "@/components/About";

export default function LoginPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-4 lg:px-8 lg:pt-8" data-testid="login-page">
      <PageHead kicker="Masuk" title="Masuk ke MitiGaze" sub="Peta, peringatan, dan lapor tetap bisa dipakai tanpa akun. Masuk untuk menyimpan lokasi pantauan, menerima peringatan, atau membuka ruang operasi." />
      <div className="mt-6"><LoginPanel /></div>
      <p className="mt-6 text-[13px] text-muted">Belum perlu masuk? <Link href="/" className="text-accent underline underline-offset-4">Kembali ke peta</Link></p>
      <DevCredit className="mt-10" />
    </div>
  );
}
