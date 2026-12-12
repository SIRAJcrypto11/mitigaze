// MitiGaze v4.3 live QA: edge cache headers + HIT, request budget across tab navigation (SPA + full reload), console/CSP/failed/overflow at 360 + 1280.
import { chromium, request } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE || "https://mitigaze.pages.dev";
const API = process.env.API || "https://mitigaze-api.snishop.workers.dev";
const PT = { lat: -3.766, lon: 102.313 };
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const issues = []; const note = (m) => { issues.push(m); console.log("ISSUE", m); };
const report = { headers: [], nav: {} };

// ---------- A. edge cache headers + HIT on repeat ----------
const ORIGIN = "https://mitigaze.pages.dev";
const rc = await request.newContext({ extraHTTPHeaders: { Origin: ORIGIN } });
const nonce = Date.now() % 100000; // unique grid cell per run so the first call is a genuine MISS
const lat = (-3.4 - (nonce % 50) * 0.02).toFixed(2), lon = (102.0 + (Math.floor(nonce / 50) % 50) * 0.02).toFixed(2);
const nearLat = (Number(lat) + 0.004).toFixed(3), nearLon = (Number(lon) - 0.004).toFixed(3); // same 0.02° cell
const CASES = [
  ["/api/v2/point?lat=" + lat + "&lon=" + lon, "public, max-age=180, s-maxage=300, stale-while-revalidate=600", true],
  ["/api/v2/point?lat=" + nearLat + "&lon=" + nearLon, "public, max-age=180, s-maxage=300, stale-while-revalidate=600", "hit-first"],
  ["/api/v4/hydro-fusion?lat=" + lat + "&lon=" + lon, "public, max-age=180, s-maxage=300, stale-while-revalidate=600", true],
  ["/api/v4/hydro-fusion?lat=" + nearLat + "&lon=" + nearLon, "public, max-age=180, s-maxage=300, stale-while-revalidate=600", "hit-first"],
  ["/api/v1/alerts", "public, max-age=120, s-maxage=180, stale-while-revalidate=300", true],
  ["/api/v1/living/status", "public, max-age=120, s-maxage=180, stale-while-revalidate=300", true],
  ["/api/v2/earthquakes", "public, max-age=120, s-maxage=180, stale-while-revalidate=300", true],
  ["/api/v2/quakes", "public, max-age=120, s-maxage=180, stale-while-revalidate=300", true],
  ["/api/v2/floods", "public, max-age=120, s-maxage=180, stale-while-revalidate=300", true],
  ["/api/v2/sentinel?bbox=102,-5,106,-1", "public, max-age=300, s-maxage=600, stale-while-revalidate=900", true],
  ["/api/v3/export/geojson", "public, max-age=120, s-maxage=180", true],
  ["/api/v3/auth/sso-status", "public, max-age=600, s-maxage=900", true],
];
for (const [path, cc, mode] of CASES) {
  const a = await rc.get(API + path); const b = await rc.get(API + path);
  const ha = a.headers(), hb = b.headers();
  const row = { path: path.split("?")[0] + (path.includes("?") ? "?…" : ""), status: b.status(), cc: hb["cache-control"], first: ha["x-mitigaze-cache"], second: hb["x-mitigaze-cache"], layer: hb["x-mitigaze-cache-layer"], acao: hb["access-control-allow-origin"] };
  report.headers.push(row);
  if (a.status() !== 200 || b.status() !== 200) note("status " + a.status() + "/" + b.status() + " " + path);
  if (ha["cache-control"] !== cc || hb["cache-control"] !== cc) note("Cache-Control mismatch " + path + ": " + hb["cache-control"]);
  if (!["HIT", "STALE"].includes(hb["x-mitigaze-cache"])) note("repeat call not HIT " + path + ": " + hb["x-mitigaze-cache"]);
  if (mode === true && !["MISS", "HIT", "STALE"].includes(ha["x-mitigaze-cache"])) note("first call header missing " + path);
  if (mode === "hit-first" && ha["x-mitigaze-cache"] !== "HIT") note("nearby point did not share the 2 km grid cell (" + ha["x-mitigaze-cache"] + ") " + path);
  if (hb["access-control-allow-origin"] !== ORIGIN) note("CORS not preserved on cached response " + path + ": " + hb["access-control-allow-origin"]);
}
for (const [path, method] of [["/api/v3/reports", "GET"], ["/api/v1/auth/me", "GET"], ["/api/v1/reports", "GET"], ["/api/v3/audit", "GET"], ["/api/v2/reports", "GET"]]) {
  const r = await rc.fetch(API + path, { method }); const cc = r.headers()["cache-control"];
  report.headers.push({ path, status: r.status(), cc });
  if (cc !== "no-store") note("expected no-store on " + path + ", got " + cc);
}
const pr = await rc.post(API + "/api/v1/auth/demo-login", { data: { role: "citizen" } }); // mutation: must never be cacheable
if (pr.headers()["cache-control"] !== "no-store") note("POST demo-login not no-store: " + pr.headers()["cache-control"]);
await rc.dispose();

