"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { j, wib, ago, PageHead, Sec } from "@/lib/v3";

interface Status { last_run_at: string | null; next_run_at: string | null; alarm_active: boolean; engine_mode: string; active_total: number; runs_24h: number; total_advisories: number; sources: string[]; last_run: { regions_scanned: number; anomalies_detected: number; validated_count: number; notifications_emitted: number } | null }
interface Living { heartbeat_at: string; sources: { key: string; label: string; state: string; last_sync: string | null }[]; latest_sentinel_scene: { id: string; acquired_at: string; platform: string | null } | null }
interface Health { status: string; checks: { name: string; ok: boolean }[] }

const VERSION = "v3.1";
const V31_AT = process.env.NEXT_PUBLIC_V31_AT || "2026-12-12T09:45:00+07:00";
const REPO = "https://github.com/SIRAJcrypto11/mitigaze";
type Tag = "AI Proaktif" | "Peta & Satelit" | "UX" | "Keamanan & Role" | "Data Live";
const TAG_TONE: Record<Tag, string> = { "AI Proaktif": "text-accent", "Peta & Satelit": "text-info", UX: "text-ink", "Keamanan & Role": "text-alert-ink", "Data Live": "text-ok-ink" };
interface Release { v: string; title: string; at: string; commit: string | null; tags: Tag[]; summary: string; changes: string[]; verified: string[] }
const RELEASES: Release[] = [
  { v: "v3.1", title: "Mesin AI proaktif kontinu", at: V31_AT, commit: null, tags: ["AI Proaktif", "Data Live", "Peta & Satelit", "UX"],
    summary: "AI tidak lagi menunggu ditanya. Mesin berjalan sendiri tiap 15 menit, mendeteksi sinyal dini dari semua sumber live, menelusuri lintasan satelit, memvalidasi silang, lalu memberi tahu pengguna.",
    changes: [
      "Pipeline 4 tahap Deteksi → Telusuri → Validasi → Notifikasi, dijadwalkan oleh Durable Object alarm tiap 15 menit (tanpa cron, tetap gratis).",
      "Deteksi: debit sungai GloFAS ≥ persentil 85, hujan Open-Meteo ≥ 20 mm/6 jam atau ≥ 50 mm/24 jam, laporan PetaBencana aktif, gempa BMKG M5+ atau dirasakan ≤ 150 km, laporan warga terverifikasi.",
      "Telusuri: lintasan Sentinel-1 SAR dan Sentinel-2 dari Copernicus CDSE STAC plus trajektori hujan per jam untuk area teratas.",
      "Validasi: skor keyakinan 0–100 dari bobot sumber independen, tingkat Terkonfirmasi multi-sumber / Indikasi dini / Pantauan preventif, setiap bukti dengan nilai, waktu, dan tautan sumber.",
      "Notifikasi: deduplikasi per area dan jenis bencana, notifikasi hanya untuk deteksi baru atau eskalasi. Notifikasi browser/PWA satu ketuk, tombol uji, dan banner di aplikasi.",
      "Ruang operasi: log pemindaian dan tombol Jalankan Pemindaian AI Sekarang untuk Petugas, Admin, dan Owner.",
      "Profil mitigasi & infrastruktur per titik dan per peringatan: elevasi DEM, pola lonjakan debit GloFAS 365 hari, hujan 7 hari, jendela pra-kejadian, dan rekomendasi struktural (normalisasi sungai, drainase/siring, kolam retensi, stabilisasi lereng, audit jalur evakuasi) dengan bukti angka.",
      "Bottom sheet peta 3 tahap: Minimal (bilah 54 px), Ringkas, Penuh. Satu ketuk atau geser ke bawah untuk peta hampir layar penuh.",
      "Detail kejadian saat marker diketuk: jenis, lokasi, kedalaman/dampak, keterangan lapangan, kebutuhan bantuan & tindak lanjut, sumber dan waktu WIB, serta tombol profil risiko & mitigasi titik.",
      "Halaman Pembaruan ini, dan status kesehatan kini menampilkan scene Sentinel terbaru.",
    ],
    verified: ["Pemindaian bootstrap pertama di produksi: 35 area dipindai, 27 anomali, 8 peringatan dini tervalidasi dengan sumber.", "Alarm 15 menit aktif. Jadwal berikutnya terlihat langsung di banner atas."] },
  { v: "v3.0", title: "Audit plan 00–81 dan ruang operasi 5 peran", at: "2026-12-12T08:28:39+07:00", commit: "3b9c5f6", tags: ["Keamanan & Role", "Peta & Satelit", "UX"],
    summary: "Seluruh plan diaudit satu per satu. Lima peran dengan verifikasi server, triase berjenjang, dan cek silang satelit otomatis untuk setiap laporan warga.",
    changes: [
      "Peran Warga, Relawan, Petugas BPBD, Admin, Owner dengan otorisasi server dan jejak audit.",
      "Triase: Relawan konfirmasi lapangan → Petugas verifikasi/tandai/tolak → Admin selesaikan.",
      "Cek silang otomatis laporan: lintasan Sentinel-1/2, hujan Open-Meteo, laporan sekitar, deteksi duplikat.",
      "Antrean offline di /lapor dengan pengiriman ulang otomatis.",
      "UX seluler: tab di bottom sheet, satu panel aktif, momentum scroll, tombol lapor terpin.",
      "Pantauan nasional ~35 wilayah, level 0–3 dengan eskalasi dan de-eskalasi.",
    ],
    verified: ["QA live multi-peran 34/34 lulus.", "Relawan ditolak 403 saat mencoba verifikasi."] },
  { v: "v2.0", title: "Peta full-bleed, citra satelit, data 100% live", at: "2026-12-12T07:49:24+07:00", commit: "0de28cb", tags: ["Peta & Satelit", "Data Live"],
    summary: "Peta kosong diperbaiki, citra satelit dan radar hujan ditambahkan, dan semua data contoh dihapus.",
    changes: [
      "Peta tampil penuh di seluler dan desktop.",
      "Peta dasar Terang, Satelit Esri World Imagery, dan Sentinel-2 cloudless.",
      "Overlay radar hujan RainViewer, footprint Sentinel-1/2 Copernicus STAC, gempa BMKG dari 3 feed, laporan PetaBencana.",
      "Skor risiko transparan dari Open-Meteo, BMKG, GloFAS, laporan sekitar, dan gempa.",
      "Semua poligon, laporan, dan alert contoh dihapus. Endpoint simulasi lama mengembalikan HTTP 410.",
    ],
    verified: ["Respons API ter-cache 50–120 ms, skor tampil 0,4–0,8 detik."] },
  { v: "v1.0", title: "Fondasi platform MitiGaze", at: "2026-12-12T00:44:07+07:00", commit: "eb7c87f", tags: ["Data Live", "Keamanan & Role"],
    summary: "PWA, integrasi BMKG dan Copernicus STAC, dan edge API di Cloudflare.",
    changes: [
      "PWA Next.js dengan tema terang bawaan dan mode offline.",
      "Edge API Cloudflare Worker + SQLite Durable Object (gratis).",
      "Integrasi BMKG (gempa, prakiraan cuaca) dan Copernicus CDSE STAC.",
      "Lapisan AI dengan gateway SNI Jaga dan Mode Resilien tanpa data pribadi.",
    ],
    verified: ["Health check 5/5 ok saat rilis."] },
];

