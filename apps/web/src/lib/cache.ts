// MitiGaze v4.3 — client request budget: memory + sessionStorage cache, in-flight de-duplication, ~2 km coordinate grid,
// tab-visibility-aware timers. Goal: navigating / → /alerts → /saya → / costs ZERO repeat Worker calls inside the TTL.

type Entry = { at: number; v: unknown };
const mem = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const SS = "mg:c43:";
const hasWindow = () => typeof window !== "undefined";

/** Snap a coordinate to a ~2 km grid (0.02°) so nearby users / small map drags share one cached response. */
export function snapCoord(n: number, step = 0.02): number { return Number((Math.round(n / step) * step).toFixed(2)); }
/** "lat=-3.76&lon=102.32" (grid-snapped) for /api/v2/point and /api/v4/hydro-fusion. */
export const snapQuery = (lat: number, lon: number) => "lat=" + snapCoord(lat).toFixed(2) + "&lon=" + snapCoord(lon).toFixed(2);

function readSS(k: string): Entry | null { if (!hasWindow()) return null; try { const s = sessionStorage.getItem(SS + k); return s ? (JSON.parse(s) as Entry) : null; } catch { return null; } }
function writeSS(k: string, e: Entry) { if (!hasWindow()) return; try { sessionStorage.setItem(SS + k, JSON.stringify(e)); } catch { /* storage full or blocked: memory cache still works */ } }

export interface CacheOpts { ttlMs: number; storageKey?: string; persist?: boolean; /** bypass the cache and refetch (manual refresh buttons) */ force?: boolean }

/** Generic cached loader: fresh memory → fresh sessionStorage → one shared in-flight request. On failure serves a stale copy if any. */
export async function cachedLoad<T>(key: string, loader: () => Promise<T>, o: CacheOpts): Promise<T> {
  const k = o.storageKey || key; const now = Date.now();
  if (!o.force) {
    const m = mem.get(k); if (m && now - m.at < o.ttlMs) return m.v as T;
    if (o.persist !== false) { const s = readSS(k); if (s && now - s.at < o.ttlMs) { mem.set(k, s); return s.v as T; } }
    const f = inflight.get(k); if (f) return f as Promise<T>;
  }
  const p = (async () => {
    try {
      const v = await loader(); const e = { at: Date.now(), v }; mem.set(k, e); if (o.persist !== false) writeSS(k, e); return v;
    } catch (err) {
      const stale = mem.get(k) ?? (o.persist !== false ? readSS(k) : null); if (stale) return stale.v as T; throw err;
    } finally { inflight.delete(k); }
  })();
  inflight.set(k, p); return p;
}

/** GET a JSON URL through the cache (one network request per URL per TTL, however many components ask). */
export function cachedFetchJson<T = unknown>(url: string, o: CacheOpts): Promise<T> {
  return cachedLoad<T>(url, async () => { const r = await fetch(url, { headers: { Accept: "application/json" } }); if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<T>; }, o);
}

/** Drop cached entries whose key contains `part` (call after a successful write, e.g. new citizen report). */
export function invalidateCache(part: string) {
  for (const k of [...mem.keys()]) if (k.includes(part)) mem.delete(k);
  if (hasWindow()) { try { for (let i = sessionStorage.length - 1; i >= 0; i--) { const k = sessionStorage.key(i); if (k && k.startsWith(SS) && k.includes(part)) sessionStorage.removeItem(k); } } catch { /* ignore */ } }
}

/** After any successful write (POST/PATCH/DELETE) drop the public feeds a write can change, so the next read is fresh. */
export function invalidateAfterWrite() { for (const p of ["/api/v3/hazards", "/api/v3/briefing", "/api/v1/alerts", "/api/v1/living", "/api/v2/reports", "/api/v2/proactive"]) invalidateCache(p); }

const MIN = 60_000;
/** TTL policy per public, read-only endpoint. User-specific / mutation endpoints are deliberately absent (never cached). */
const RULES: [RegExp, number][] = [
  [/^\/api\/v1\/living\/status/, 3 * MIN], [/^\/api\/v1\/alerts(\?|$)/, 3 * MIN], [/^\/api\/v2\/(quakes|earthquakes|floods)/, 3 * MIN], [/^\/api\/v2\/sentinel/, 10 * MIN],
  [/^\/api\/v2\/point/, 5 * MIN], [/^\/api\/v4\/hydro-fusion/, 5 * MIN], [/^\/api\/v3\/auth\/sso-status/, 15 * MIN], [/^\/api\/v3\/(hazards|briefing)/, 3 * MIN],
  [/^\/api\/v2\/reports(\?|$)/, MIN], [/^\/api\/v2\/search/, 60 * MIN], [/^\/api\/v2\/proactive\/(feed|status)/, 2 * MIN], [/^\/health\/deep/, 2 * MIN],
];
export const ttlForPath = (path: string): number => { for (const [re, ttl] of RULES) if (re.test(path)) return ttl; return 0; };

/** setInterval that never fires while the tab is hidden and catches up once (if due) when the tab becomes visible again. */
export function visibleInterval(fn: () => void, ms: number): () => void {
  let last = Date.now();
  const run = () => { last = Date.now(); fn(); };
  const t = setInterval(() => { if (typeof document !== "undefined" && document.hidden) return; run(); }, ms);
  const onVis = () => { if (!document.hidden && Date.now() - last >= ms) run(); };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
  return () => { clearInterval(t); if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis); };
}
