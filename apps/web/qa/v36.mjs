// MitiGaze v3.6 live QA: 8 routes x 360/1280 — console errors, CSP violations, failed requests, horizontal overflow.
import { chromium } from "playwright";
const BASE = process.env.BASE || "https://mitigaze.pages.dev";
const ROUTES = ["/", "/alerts/", "/lapor/", "/saya/", "/official/", "/tentang/", "/updates/", "/login/"];
const b = await chromium.launch();
const rows = []; let bad = 0;
for (const w of [360, 1280]) for (const r of ROUTES) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 780 : 860 }, permissions: ["geolocation"], geolocation: { latitude: -6.2, longitude: 106.85 } });
  await ctx.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); });
  const p = await ctx.newPage(); const errs = [], fails = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("pageerror", (e) => errs.push("pageerror " + String(e).slice(0, 160)));
  p.on("requestfailed", (q) => { const f = q.failure()?.errorText || ""; if (!/ERR_ABORTED|NS_BINDING_ABORTED/.test(f)) fails.push(q.url().slice(0, 100) + " " + f); });
  p.on("response", (s) => { if (s.status() >= 400) fails.push(s.status() + " " + s.url().slice(0, 100)); });
  await p.goto(BASE + r, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(r === "/" ? 6000 : 3000);
  const o = await p.evaluate(() => ({ csp: window.__csp, sw: document.documentElement.scrollWidth, iw: window.innerWidth, meta: document.querySelector('meta[name="snijaga-verify"]')?.getAttribute("content") || null, v: document.body.innerText.includes("v3.6"), login: !!document.querySelector('[data-testid="login-panel"]') }));
  const over = o.sw > o.iw + 1; const n = errs.length + o.csp.length + fails.length + (over ? 1 : 0); bad += n;
  rows.push({ w, r, errors: errs.length, csp: o.csp.length, failed: fails.length, overflow: over, v36: o.v, meta: !!o.meta, login: o.login });
  if (n) console.log("ISSUE", w, r, JSON.stringify({ errs, csp: o.csp, fails, sw: o.sw }));
  if (w === 360 && r === "/login/") await p.screenshot({ path: "qa/v36-login-360.png", fullPage: true });
  if (w === 1280 && r === "/login/") await p.screenshot({ path: "qa/v36-login-1280.png", fullPage: true });
  if (w === 360 && r === "/saya/") await p.screenshot({ path: "qa/v36-saya-360.png", fullPage: true });
  await ctx.close();
}
console.table(rows); console.log("TOTAL_ISSUES", bad); await b.close();
