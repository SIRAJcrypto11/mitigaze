"use client";
/** v3.3 camera-only evidence capture. No gallery picker: live rear camera via getUserMedia, liveness from two frames,
 *  compression <= 220 KB, SHA-256 and a capture attestation. Fallback (no getUserMedia / denied): OS camera via capture="environment". */
import { useEffect, useRef, useState } from "react";
import { Camera, RotateCcw, Trash2, Loader2, ShieldCheck, Aperture } from "lucide-react";
import { btnPri, btnSec } from "@/lib/v3";

export interface PhotoAttestation { source: "live_camera" | "device_camera_input"; captured_at: string; liveness_delta: number | null; width: number; height: number; camera_label: string | null; sha256: string; gps_at_capture: { lat: number; lon: number; accuracy_m: number | null } | null; file_last_modified?: string | null }
export interface CapturedPhoto { dataUrl: string; attestation: PhotoAttestation; bytes: number; originalHead?: string | null }

const MAX_SIDE = 960, MAX_BYTES = 220 * 1024;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };

/** Mean absolute luminance difference (0–255) between two small grayscale samples of consecutive frames. */
function grab(src: CanvasImageSource, w: number, h: number) { const c = document.createElement("canvas"); c.width = 160; c.height = Math.max(1, Math.round((160 * h) / w)); const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(src, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height).data; }
function delta(a: Uint8ClampedArray, b: Uint8ClampedArray) { let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const la = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2], lb = 0.299 * b[i] + 0.587 * b[i + 1] + 0.114 * b[i + 2]; s += Math.abs(la - lb); n++; } return n ? s / n : 0; }

async function encode(src: CanvasImageSource, w: number, h: number) {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h)); const cw = Math.round(w * k), ch = Math.round(h * k);
  const c = document.createElement("canvas"); c.width = cw; c.height = ch; c.getContext("2d")!.drawImage(src, 0, 0, cw, ch);
  const webp = c.toDataURL("image/webp", 0.5).startsWith("data:image/webp"); const type = webp ? "image/webp" : "image/jpeg";
  let q = 0.78, blob: Blob | null = null;
  for (let i = 0; i < 6; i++) { blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, q)); if (blob && blob.size <= MAX_BYTES) break; q -= 0.1; }
  if (!blob) throw new Error("Kompresi foto gagal");
  const buf = new Uint8Array(await blob.arrayBuffer()); const sha = hex(await crypto.subtle.digest("SHA-256", buf));
  return { dataUrl: "data:" + type + ";base64," + toB64(buf), sha, width: cw, height: ch, bytes: buf.length };
}
function gpsNow(): Promise<PhotoAttestation["gps_at_capture"]> {
  return new Promise((res) => { if (!navigator.geolocation) return res(null); const t = setTimeout(() => res(null), 3500);
    navigator.geolocation.getCurrentPosition((p) => { clearTimeout(t); res({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5), accuracy_m: Math.round(p.coords.accuracy) }); }, () => { clearTimeout(t); res(null); }, { maximumAge: 60_000, timeout: 3000 }); });
}

