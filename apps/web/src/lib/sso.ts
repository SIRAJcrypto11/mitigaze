// SNISHOP.COM satellite SSO (app.snishop.com PR #348): OAuth-style authorize + PKCE S256, exchange via MitiGaze edge API.
export const SSO_STATE_KEY = "mitigaze_sso_state";
export const SSO_VERIFIER_KEY = "mitigaze_sso_verifier";
export const SSO_AUTHORIZE_URL = "https://app.snishop.com/sso_satellite";
export const SSO_CALLBACK_PATH = "/auth/snishop/callback";
export interface SnishopSso { enabled: boolean; authorize_url: string; app: string; callback_path: string }

const URLSAFE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
export function randomUrlSafe(len: number) {
  const out: string[] = []; const buf = new Uint8Array(len * 2);
  while (out.length < len) { crypto.getRandomValues(buf); for (const b of buf) { if (b < 198 && out.length < len) out.push(URLSAFE[b % 66]); } }
  return out.join("");
}
export function b64url(bytes: ArrayBuffer) { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
export async function pkceChallenge(verifier: string) { return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))); }
export const ssoRedirectUri = () => window.location.origin + SSO_CALLBACK_PATH;

/** Builds the authorize URL, persisting state + verifier in sessionStorage, then navigates to app.snishop.com. */
export async function startSnishopSso(cfg?: Partial<SnishopSso> | null) {
  const state = randomUrlSafe(32), verifier = randomUrlSafe(64);
  sessionStorage.setItem(SSO_STATE_KEY, state); sessionStorage.setItem(SSO_VERIFIER_KEY, verifier);
  const q = new URLSearchParams({ app: cfg?.app || "mitigaze", redirect_uri: window.location.origin + (cfg?.callback_path || SSO_CALLBACK_PATH), state, code_challenge: await pkceChallenge(verifier), code_challenge_method: "S256" });
  const base = cfg?.authorize_url && /^https:\/\/app\.snishop\.com\//.test(cfg.authorize_url) ? cfg.authorize_url : SSO_AUTHORIZE_URL;
  window.location.assign(base + "?" + q.toString());
}