export default function UpdatesPage() {
  const [st, setSt] = useState<Status | null>(null); const [lv, setLv] = useState<Living | null>(null); const [hl, setHl] = useState<Health | null>(null);
  useEffect(() => { const load = () => { j<Status>("/api/v2/proactive/status").then(setSt).catch(() => undefined); j<Living>("/api/v1/living/status").then(setLv).catch(() => undefined); j<Health>("/health/deep").then(setHl).catch(() => undefined); };
    load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, []);
  const pipes = hl ? hl.checks.filter((c) => c.ok && !["d1", "geofence"].includes(c.name)).length : null;
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-10 pt-4 lg:px-8 lg:pt-8">
      <PageHead kicker="Pembaruan" title="Pembaruan" sub="Apa yang baru di MitiGaze, kapan dirilis, dan bagaimana diverifikasi di produksi." />
      <section data-testid="live-banner" className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-b border-line pb-5 sm:grid-cols-4">
        <B k="Versi live" v={VERSION} sub={"rilis " + wib(V31_AT)} />
        <B k="Pindai AI terakhir" v={st ? wib(st.last_run_at, false) : null} sub={st ? ago(st.last_run_at) + (st.last_run ? " · " + st.last_run.anomalies_detected + " anomali" : "") : ""} />
        <B k="Pindai berikutnya" v={st ? wib(st.next_run_at, false) : null} sub={st ? (st.alarm_active ? "alarm aktif · tiap 15 mnt" : "menunggu alarm") : ""} />
        <B k="Pipeline data live" v={pipes == null ? null : pipes + "/6"} sub={lv?.latest_sentinel_scene ? "Sentinel " + wib(lv.latest_sentinel_scene.acquired_at) : "BMKG · Open-Meteo · GloFAS · STAC · PetaBencana · AI"} />
      </section>
      <ol className="mt-2" data-testid="release-timeline">
        {RELEASES.map((r, i) => (
          <li key={r.v} id={r.v} className="grid gap-x-8 border-b border-line py-7 sm:grid-cols-[150px_minmax(0,1fr)]" data-testid="release">
            <div className="mb-3 sm:mb-0">
              <p className="font-mono text-[22px] font-medium leading-none">{r.v}{i === 0 && <span className="ml-2 align-middle font-mono text-[10px] uppercase tracking-[0.08em] text-accent">terbaru</span>}</p>
              <p className="mt-2 font-mono text-[12px] text-muted">{wib(r.at)}</p>
              {r.commit ? <a href={REPO + "/commit/" + r.commit} target="_blank" rel="noreferrer" className="mt-1 inline-flex h-8 items-center gap-1 font-mono text-[12px] text-subtle underline underline-offset-2">{r.commit}<ExternalLink className="size-3" /></a> : <a href={REPO + "/pull/1"} target="_blank" rel="noreferrer" className="mt-1 inline-flex h-8 items-center gap-1 font-mono text-[12px] text-subtle underline underline-offset-2">PR #1<ExternalLink className="size-3" /></a>}
            </div>
            <div className="min-w-0">
              <h2 className="text-[19px] font-semibold leading-snug">{r.title}</h2>
              <p className="mt-1 flex flex-wrap gap-x-3 font-mono text-[11px] uppercase tracking-[0.06em]">{r.tags.map((t) => <span key={t} className={TAG_TONE[t]}>{t}</span>)}</p>
              <p className="mt-2 text-[15px] text-muted">{r.summary}</p>
              <ul className="mt-3 space-y-1.5 text-[14px]">{r.changes.map((c) => <li key={c} className="flex gap-2.5"><span aria-hidden className="mt-[9px] h-px w-3 shrink-0 bg-subtle" />{c}</li>)}</ul>
              <div className="mt-3 border-l-2 border-ok pl-3"><p className="font-mono text-[10px] uppercase tracking-[0.08em] text-subtle">Verifikasi live</p>{r.verified.map((x) => <p key={x} className="text-[13px] text-muted">{x}</p>)}</div>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-[13px] text-muted">Lihat mesin AI bekerja di <Link href="/alerts#proactive" className="font-medium text-ink underline underline-offset-4">Peringatan → Deteksi proaktif AI</Link>.</p>
    </div>
  );
}
function B({ k, v, sub }: { k: string; v: string | null; sub: string }) {
  return <div className="min-w-0"><p className="text-[12px] text-muted">{k}</p><p className="font-mono text-[20px] font-medium leading-tight tabular-nums">{v ?? <span className="skel inline-block h-6 w-16" />}</p><p className="truncate text-[11px] text-subtle">{sub}</p></div>;
}
