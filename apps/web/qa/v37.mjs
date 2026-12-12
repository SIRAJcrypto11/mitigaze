// MitiGaze v3.7 live QA: SNISHOP.COM SSO (PKCE S256) — routes x 360/1280, console/CSP/overflow, callback error states, authorize URL shape.
import { chromium } from "playwright";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "https://mitigaze.pages.dev";
const C64 = "a".repeat(64);
const ROUTES = ["/", "/login/", "/saya/", "/updates/", "/auth/snishop/callback", "/auth/snishop/callback/?code=" + C64 + "&state=abcdefghijklmnopqrstuvwxyz012345", "/auth/snishop/callback?error=access_denied"];
const b = await chromium.launch(); const rows = []; let bad = 0;
for (const w of [360, 1280]) for (const r of ROUTES) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 780 : 860 } });
  await ctx.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); try { localStorage.setItem("mg:tour:done", "1"); } catch {} });
  const p = await ctx.newPage(); const errs = [], fails = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("pageerror", (e) => errs.push("pageerror " + String(e).slice(0, 160)));
  p.on("response", (s) => { if (s.status() >= 400) fails.push(s.status() + " " + s.url().slice(0, 100)); });
  await p.goto(BASE + r, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(r === "/" ? 5000 : 3000);
  const o = await p.evaluate(() => ({ csp: window.__csp, sw: document.documentElement.scrollWidth, iw: window.innerWidth, v37: document.body.innerText.includes("v3.7"), cb: document.querySelector('[data-testid="sso-callback"]')?.getAttribute("data-state") || null, back: !!document.querySelector('[data-testid="sso-back-login"]'), title: document.querySelector('[data-testid="sso-error"] h1')?.textContent || null, ssoBtn: !!document.querySelector('[data-testid="snishop-sso-btn"]'), qs: location.search }));
  const over = o.sw > o.iw + 1; const n = errs.length + o.csp.length + fails.length + (over ? 1 : 0) + (r.startsWith("/auth") && (o.cb !== "err" || !o.back) ? 1 : 0); bad += n;
  rows.push({ w, r: r.slice(0, 42), errors: errs.length, csp: o.csp.length, failed: fails.length, overflow: over, v37: o.v37, cb: o.cb, back: o.back, ssoBtn: o.ssoBtn, title: o.title, qsLeft: o.qs });
  if (n) console.log("ISSUE", w, r, JSON.stringify({ errs, csp: o.csp, fails, sw: o.sw }));
  if (r === "/login/") await p.screenshot({ path: "qa/v37-login-" + w + ".png", fullPage: true });
  if (r.startsWith("/auth/snishop/callback/?code")) await p.screenshot({ path: "qa/v37-callback-" + w + ".png", fullPage: true });
  await ctx.close();
}
console.table(rows);
// authorize click: follow the real navigation to app.snishop.com and validate PKCE
const ctx = await b.newContext({ viewport: { width: 360, height: 780 } });
const ss = {}; await ctx.exposeBinding("__ss", (_s, k, v) => { ss[k] = v; });
await ctx.addInitScript(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith("mitigaze_sso")) window.__ss(k, v); return o.call(this, k, v); }; });
const p = await ctx.newPage(); const aErrs = []; let auth = null;
p.on("console", (m) => { if (m.type() === "error" && p.url().startsWith(BASE)) aErrs.push(m.text().slice(0, 160)); });
p.on("pageerror", (e) => aErrs.push("pageerror " + String(e).slice(0, 160)));
p.on("request", (rq) => { if (!auth && rq.isNavigationRequest() && rq.url().startsWith("https://app.snishop.com/sso_satellite")) auth = rq.url(); });
await p.goto(BASE + "/login/", { waitUntil: "load" }); await p.waitForSelector('[data-testid="snishop-sso-btn"]', { timeout: 15000 });
await Promise.all([p.waitForURL(/app\.snishop\.com\/login/, { timeout: 30000 }), p.click('[data-testid="snishop-sso-btn"]')]);
const u = new URL(auth); const qq = Object.fromEntries(u.searchParams); const st = ss.mitigaze_sso_state, ver = ss.mitigaze_sso_verifier;
const ok = u.origin + u.pathname === "https://app.snishop.com/sso_satellite" && qq.app === "mitigaze" && qq.redirect_uri === BASE + "/auth/snishop/callback" && qq.state === st && /^[A-Za-z0-9._~-]{32}$/.test(qq.state) && /^[A-Za-z0-9._~-]{64}$/.test(ver) && qq.code_challenge_method === "S256" && qq.code_challenge.length === 43 && qq.code_challenge === createHash("sha256").update(ver).digest("base64url") && aErrs.length === 0;
console.log("AUTHORIZE", ok ? "OK" : "FAIL", JSON.stringify({ app: qq.app, redirect_uri: qq.redirect_uri, state_len: qq.state?.length, verifier_len: ver?.length, challenge_len: qq.code_challenge?.length, method: qq.code_challenge_method, errors: aErrs }));
console.log("LANDED", p.url().slice(0, 140));
await p.screenshot({ path: "qa/v37-snishop-login-360.png" });
if (!ok) bad++;
console.log("TOTAL_ISSUES", bad); await b.close();