// ---------- B. browser: request budget + health ----------
const b = await chromium.launch();
const apiHost = new URL(API).host;
const stepsDef = [["/", "Peta"], ["/alerts", "Peringatan"], ["/saya", "Saya"], ["/", "Peta"], ["/alerts", "Peringatan"], ["/", "Peta"]];
for (const w of [360, 1280]) {
  const mob = w < 500, tag = w + "px";
  const ctx = await b.newContext({ viewport: { width: w, height: mob ? 780 : 860 }, deviceScaleFactor: mob ? 2 : 1, userAgent: UA });
  await ctx.addInitScript((pt) => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); try { if (!sessionStorage.getItem("__init")) { sessionStorage.setItem("__init", "1"); localStorage.setItem("mitigaze_tour_v35_seen", "1"); localStorage.setItem("mg:tour:done", "1"); localStorage.setItem("mg:pt", JSON.stringify(pt)); localStorage.setItem("mg:basemap", "satelit"); } } catch {} }, PT);
  const p = await ctx.newPage(); const errs = [], fails = []; let calls = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("pageerror", (e) => errs.push("pageerror " + String(e).slice(0, 160)));
  p.on("response", (s) => { if (s.status() >= 400) fails.push(s.status() + " " + s.url().slice(0, 110)); });
  p.on("requestfailed", (r) => fails.push("FAILED " + r.failure()?.errorText + " " + r.url().slice(0, 100)));
  p.on("request", (r) => { const u = new URL(r.url()); if (u.host === apiHost) calls.push(r.method() + " " + u.pathname); });
  const overflow = async (where) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 1) note(where + " [" + tag + "]: horizontal overflow " + o + "px"); };
  const link = (path) => p.locator('a[href^="' + path + '"]:visible').first();
  const seq = async (label, go) => {
    const out = [];
    for (let i = 0; i < stepsDef.length; i++) {
      calls = []; const [path] = stepsDef[i];
      await go(path, i); await p.waitForTimeout(i === 0 ? 5000 : 3500);
      out.push({ step: (i + 1) + ". " + path, api_calls: calls.length, calls: [...calls] });
    }
    report.nav[label + " " + tag] = out;
    return out;
  };
  // B1: in-app navigation (client-side routing, memory + sessionStorage cache)
  await p.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
  await p.waitForFunction(() => !!window.__mgMap && window.__mgMap.loaded(), null, { timeout: 30000 }).catch(() => note("map not loaded " + tag));
  const ver = await p.evaluate(() => document.body.textContent.match(/v4\.\d/)?.[0] || ""); if (ver !== "v4.3") note("version badge " + ver + " [" + tag + "]");
  await p.waitForTimeout(3500);
  const first = calls.length; const firstSet = [...calls];
  const spa = [{ step: "1. / (cold load)", api_calls: first, calls: firstSet }];
  for (let i = 1; i < stepsDef.length; i++) {
    calls = []; const [path] = stepsDef[i];
    await p.locator("[data-testid=detail-close]:visible").first().click({ timeout: 1500 }).catch(() => undefined); await p.keyboard.press("Escape");
    const l = link(path === "/" ? "/" : path);
    if (path === "/") { await p.locator('a[href="/"]:visible').first().click().catch(async () => { await p.goBack(); }); } else await l.click();
    await p.waitForTimeout(3500);
    spa.push({ step: (i + 1) + ". " + path, api_calls: calls.length, calls: [...calls] });
    await overflow(path);
  }
  report.nav["spa " + tag] = spa;
  const ret = spa.slice(3).reduce((s, x) => s + x.api_calls, 0); if (ret > 1) note("return visits (SPA) fired " + ret + " API calls [" + tag + "]");
  // B2: full reloads in the same tab (memory lost, sessionStorage cache survives)
  calls = [];
  const full = [];
  for (const [path] of stepsDef) { calls = []; await p.goto(BASE + path, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(3500); full.push({ step: "reload " + path, api_calls: calls.length, calls: [...calls] }); }
  report.nav["reload " + tag] = full;
  // overflow on remaining routes
  for (const path of ["/lapor", "/official", "/updates", "/tentang", "/login"]) { await p.goto(BASE + path, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(1500); await overflow(path); }
  const csp = await p.evaluate(() => window.__csp || []); if (csp.length) note("CSP violations [" + tag + "]: " + csp.slice(0, 3).join(" | "));
  if (errs.length) note("console errors [" + tag + "]: " + [...new Set(errs)].slice(0, 4).join(" | "));
  if (fails.length) note("failed requests [" + tag + "]: " + [...new Set(fails)].slice(0, 5).join(" | "));
  await ctx.close();
}
await b.close();
// ---------- C. source audit: every timer is visibility-aware ----------
const grep = (await import("node:child_process")).execSync("grep -rn 'setInterval' src | grep -v 'src/lib/cache.ts' || true", { cwd: new URL("..", import.meta.url).pathname }).toString().trim().split("\n").filter(Boolean);
report.timers_outside_cache_ts = grep.map((l) => l.slice(0, 120));
for (const l of grep) if (!/useNow|loaded\.current/.test(l)) note("raw setInterval outside visibleInterval: " + l.slice(0, 100));
console.log(JSON.stringify(report, null, 1));
fs.writeFileSync("/workspace/mitigaze-qa/v43-report.json", JSON.stringify(report, null, 1));
console.log(issues.length ? "ISSUES: " + issues.length : "QA v43: 0 issues");
process.exit(issues.length ? 1 : 0);
