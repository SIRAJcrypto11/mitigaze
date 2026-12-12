// MitiGaze v3.3 — deterministic photo authenticity & AI-generation forensics for community reports.
// Runs on every uploaded photo (and in the read-only /api/v2/photo/verify-preview dry run). No paid service, no guessing:
// each signal is a concrete, reproducible check on the bytes and the capture attestation the client sends.
import type { Env } from "./core";
import { aiCfg, aiQuota, markQuota } from "./core";

export const PHOTO_MAX_DATAURL = 260 * 1024; // stored data URL cap
export const ORIGINAL_HEAD_MAX = 96 * 1024;  // header bytes of the original camera file (fallback path only)
export type AuthStatus = "verified_live" | "needs_review" | "flagged_synthetic";
export interface Signal { key: string; label: string; outcome: "pass" | "warn" | "fail" | "info"; detail: string; delta: number }
export interface PhotoVerdict {
  score: number; status: AuthStatus; status_label: string; signals: Signal[]; sha256: string; mime: string; bytes: number;
  width: number | null; height: number | null; format: string; reasons: string[]; engine: string; checked_at: string; vision: string;
}
export interface Attestation { source?: string; captured_at?: string; liveness_delta?: number | null; width?: number; height?: number; camera_label?: string | null; sha256?: string; gps_at_capture?: { lat: number; lon: number; accuracy_m?: number | null } | null; file_last_modified?: string | null }

// --- signature dictionaries (lower-case, matched inside metadata segments only: EXIF/XMP/IPTC/COM/PNG text/WebP EXIF+XMP) ---
const AI_SIGS: [RegExp, string][] = [
  [/midjourney/i, "Midjourney"], [/dall[\s·_-]?e/i, "DALL-E"], [/stable[\s_-]?diffusion/i, "Stable Diffusion"], [/comfyui/i, "ComfyUI"],
  [/automatic1111|sd-webui|a1111/i, "AUTOMATIC1111"], [/invokeai/i, "InvokeAI"], [/adobe\s*firefly|firefly/i, "Adobe Firefly"],
  [/\bflux(\.1|-dev|-schnell|-pro)?\b|black forest labs/i, "Flux"], [/\bimagen\b|google\s*gemini|synthid/i, "Imagen / SynthID"],
  [/trainedalgorithmicmedia|compositewithtrainedalgorithmicmedia|algorithmicmedia/i, "IPTC trainedAlgorithmicMedia"],
  [/\bai[\s_-]?generated\b|generated (by|with) ai|made with ai/i, "AI generated"], [/novelai|leonardo\.ai|ideogram|playground ai|openai|chatgpt|gpt-4o|sora/i, "Generator AI lain"],
  [/parameters\u0000|negative prompt:|steps: \d+, sampler:|cfg scale:/i, "Parameter prompt (PNG tEXt)"],
];
const C2PA_SIG: RegExp = /c2pa|jumbf|contentauth|cai\.manifest/i;
const DST_SIG: RegExp = /digitalsourcetype/i;
const EDIT_SIGS: [RegExp, string][] = [[/adobe photoshop/i, "Adobe Photoshop"], [/\bgimp\b/i, "GIMP"], [/\bcanva\b/i, "Canva"], [/lightroom/i, "Adobe Lightroom"], [/picsart|snapseed|facetune|meitu|remini/i, "Aplikasi edit seluler"]];
const AI_SIZES = new Set(["512x512", "768x768", "1024x1024", "1024x1792", "1792x1024", "1536x1024", "1024x1536", "2048x2048", "896x1152", "1152x896", "832x1216", "1216x832"]);

export function decodeDataUrl(s: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/(jpeg|jpg|webp|png));base64,([A-Za-z0-9+/=\s]+)$/.exec(s || "");
  if (!m) return null;
  const bin = atob(m[3].replace(/\s+/g, "")); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return { mime: m[1] === "image/jpg" ? "image/jpeg" : m[1], bytes: u };
}
export function b64ToBytes(s: string): Uint8Array { const bin = atob(String(s || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "")); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export async function sha256Hex(u: Uint8Array) { return hex(await crypto.subtle.digest("SHA-256", u)); }
const latin1 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return s; };

