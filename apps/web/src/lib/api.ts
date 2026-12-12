import { cachedLoad, ttlForPath, invalidateAfterWrite } from "./cache";
export const API_ORIGIN = process.env.NEXT_PUBLIC_API_ORIGIN ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type Level = "normal" | "waspada" | "siaga" | "bahaya";
export type Role = "public" | "citizen" | "volunteer" | "official" | "admin" | "owner";

export interface ApiResult<T> { data: T; stale: boolean; }

const TOKEN_KEY = "mg:token";
export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

function detailOf(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d[0] && typeof d[0] === "object" && "msg" in d[0]) return String((d[0] as { msg: string }).msg);
  }
  return fallback;
}

/** fetch wrapper: bearer token, JSON, cached GET fallback when offline/upstream down (partial state). */
export async function api<T>(path: string, init: RequestInit & { json?: unknown; force?: boolean } = {}): Promise<ApiResult<T>> {
  const method = (init.method || "GET").toUpperCase();
  // v4.3: public read-only GETs (living status, alerts, quakes…) share the client cache; user-specific paths have no TTL rule and stay live.
  const ttl = method === "GET" ? ttlForPath(path) : 0;
  if (ttl > 0) return cachedLoad<ApiResult<T>>("api:" + API_ORIGIN + path, () => apiFetch<T>(path, init), { ttlMs: ttl, force: init.force });
  return apiFetch<T>(path, init);
}
async function apiFetch<T>(path: string, init: RequestInit & { json?: unknown; force?: boolean } = {}): Promise<ApiResult<T>> {
  const method = (init.method || "GET").toUpperCase();
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = getToken();
  if (token) headers.Authorization = "Bearer " + token;
  if (init.json !== undefined) headers["Content-Type"] = "application/json";
  const cacheKey = "mg:cache:" + path;
  try {
    const res = await fetch(API_ORIGIN + path, { ...init, method, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body, cache: "no-store" });
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, detailOf(body, "Permintaan gagal (" + res.status + ")"));
    if (method !== "GET") invalidateAfterWrite();
    if (method === "GET") {
      try { localStorage.setItem(cacheKey, JSON.stringify(body)); } catch { /* quota */ }
    }
    try { if (method === "GET") localStorage.setItem("mg:last-sync", new Date().toISOString()); } catch { /* storage full */ }
    const stale = !!(body && typeof body === "object" && ("delayed" in body ? (body as { delayed?: boolean }).delayed : false));
    return { data: body as T, stale };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (method === "GET") {
      const c = typeof window !== "undefined" ? localStorage.getItem(cacheKey) : null;
      if (c) return { data: JSON.parse(c) as T, stale: true };
    }
    throw new ApiError(0, "Mode offline. Data terakhir ditampilkan.");
  }
}

export const LEVEL_LABEL: Record<Level, string> = { normal: "Normal", waspada: "Waspada", siaga: "Siaga", bahaya: "Bahaya" };

export function timeAgo(iso?: string | null): string {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "baru saja";
  if (s < 3600) return Math.floor(s / 60) + " mnt lalu";
  if (s < 86400) return Math.floor(s / 3600) + " jam lalu";
  return Math.floor(s / 86400) + " hari lalu";
}

export function fmtWib(iso?: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) + " WIB";
}

export interface Kelurahan { adm4: string; kelurahan: string; kecamatan: string; kotkab: string; provinsi: string; lat: number; lon: number; }
export interface RiskComponents { bmkg_rain: number; sar_flood_area: number; citizen_reports: number; history: number; raw: Record<string, number>; }
export interface Risk { adm4: string; score: number; level: Level; level_num?: number; components: RiskComponents; delta_3h: number | null; prediction: string | null; ai?: import("@/components/living").AiBrief | null; }
export interface Alert {
  id: string; level: Exclude<Level, "normal">; hazard: string; title: string; message_short: string; message_long: string;
  kelurahan_codes: string[]; starts_at: string; ends_at: string | null; source: string; sequence: number;
  distance_m: number | null; evacuation_point?: { name: string; lat: number; lon: number };
}
export interface Report {
  id: string; type: string; description: string | null; status: string; verified_by_satellite: boolean; confidence: number;
  kelurahan_code: string | null; created_at: string; lat: number; lon: number; verification_label: string;
  verification_status?: "menunggu" | "terkonfirmasi_satelit" | "terverifikasi_relawan" | "ditolak"; status_label?: string; ai_assessment?: ReportAi | null;
}
export interface Quake { event_id: string; magnitude: number; depth_km: number; lat: number; lon: number; location: string; felt?: string; tsunami_potential?: string; occurred_at: string; }

export interface ReportAi { label: string; verdict: "kuat" | "perlu_tinjau" | "meragukan"; score: number; summary: string; checks: { key: string; label: string; ok: boolean }[]; mode: string; generated_at: string }