export function CameraCapture({ value, onChange }: { value: CapturedPhoto | null; onChange: (p: CapturedPhoto | null) => void }) {
  const video = useRef<HTMLVideoElement>(null); const stream = useRef<MediaStream | null>(null);
  const [mode, setMode] = useState<"idle" | "starting" | "live" | "fallback">("idle"); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (typeof navigator !== "undefined" && !navigator.mediaDevices?.getUserMedia) setMode("fallback"); return () => stop(); }, []);
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  const start = async () => {
    setErr(null); setMode("starting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      stream.current = s; setMode("live"); await sleep(30);
      if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => undefined); }
    } catch (e) { setMode("fallback"); setErr(e instanceof DOMException && e.name === "NotAllowedError" ? "Izin kamera ditolak. Pakai kamera perangkat di bawah, atau izinkan kamera di pengaturan situs." : "Kamera langsung tidak tersedia di browser ini. Pakai kamera perangkat."); }
  };
  const shoot = async () => {
    const v = video.current; if (!v || !v.videoWidth) return; setBusy(true); setErr(null);
    try {
      const w = v.videoWidth, h = v.videoHeight; const gps = gpsNow();
      const f1 = grab(v, w, h); await sleep(180); const f2 = grab(v, w, h);
      const ld = +delta(f1, f2).toFixed(3); const enc = await encode(v, w, h);
      const label = stream.current?.getVideoTracks()[0]?.label || null;
      onChange({ dataUrl: enc.dataUrl, bytes: enc.bytes, attestation: { source: "live_camera", captured_at: new Date().toISOString(), liveness_delta: ld, width: enc.width, height: enc.height, camera_label: label, sha256: enc.sha, gps_at_capture: await gps } });
      stop(); setMode("idle");
    } catch (e) { setErr(e instanceof Error ? e.message : "Gagal mengambil foto"); } finally { setBusy(false); }
  };
  const fromDevice = async (file: File | undefined) => {
    if (!file) return; setBusy(true); setErr(null);
    try {
      if (!/^image\/(jpeg|webp)$/.test(file.type)) throw new Error("Gunakan foto JPEG/WebP langsung dari kamera.");
      const head = new Uint8Array(await file.slice(0, 96 * 1024).arrayBuffer());
      const bmp = await createImageBitmap(file); const enc = await encode(bmp, bmp.width, bmp.height); bmp.close();
      onChange({ dataUrl: enc.dataUrl, bytes: enc.bytes, originalHead: toB64(head), attestation: { source: "device_camera_input", captured_at: new Date().toISOString(), liveness_delta: null, width: enc.width, height: enc.height, camera_label: null, sha256: enc.sha, gps_at_capture: await gpsNow(), file_last_modified: new Date(file.lastModified).toISOString() } });
    } catch (e) { setErr(e instanceof Error ? e.message : "Foto gagal diproses"); } finally { setBusy(false); }
  };
  const reset = () => { onChange(null); if (mode !== "fallback") start(); };

  return (
    <div data-testid="camera-capture">
      {value ? (
        <div className="appear overflow-hidden rounded-xl bg-raised" data-testid="photo-preview">
          <img src={value.dataUrl} alt="Foto kondisi yang akan dikirim" className="max-h-72 w-full bg-ink/90 object-contain" />
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <p className="flex min-w-0 items-center gap-2 text-[13px]"><ShieldCheck className="size-4 shrink-0 text-ok-ink" /><span className="min-w-0"><span className="font-medium">{value.attestation.source === "live_camera" ? "Kamera langsung" : "Kamera perangkat"}</span><span className="text-muted"> · {value.attestation.width}×{value.attestation.height} · {Math.round(value.bytes / 1024)} KB{value.attestation.liveness_delta != null ? " · gerak sensor " + value.attestation.liveness_delta.toLocaleString("id-ID", { maximumFractionDigits: 2 }) : ""}</span></span></p>
            <div className="flex gap-1.5"><button onClick={reset} className={btnSec + " h-10 px-3"} data-testid="photo-retake"><RotateCcw className="size-4" />Ulangi foto</button><button onClick={() => onChange(null)} className="motion inline-flex h-10 items-center gap-1.5 rounded-md px-2.5 text-[14px] text-muted hover:text-danger" data-testid="photo-remove"><Trash2 className="size-4" />Hapus</button></div>
          </div>
        </div>
      ) : mode === "live" || mode === "starting" ? (
        <div className="overflow-hidden rounded-xl bg-ink">
          <div className="relative aspect-[4/3] w-full"><video ref={video} playsInline muted autoPlay className="absolute inset-0 size-full object-cover" data-testid="camera-viewfinder" />
            {mode === "starting" && <span className="absolute inset-0 flex items-center justify-center text-[14px] text-surface/80"><Loader2 className="mr-2 size-4 animate-spin" />Menyalakan kamera</span>}
            <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md bg-ink/60 px-2 py-1 text-[12px] text-surface"><span className="size-1.5 rounded-full bg-danger" />Langsung</span></div>
          <div className="flex items-center gap-2 bg-ink px-3 py-2.5">
            <button onClick={shoot} disabled={busy || mode !== "live"} className="motion press inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-surface text-[15px] font-medium text-ink disabled:opacity-60" data-testid="camera-shoot">{busy ? <Loader2 className="size-4 animate-spin" /> : <Aperture className="size-5" strokeWidth={1.75} />}Ambil foto langsung</button>
            <button onClick={() => { stop(); setMode("idle"); }} className="h-12 px-3 text-[14px] text-surface/80">Batal</button>
          </div>
        </div>
      ) : mode === "fallback" ? (
        <label className={btnPri + " h-12 w-full cursor-pointer"} data-testid="camera-fallback">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}Buka kamera perangkat
          <input type="file" accept="image/jpeg,image/webp" capture="environment" className="sr-only" data-testid="camera-input" onChange={(e) => { fromDevice(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      ) : (
        <button onClick={start} className="motion press flex h-28 w-full flex-col items-center justify-center gap-1.5 rounded-xl bg-raised text-ink ring-1 ring-inset ring-line hover:bg-raised/70" data-testid="camera-start">
          <Camera className="size-6 text-accent" strokeWidth={1.75} /><span className="text-[15px] font-medium">Nyalakan kamera</span><span className="text-[13px] text-muted">kamera belakang · tanpa unggah dari galeri</span>
        </button>
      )}
      {err && <p role="alert" className="mt-2 text-[13px] text-warn-ink">{err}</p>}
      <p className="mt-2 text-[13px] leading-snug text-muted">Hanya kamera langsung — foto dianalisis otomatis untuk mencegah foto AI atau foto lama.</p>
    </div>
  );
}