/** Real container parsing: format, pixel dimensions and the metadata segments (never the entropy-coded image data). */
export function inspect(u: Uint8Array): { format: string; width: number | null; height: number | null; meta: Uint8Array[]; exif: boolean; xmp: boolean } {
  const meta: Uint8Array[] = []; let width: number | null = null, height: number | null = null, exif = false, xmp = false;
  if (u[0] === 0xff && u[1] === 0xd8) { // JPEG: walk markers until SOS
    let i = 2;
    while (i + 4 <= u.length) {
      if (u[i] !== 0xff) { i++; continue; }
      const mk = u[i + 1]; if (mk === 0xd8 || (mk >= 0xd0 && mk <= 0xd7) || mk === 0x01 || mk === 0xff) { i += mk === 0xff ? 1 : 2; continue; }
      const len = (u[i + 2] << 8) | u[i + 3]; if (len < 2) break;
      const seg = u.subarray(i + 4, Math.min(u.length, i + 2 + len));
      if ((mk >= 0xe0 && mk <= 0xef) || mk === 0xfe) { meta.push(seg); const head = latin1(seg.subarray(0, 32)); if (head.startsWith("Exif")) exif = true; if (/ns\.adobe\.com\/xap|<x:xmpmeta/i.test(latin1(seg.subarray(0, 200)))) xmp = true; }
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(mk) && seg.length >= 5) { height = (seg[1] << 8) | seg[2]; width = (seg[3] << 8) | seg[4]; }
      if (mk === 0xda) break; i += 2 + len;
    }
    return { format: "jpeg", width, height, meta, exif, xmp };
  }
  if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) { // PNG chunks
    let i = 8;
    while (i + 12 <= u.length) {
      const len = ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0; const type = latin1(u.subarray(i + 4, i + 8)); const data = u.subarray(i + 8, Math.min(u.length, i + 8 + len));
      if (type === "IHDR" && data.length >= 8) { width = ((data[0] << 24) | (data[1] << 16) | (data[2] << 8) | data[3]) >>> 0; height = ((data[4] << 24) | (data[5] << 16) | (data[6] << 8) | data[7]) >>> 0; }
      else if (type !== "IDAT" && type !== "IEND") { meta.push(u.subarray(i + 4, Math.min(u.length, i + 8 + len))); if (type === "eXIf") exif = true; if (type === "iTXt" && /XML:com\.adobe\.xmp/.test(latin1(data.subarray(0, 40)))) xmp = true; }
      if (type === "IEND") break; i += 12 + len;
    }
    return { format: "png", width, height, meta, exif, xmp };
  }
  if (latin1(u.subarray(0, 4)) === "RIFF" && latin1(u.subarray(8, 12)) === "WEBP") { // WebP chunks
    let i = 12;
    while (i + 8 <= u.length) {
      const type = latin1(u.subarray(i, i + 4)); const len = (u[i + 4] | (u[i + 5] << 8) | (u[i + 6] << 16) | (u[i + 7] << 24)) >>> 0; const d = u.subarray(i + 8, Math.min(u.length, i + 8 + len));
      if (type === "VP8 " && d.length >= 10) { width = (d[6] | (d[7] << 8)) & 0x3fff; height = (d[8] | (d[9] << 8)) & 0x3fff; }
      else if (type === "VP8L" && d.length >= 5) { const b = d[1] | (d[2] << 8) | (d[3] << 16) | (d[4] << 24); width = (b & 0x3fff) + 1; height = ((b >> 14) & 0x3fff) + 1; }
      else if (type === "VP8X" && d.length >= 10) { width = 1 + (d[4] | (d[5] << 8) | (d[6] << 16)); height = 1 + (d[7] | (d[8] << 8) | (d[9] << 16)); }
      else if (type === "EXIF" || type === "XMP " || type === "ICCP") { meta.push(d); if (type === "EXIF") exif = true; if (type === "XMP ") xmp = true; }
      i += 8 + len + (len & 1);
    }
    return { format: "webp", width, height, meta, exif, xmp };
  }
  return { format: "unknown", width: null, height: null, meta: [u.subarray(0, Math.min(u.length, 65536))], exif: false, xmp: false };
}

