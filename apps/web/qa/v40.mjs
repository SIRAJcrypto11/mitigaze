// MitiGaze v4.0 live QA: Hydro-Fusion Engine — river layer, Analisis Hulu–Hilir preview, Hydro-Fusion 48 Jam drawer, /updates v4.0, routes x 360/1280.
import { chromium } from "playwright";
const BASE = process.env.BASE || "https://mitigaze.pages.dev";
const OUT = "/workspace/mitigaze-qa/";
const PT = { lat: -3.766, lon: 102.313 }; // Pematang Gubernur, Bengkulu
const ROUTES = ["/", "/alerts/", "/lapor/", "/saya/", "/updates/", "/tentang/", "/login/", "/official/"];
const b = await chromium.launch(); const rows = []; let bad = 0;
const mk = async (w) => {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 780 : 860 }, deviceScaleFactor: w < 500 ? 2 : 1 });
  await ctx.addInitScript((pt) => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); try { localStorage.setItem("mitigaze_tour_v35_seen", "1"); localStorage.setItem("mg:tour:done", "1"); localStorage.setItem("mg:pt", JSON.stringify(pt)); localStorage.setItem("mg:basemap", "satelit"); } catch {} }, PT);
  const p = await ctx.newPage(); const errs = [], fails = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("pageerror", (e) => errs.push("pageerror " + String(e).slice(0, 160)));
  p.on("response", (s) => { if (s.status() >= 400) fails.push(s.status() + " " + s.url().slice(0, 110)); });
  return { ctx, p, errs, fails };
};
const state = (p) => p.evaluate(() => ({ csp: window.__csp, sw: document.documentElement.scrollWidth, iw: window.innerWidth, v40: document.body.innerText.includes("v4.0") }));
for (const w of [360, 1280]) {
  // 1) map + rivers + hydro drawer
  const { ctx, p, errs, fails } = await mk(w);
  await p.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
  await p.waitForFunction(() => !!window.__mgMap && window.__mgMap.loaded(), null, { timeout: 30000 });
  await p.evaluate((pt) => window.__mgMap.jumpTo({ center: [pt.lon, pt.lat], zoom: 13 }), PT);
  // select Pematang Gubernur like a user: search box -> first hit (flies to zoom 13 and sets the point)
  await p.fill("input[aria-label='Cari lokasi']", "Pematang Gubernur"); await p.waitForSelector("ul[role=listbox] button", { timeout: 15000 });
  await p.click("ul[role=listbox] button >> nth=0"); await p.waitForTimeout(1500);
  if (w >= 500) await p.evaluate(() => window.__mgMap.panBy([180, 0], { duration: 0 }));
  let rivers = 0; for (let i = 0; i < 40 && !rivers; i++) { await p.waitForTimeout(1000); rivers = await p.evaluate(() => { const m = window.__mgMap; const n = m.querySourceFeatures("rivers").length; return n || (m.getLayoutProperty("rivers-vt-line", "visibility") === "visible" ? -1 : 0); }); }
  await p.waitForTimeout(2500);
  const names = await p.evaluate(() => [...new Set(window.__mgMap.querySourceFeatures(window.__mgMap.getLayoutProperty("rivers-vt-line", "visibility") === "visible" ? "ofm" : "rivers", window.__mgMap.getLayoutProperty("rivers-vt-line", "visibility") === "visible" ? { sourceLayer: "waterway" } : undefined).map((f) => f.properties.name).filter(Boolean))].slice(0, 6));
  const loc = await p.evaluate(() => document.querySelector("[data-testid=risk-hud] h1")?.textContent || "");
  const rendered = await p.evaluate(() => window.__mgMap.queryRenderedFeatures({ layers: ["rivers-line"] }).length);
  const labels = await p.evaluate(() => window.__mgMap.queryRenderedFeatures({ layers: ["rivers-label"] }).length);
  if (w < 500) { await p.click("[data-testid=sheet-minimize]").catch(() => {}); await p.waitForTimeout(800); await p.screenshot({ path: OUT + "v40-mobile-map-rivers.png" }); await p.click("[data-testid=sheet-pill]").catch(() => {}); await p.waitForTimeout(600); }
  else await p.screenshot({ path: OUT + "v40-desktop-map-rivers.png" });
  try { await p.waitForSelector("[data-testid=hydro-preview]:not([disabled])", { timeout: 40000 }); }
  catch (e) { await p.screenshot({ path: OUT + "v40-fail-" + w + ".png" }); console.log("FAIL preview", w, await p.evaluate(() => (document.querySelector("[data-testid=panel]")?.innerText || "").slice(0, 400)), JSON.stringify({ errs, fails })); throw e; }
  const preview = await p.textContent("[data-testid=hydro-preview-line]");
  await p.click("[data-testid=hydro-preview]"); await p.waitForSelector("[data-testid=hydro-sheet]", { timeout: 8000 }); await p.waitForTimeout(900);
  const sheet = await p.evaluate(() => { const s = document.querySelector("[data-testid=hydro-sheet] > div.relative"); const r = s.getBoundingClientRect(); const svg = document.querySelector("[data-testid=hydro-chart] svg");
    return { tiles: document.querySelectorAll("[data-testid=hydro-tiles] > div").length, bars: svg ? svg.querySelectorAll("rect").length : 0, path: !!svg?.querySelector("path")?.getAttribute("d"), peak: !!document.querySelector("[data-testid=hydro-peak]"), guidance: document.querySelectorAll("[data-testid=hydro-guidance] li").length,
      tileText: [...document.querySelectorAll("[data-testid=hydro-tiles] dd:first-of-type")].map((d) => d.textContent), sheetW: Math.round(r.width), svgW: svg ? Math.round(svg.getBoundingClientRect().width) : 0, innerOverflow: [...s.querySelectorAll("*")].some((el) => el.getBoundingClientRect().right > window.innerWidth + 1) }; });
  await p.screenshot({ path: OUT + (w < 500 ? "v40-mobile-hydro-detail.png" : "v40-desktop-hydro-detail.png") });
  await p.keyboard.press("Escape"); await p.waitForTimeout(300); const closed = (await p.locator("[data-testid=hydro-sheet]").count()) === 0;
  const o = await state(p); const over = o.sw > o.iw + 1;
  const n = errs.length + o.csp.length + fails.length + (over ? 1 : 0) + (rivers <= 0 ? 1 : 0) + (sheet.tiles !== 4 || !sheet.path || !sheet.peak || sheet.guidance !== 2 || sheet.innerOverflow ? 1 : 0) + (closed ? 0 : 1);
  bad += n; rows.push({ w, r: "/ map+hydro", loc, labels, errors: errs.length, csp: o.csp.length, failed: fails.length, overflow: over, rivers, rendered, names: names.join("|"), preview, tiles: sheet.tiles, tileText: sheet.tileText.join(" / "), bars: sheet.bars, curve: sheet.path, peak: sheet.peak, guidance: sheet.guidance, svgW: sheet.svgW, innerOverflow: sheet.innerOverflow, escCloses: closed, v40: o.v40 });
  if (n) console.log("ISSUE", w, "/", JSON.stringify({ errs, csp: o.csp, fails, sw: o.sw, rivers, sheet }));
  await ctx.close();
  // 2) all routes
  for (const r of ROUTES.slice(1)) {
    const { ctx, p, errs, fails } = await mk(w);
    await p.goto(BASE + r, { waitUntil: "load", timeout: 45000 }); await p.waitForTimeout(3000);
    const o = await state(p); const over = o.sw > o.iw + 1; const needV = r === "/updates/" && !o.v40;
    const n = errs.length + o.csp.length + fails.length + (over ? 1 : 0) + (needV ? 1 : 0); bad += n;
    rows.push({ w, r, errors: errs.length, csp: o.csp.length, failed: fails.length, overflow: over, v40: o.v40 });
    if (n) console.log("ISSUE", w, r, JSON.stringify({ errs, csp: o.csp, fails, sw: o.sw }));
    await ctx.close();
  }
}
console.table(rows); console.log("TOTAL ISSUES", bad); await b.close(); process.exit(bad ? 1 : 0);
