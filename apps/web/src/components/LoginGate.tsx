"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "./ui";
import { useApp } from "@/lib/store";

export function LoginGate({ why }: { why: string }) {
  const { demoLogin, toast } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded-md border border-line p-4">
      <p className="text-sm font-medium">Pantau lokasi Anda</p>
      <p className="mt-1 text-sm text-muted">{why}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" loading={busy} onClick={async () => { setBusy(true); try { await demoLogin("citizen"); toast("Pemantauan lokasi aktif"); } catch { toast("Gagal masuk", "error"); } finally { setBusy(false); } }}>Aktifkan pemantauan lokasi</Button>
        <Link href="/login" className="motion inline-flex h-11 items-center rounded-md border border-line px-4 text-sm font-medium hover:bg-raised">Opsi masuk lain</Link>
      </div>
    </div>
  );
}
