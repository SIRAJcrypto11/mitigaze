// MitiGaze v4.1 live QA: continuous CDN river vector tiles (Bengkulu), no Overpass dependency, mobile pill label, Hydro method section.
import { chromium } from "playwright";
const BASE = process.env.BASE || "https://mitigaze.pages.dev";
const OUT = "/workspace/mitigaze-qa/";
const PT = { lat: -3.766, lon: 102.313 };
const VIEWS = [["wide", -3.79, 102.29, 11.5], ["upstream", -3.76, 102.35, 12.5], ["north", -3.70, 102.30, 10], ["south", -3.88, 102.28, 12], ["west-coast", -3.80, 102.25, 14], ["z10", -3.80, 102.30, 10]];
const b = await chromium.launch(); const rows = []; let bad = 0;
for (const w of [360, 1280]) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 780 : 860 }, deviceScaleFactor: w < 500 ? 2 : 1 });
  await ctx.addInitScript((pt) => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); try { localStorage.setItem("mitigaze_tour_v35_seen", "1"); localStorage.setItem("mg:tour:done", "1"); localStorage.setItem("mg:pt", JSON.stringify(pt)); localStorage.setItem("mg:basemap", "satelit"); } catch {} }, PT);
  const p = await ctx.newPage(); const errs = [], fails = [], reqs = [], tiles = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("pageerror", (e) => errs.push("pageerror " + String(e).slice(0, 160)));
  p.on("response", (s) => { if (s.status() >= 400) fails.push(s.status() + " " + s.url().slice(0, 110)); });
  p.on("request", (r) => { reqs.push(r.url()); });
  p.on("requestfinished", async (r) => { if (r.url().includes("openfreemap.org") && r.url().endsWith(".pbf")) { const t = r.timing(); tiles.push(Math.round(t.responseEnd)); } });
  const t0 = Date.now();
  await p.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
  await p.waitForFunction(() => !!window.__mgMap && window.__mgMap.loaded(), null, { timeout: 30000 });
  const loadMs = Date.now() - t0;
  for (const [name, lat, lon, z] of VIEWS) {
    if (w >= 500 && !["wide", "upstream"].includes(name)) continue;
    const t1 = Date.now();
    await p.evaluate(([lat, lon, z]) => { window.__mgMap.jumpTo({ center: [lon, lat], zoom: z }); }, [lat, lon, z]);
    await p.waitForFunction(() => window.__mgMap.queryRenderedFeatures({ layers: ["mitigaze-rivers-centerline"] }).length > 0, null, { timeout: 20000, polling: 16 }).catch(() => {});
    const ms = Date.now() - t1;
    await p.evaluate(() => new Promise((r) => { const m = window.__mgMap; const t = setTimeout(r, 15000); m.once("idle", () => { clearTimeout(t); r(); }); m.triggerRepaint(); }));
    const fullMs = Date.now() - t1;
    await p.waitForTimeout(600);
    const st = await p.evaluate(() => {
      const m = window.__mgMap; const cv = m.getCanvas(); const W = cv.clientWidth, H = cv.clientHeight;
      const fs = m.queryRenderedFeatures({ layers: ["mitigaze-rivers-centerline"] });
      const rivers = fs.filter((f) => ["river", "canal"].includes(f.properties.class)); const streams = fs.length - rivers.length; const ditches = m.queryRenderedFeatures({ layers: ["mitigaze-rivers-ditch"] }).length;
      const water = m.queryRenderedFeatures({ layers: ["mitigaze-water-body-fill"] }).length;
      const labels = m.queryRenderedFeatures({ layers: ["mitigaze-rivers-label"] }).length;
      const names = [...new Set(fs.map((f) => f.properties["name:id"] || f.properties.name).filter(Boolean))].slice(0, 8);
      // continuity: collect river/canal line endpoints (screen space) and count "dangling" ones inside the viewport that touch no other line end/vertex, water polygon or sea
      const segs = []; const add = (g) => { if (g.type === "LineString") segs.push(g.coordinates); else if (g.type === "MultiLineString") g.coordinates.forEach((c) => segs.push(c)); };
      rivers.forEach((f) => add(f.geometry));
      const pts = segs.map((c) => c.map(([x, y]) => { const q = m.project([x, y]); return [q.x, q.y]; }));
      const all = fs.flatMap((f) => { const g = f.geometry; const cs = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []; return cs.map((c) => c.map(([x, y]) => { const q = m.project([x, y]); return [q.x, q.y]; })); });
      const near = (a, c, r) => Math.hypot(a[0] - c[0], a[1] - c[1]) <= r;
      let ends = 0, dangling = 0, edge = 0;
      for (const l of pts) for (const e of [l[0], l[l.length - 1]]) { ends++;
        if (e[0] < 12 || e[1] < 12 || e[0] > W - 12 || e[1] > H - 12) { edge++; continue; }
        let hit = false; for (const o of all) { if (o === l) { continue; } for (const v of o) if (near(e, v, 3)) { hit = true; break; } if (hit) break; }
        if (!hit) dangling++; }
      return { ditches, n: fs.length, rivers: rivers.length, streams, water, labels, names, ends, edge, dangling, z: Math.round(m.getZoom() * 10) / 10, loaded: m.areTilesLoaded() };
    });
    const shot = name === "wide" ? (w < 500 ? "v41-mobile-bengkulu-wide.png" : "v41-desktop-rivers.png") : name === "upstream" && w < 500 ? "v41-mobile-bengkulu-upstream.png" : name === "upstream" ? "v41-desktop-upstream.png" : null;
    if (shot) {
      if (w < 500) { await p.click("[data-testid=sheet-minimize]").catch(() => {}); await p.waitForTimeout(500); }
      await p.screenshot({ path: OUT + shot });
      if (w < 500) { await p.click("[data-testid=sheet-pill]").catch(() => {}); await p.waitForTimeout(400); }
    }
    const row = { w, view: name, renderMs: ms, fullMs, ...st }; rows.push(row);
    if (st.n === 0 || !st.loaded) { bad++; console.log("ISSUE no rivers/not loaded", JSON.stringify(row)); }
  }
  // pill label
  let pill = null;
  if (w < 500) {
    await p.evaluate(([la, lo]) => window.__mgMap.jumpTo({ center: [lo, la], zoom: 12 }), [PT.lat, PT.lon]);
    await p.waitForSelector("[data-testid=risk-hud]", { timeout: 20000 });
    await p.click("[data-testid=sheet-minimize]"); await p.waitForTimeout(500);
    pill = await p.evaluate(() => document.querySelector("[data-testid=sheet-pill]")?.innerText || "");
    if (!pill || /Objek terpilih/i.test(pill)) bad++;
    // click on map empty spot to pick another point, then minimize again
    await p.mouse.click(180, 200); await p.waitForTimeout(2500);
    await p.click("[data-testid=sheet-minimize]").catch(() => {}); await p.waitForTimeout(500);
    const pill2 = await p.evaluate(() => document.querySelector("[data-testid=sheet-pill]")?.innerText || "");
    if (!pill2 || /Objek terpilih/i.test(pill2)) bad++;
    pill = pill.replace(/\n/g, " ") + " || after tap: " + pill2.replace(/\n/g, " ");
    await p.click("[data-testid=sheet-pill]").catch(() => {}); await p.waitForTimeout(400);
  }
  // hydro drawer + method
  await p.evaluate(([la, lo]) => window.__mgMap.jumpTo({ center: [lo, la], zoom: 12 }), [PT.lat, PT.lon]);
  await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForSelector("[data-testid=hydro-preview]:not([disabled])", { timeout: 40000 }).catch(() => {});
  const hasPrev = await p.locator("[data-testid=hydro-preview]").count();
  let method = { opened: false, ok: false, overflow: false };
  if (hasPrev) {
    await p.locator("[data-testid=hydro-preview]").scrollIntoViewIfNeeded().catch(() => {});
    await p.click("[data-testid=hydro-preview]"); await p.waitForSelector("[data-testid=hydro-sheet]", { timeout: 8000 });
    const det = p.locator("[data-testid=hydro-method]"); const openedBefore = await det.evaluate((e) => e.open);
    await det.locator("summary").click(); await p.waitForTimeout(400);
    await det.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
    const txt = await det.innerText();
    method = { collapsedByDefault: !openedBefore, opened: true, ok: ["Sentinel-1 SAR", "DEM", "0–28 cm", "GloFAS", "AWLR", "/official", "/api/v3/export/geojson", "jeda aliran"].every((k) => txt.includes(k)), overflow: await p.evaluate(() => [...document.querySelectorAll("[data-testid=hydro-method] *")].some((el) => el.getBoundingClientRect().right > window.innerWidth + 1)) };
    await p.screenshot({ path: OUT + (w < 500 ? "v41-mobile-hydro-method.png" : "v41-desktop-hydro-method.png") });
    if (!method.collapsedByDefault || !method.ok || method.overflow) bad++;
  } else bad++;
  const o = await p.evaluate(() => ({ csp: window.__csp, sw: document.documentElement.scrollWidth, iw: window.innerWidth, ver: document.body.textContent.includes("v4.1") }));
  const overpass = reqs.filter((u) => /\/api\/v4\/rivers|overpass/i.test(u)).length;
  const n = errs.length + o.csp.length + fails.length + (o.sw > o.iw + 1 ? 1 : 0) + overpass; bad += n;
  tiles.sort((a, c) => a - c);
  console.log(JSON.stringify({ w, loadMs, pill, method, errs, csp: o.csp, fails, overflow: o.sw > o.iw + 1, ver: o.ver, overpassRequests: overpass, ofmTiles: tiles.length, tileMedianMs: tiles[Math.floor(tiles.length / 2)], tileP95Ms: tiles[Math.floor(tiles.length * 0.95)] }));
  await ctx.close();
}
console.table(rows.map((r) => ({ w: r.w, view: r.view, z: r.z, renderMs: r.renderMs, fullMs: r.fullMs, lines: r.n, rivers: r.rivers, streams: r.streams, ditches: r.ditches, water: r.water, labels: r.labels, ends: r.ends, edge: r.edge, dangling: r.dangling })));
console.log(rows.filter((r) => r.view === "wide" || r.view === "upstream").map((r) => r.w + " " + r.view + ": " + r.names.join(", ")).join("\n"));
console.log("ISSUES", bad);
await b.close();