/** EXIF camera make/model + DateTimeOriginal from the original file header (fallback path), read as plain ASCII tags. */
function exifHints(text: string) {
  const dt = text.match(/(20\d\d):([01]\d):([0-3]\d) ([0-2]\d):([0-5]\d):([0-5]\d)/);
  const make = text.match(/\b(Apple|samsung|Samsung|Xiaomi|OPPO|vivo|realme|HUAWEI|Google|OnePlus|SONY|Canon|NIKON|FUJIFILM|Infinix|TECNO|motorola|HONOR|POCO|Redmi)\b/);
  return { datetime: dt ? dt[1] + "-" + dt[2] + "-" + dt[3] + "T" + dt[4] + ":" + dt[5] + ":" + dt[6] : null, make: make ? make[1] : null };
}
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) { const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r; const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }

/** Optional Vision AI hook: used only when the SNISHOP AI Gateway (app.snishop.com) is enabled (LLM_ENABLED=1 + SNISHOP_AI_KEY). Never blocks; never decides alone. */
async function visionHook(env: Env, dataUrl: string): Promise<{ used: boolean; synthetic_prob?: number; note: string }> {
  const c = aiCfg(env); if (!c.enabled || Date.now() < aiQuota.until) return { used: false, note: "Vision AI belum aktif · keputusan dari sinyal forensik deterministik" };
  try {
    const r = await fetch(/\/chat\/completions\/?$/.test(c.url) ? c.url : c.url.replace(/\/$/, "") + "/chat/completions", { method: "POST", signal: AbortSignal.timeout(9000), headers: { "Content-Type": "application/json", Authorization: "Bearer " + c.key, "X-Snishop-Key": c.key, "X-Client-App": "mitigaze" },
      body: JSON.stringify({ model: c.model, temperature: 0, response_format: { type: "json_object" }, messages: [{ role: "system", content: "You are a photo forensics assistant. Return JSON {\"synthetic_prob\":0..1,\"reason\":\"...\"} estimating if the photo is AI-generated or a photo of a screen." }, { role: "user", content: [{ type: "image_url", image_url: { url: dataUrl } }] }] }) });
    if (r.status === 402) { markQuota(env); return { used: false, note: "Saldo AI Gateway habis · memakai sinyal deterministik" }; }
    const j: any = await r.json(); const o = JSON.parse(j?.choices?.[0]?.message?.content || "{}"); const p = Math.max(0, Math.min(1, Number(o.synthetic_prob)));
    return Number.isFinite(p) ? { used: true, synthetic_prob: p, note: "Vision AI: peluang sintetis " + Math.round(p * 100) + "% · " + String(o.reason || "").slice(0, 120) } : { used: false, note: "Vision AI tidak memberi skor" };
  } catch { return { used: false, note: "Vision AI tidak merespons · memakai sinyal deterministik" }; }
}

export interface VerifyInput { dataUrl: string; attestation?: Attestation | null; originalHead?: string | null; reportPos?: { lat: number; lon: number } | null; queuedAt?: string | null; now?: number }
export async function verifyPhoto(env: Env, inp: VerifyInput, findDuplicate: (sha: string) => Promise<{ id: string; created_at: string } | null>): Promise<PhotoVerdict> {
  if (!inp.dataUrl || inp.dataUrl.length > PHOTO_MAX_DATAURL) throw new Error(inp.dataUrl ? "Foto terlalu besar (maks 260 KB setelah kompresi)." : "Foto kosong.");
  const dec = decodeDataUrl(inp.dataUrl); if (!dec || dec.bytes.length < 800) throw new Error("Format foto tidak valid. Gunakan kamera langsung (JPEG/WebP).");
  const now = inp.now ?? Date.now(); const a = inp.attestation || {}; const S: Signal[] = []; const reasons: string[] = [];
  const add = (key: string, label: string, outcome: Signal["outcome"], detail: string, delta: number) => { S.push({ key, label, outcome, detail, delta }); };
  const sha = await sha256Hex(dec.bytes); const info = inspect(dec.bytes);
  let score = 40, forceFlag = false, forceReview = false;

  // 1) capture provenance & liveness
  const src = String(a.source || "");
  if (src === "live_camera") { score += 20; add("provenance", "Asal tangkapan", "pass", "Kamera langsung di aplikasi (getUserMedia)" + (a.camera_label ? " · " + String(a.camera_label).slice(0, 60) : ""), 20); }
  else if (src === "device_camera_input") { score += 8; add("provenance", "Asal tangkapan", "warn", "Kamera perangkat via input capture=environment (OS bisa mengizinkan galeri)", 8); }
  else { score -= 15; forceReview = true; add("provenance", "Asal tangkapan", "fail", "Tanpa atestasi kamera langsung", -15); reasons.push("tanpa bukti kamera langsung"); }
  const capRef = inp.queuedAt && Date.parse(inp.queuedAt) ? Date.parse(inp.queuedAt) : now; // offline queue: freshness is judged at queue time
  const capAt = Date.parse(String(a.captured_at || ""));
  if (Number.isFinite(capAt)) {
    const ageS = Math.round((capRef - capAt) / 1000);
    if (ageS < -120) { score -= 15; forceReview = true; add("freshness", "Waktu tangkapan", "fail", "Waktu tangkapan di masa depan (" + ageS + " dtk) · jam perangkat dimanipulasi?", -15); reasons.push("waktu tangkapan tidak wajar"); }
    else if (ageS <= 300) { score += 10; add("freshness", "Waktu tangkapan", "pass", "Diambil " + Math.max(0, ageS) + " dtk sebelum dikirim" + (inp.queuedAt ? " (antrean offline)" : ""), 10); }
    else { score -= 20; forceReview = true; add("freshness", "Waktu tangkapan", "fail", "Diambil " + Math.round(ageS / 60) + " menit sebelum dikirim (> 5 menit)", -20); reasons.push("foto bukan diambil saat melapor"); }
  } else { score -= 10; add("freshness", "Waktu tangkapan", "warn", "Tidak ada waktu tangkapan", -10); }
  if (a.file_last_modified && src !== "live_camera") {
    const lm = Date.parse(a.file_last_modified); if (Number.isFinite(lm) && capRef - lm > 10 * 60_000) { score -= 20; forceReview = true; add("file_age", "Umur berkas", "fail", "Berkas dibuat " + Math.round((capRef - lm) / 60000) + " menit lalu · kemungkinan foto lama dari galeri", -20); reasons.push("berkas foto lama"); }
  }
  const ld = a.liveness_delta == null ? null : Number(a.liveness_delta);
  if (src === "live_camera") {
    if (ld != null && Number.isFinite(ld) && ld > 0.3) { const d = ld > 0.5 ? 15 : 10; score += d; add("liveness", "Gerak sensor antar-frame", "pass", "Selisih piksel rata-rata " + ld.toFixed(2) + " (2 frame, ±180 ms) · sensor hidup", d); }
    else { score -= 12; forceReview = true; add("liveness", "Gerak sensor antar-frame", "fail", "Selisih " + (ld == null ? "—" : ld.toFixed(2)) + " ≤ 0,30 · frame statis, kemungkinan injeksi gambar/kamera virtual", -12); reasons.push("frame kamera statis"); }
  } else add("liveness", "Gerak sensor antar-frame", "info", "Tidak tersedia untuk input kamera perangkat", 0);

  // 2) binary metadata signature scan (EXIF / XMP / IPTC / C2PA / PNG text chunks)
  const metaText = info.meta.map(latin1).join("\n");
  let origText = ""; let origInfo: ReturnType<typeof inspect> | null = null;
  if (inp.originalHead) { try { const ob = b64ToBytes(inp.originalHead).subarray(0, ORIGINAL_HEAD_MAX); origInfo = inspect(ob); origText = origInfo.meta.map(latin1).join("\n") || latin1(ob.subarray(0, 65536)); } catch {} }
  const hay = metaText + "\n" + origText;
  const aiHits = AI_SIGS.filter(([re]) => re.test(hay)).map(([, n]) => n);
  const c2pa = C2PA_SIG.test(hay), dst = DST_SIG.test(hay);
  if (aiHits.length) { forceFlag = true; add("ai_signature", "Tanda generator AI di metadata", "fail", "Ditemukan: " + aiHits.join(", "), -60); reasons.push("metadata generator AI: " + aiHits.join(", ")); }
  else add("ai_signature", "Tanda generator AI di metadata", "pass", "Tidak ada (" + (info.meta.length + (origInfo?.meta.length || 0)) + " segmen EXIF/XMP/teks dipindai)", 0);
  if (c2pa || dst) { if (/trainedalgorithmicmedia|algorithmicmedia/i.test(hay) || aiHits.length) { forceFlag = true; } else forceReview = true;
    score -= 25; add("c2pa", "Content Credentials (C2PA) / digitalSourceType", "fail", (c2pa ? "Manifest C2PA ditemukan" : "") + (c2pa && dst ? " · " : "") + (dst ? "Tag IPTC digitalSourceType ditemukan" : "") + " · gambar membawa riwayat sumber digital/olah", -25); reasons.push("manifest C2PA/digitalSourceType"); }
  const editHits = EDIT_SIGS.filter(([re]) => re.test(hay)).map(([, n]) => n);
  if (editHits.length) { score -= 25; forceReview = true; add("editing", "Jejak perangkat lunak edit", "fail", editHits.join(", "), -25); reasons.push("diedit dengan " + editHits.join(", ")); }
  else add("editing", "Jejak perangkat lunak edit", "pass", "Tidak ada", 0);
  if (origInfo) { const h = exifHints(origText); if (h.make || h.datetime) add("exif", "EXIF kamera asli", h.make ? "pass" : "info", [h.make ? "Kamera " + h.make : null, h.datetime ? "DateTimeOriginal " + h.datetime : null].filter(Boolean).join(" · "), 0); else add("exif", "EXIF kamera asli", "warn", "Berkas asli tanpa EXIF kamera", 0); }

  // 3) format / dimension anomalies
  const dim = info.width && info.height ? info.width + "x" + info.height : null;
  if (info.format === "unknown") { score -= 20; forceReview = true; add("format", "Format berkas", "fail", "Header tidak dikenali", -20); }
  else if (info.format === "png" && src !== "live_camera") { score -= 15; forceReview = true; add("format", "Format berkas", "fail", "PNG tanpa atestasi kamera langsung (output generator/tangkapan layar umum memakai PNG)", -15); reasons.push("PNG tanpa kamera langsung"); }
  else add("format", "Format berkas", "pass", info.format.toUpperCase() + " · " + Math.round(dec.bytes.length / 1024) + " KB", 0);
  if (dim && AI_SIZES.has(dim)) { score -= 20; forceReview = true; add("dimension", "Dimensi gambar", "fail", dim.replace("x", " × ") + " px = ukuran keluaran model AI yang umum", -20); reasons.push("dimensi khas model AI " + dim); }
  else if (dim && Math.max(info.width!, info.height!) < 240) { score -= 10; forceReview = true; add("dimension", "Dimensi gambar", "warn", dim + " terlalu kecil untuk bukti lapangan", -10); }
  else add("dimension", "Dimensi gambar", dim ? "pass" : "warn", dim ? dim.replace("x", " × ") + " px" : "tidak terbaca", 0);
  if (a.width && a.height && dim && !(a.width === info.width && a.height === info.height)) { score -= 8; add("dimension_match", "Dimensi sesuai atestasi", "warn", "Atestasi " + a.width + "×" + a.height + " ≠ berkas " + dim.replace("x", "×"), -8); }

  // integrity: client hash must match the bytes we received
  if (a.sha256) { if (String(a.sha256).toLowerCase() === sha) { score += 5; add("integrity", "Integritas SHA-256", "pass", "Hash klien cocok · " + sha.slice(0, 12) + "…", 5); } else { score -= 15; forceReview = true; add("integrity", "Integritas SHA-256", "fail", "Hash klien tidak cocok dengan berkas yang diterima", -15); reasons.push("hash tidak cocok"); } }
  else add("integrity", "Integritas SHA-256", "info", sha.slice(0, 12) + "… (tanpa hash klien)", 0);
  // capture GPS vs report pin
  if (a.gps_at_capture && inp.reportPos && Number.isFinite(a.gps_at_capture.lat)) { const d = km(a.gps_at_capture, inp.reportPos);
    if (d <= 2) { score += 5; add("gps", "GPS saat memotret vs pin laporan", "pass", (d * 1000).toFixed(0) + " m dari pin", 5); }
    else if (d > 25) { score -= 15; forceReview = true; add("gps", "GPS saat memotret vs pin laporan", "fail", d.toFixed(1) + " km dari pin laporan", -15); reasons.push("lokasi memotret jauh dari pin"); }
    else add("gps", "GPS saat memotret vs pin laporan", "warn", d.toFixed(1) + " km dari pin", 0); }
  else add("gps", "GPS saat memotret vs pin laporan", "info", "GPS saat memotret tidak dibagikan", 0);

  // 4) duplicate photo (identical SHA-256 already submitted)
  const dup = await findDuplicate(sha).catch(() => null);
  if (dup) { forceFlag = true; score -= 40; add("duplicate", "Foto daur ulang", "fail", "Identik dengan foto laporan " + dup.id.slice(0, 8) + " (" + dup.created_at.slice(0, 16).replace("T", " ") + " UTC)", -40); reasons.push("foto identik sudah pernah dikirim"); }
  else add("duplicate", "Foto daur ulang", "pass", "SHA-256 belum pernah dikirim", 0);

  // 5) optional Vision AI
  const v = await visionHook(env, inp.dataUrl);
  if (v.used && v.synthetic_prob != null) { const d = v.synthetic_prob >= 0.8 ? -30 : v.synthetic_prob >= 0.5 ? -12 : 4; score += d; if (v.synthetic_prob >= 0.8) forceReview = true; add("vision", "Vision AI", d < 0 ? "fail" : "pass", v.note, d); }
  else add("vision", "Vision AI", "info", v.note, 0);

  score = Math.max(0, Math.min(100, Math.round(score)));
  let status: AuthStatus;
  if (forceFlag) { status = "flagged_synthetic"; score = Math.min(score, aiHits.length ? 15 : 25); }
  else if (!forceReview && score >= 75 && src === "live_camera") status = "verified_live";
  else if (!forceReview && score >= 80) status = "verified_live";
  else { status = "needs_review"; score = Math.min(score, 70); }
  const status_label = status === "verified_live" ? "Foto kamera langsung · Terverifikasi" : status === "flagged_synthetic" ? "Ditandai AI/edit · Perlu tinjauan" : "Perlu tinjauan petugas";
  return { score, status, status_label, signals: S, sha256: sha, mime: dec.mime, bytes: dec.bytes.length, width: info.width, height: info.height, format: info.format, reasons, engine: "mitigaze-photo-forensics-v1 (deterministik)", checked_at: new Date(now).toISOString(), vision: v.note };
}
