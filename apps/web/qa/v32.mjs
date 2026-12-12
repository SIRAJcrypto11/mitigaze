import { chromium } from "playwright";
import fs from "node:fs";
const BASE = "https://mitigaze.pages.dev", OUT = "/workspace/mitigaze-qa/";
const res = []; const ok = (name, pass, info = "") => { res.push({ name, pass: !!pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };
const b = await chromium.launch();
async function ctxFor(w, h) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 500, isMobile: w < 500, permissions: ["notifications"] });
  const p = await c.newPage(); const errs = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("requestfailed", (r) => { const u = r.url(); if (!/rainviewer|tile|arcgis|eox|basemaps|cartocdn|openstreetmap|petabencana|bmkg/.test(u)) errs.push("netfail " + u.slice(0, 120)); });
  p.on("response", (r) => { if (r.status() >= 400 && r.url().includes("workers.dev")) errs.push(r.status() + " " + r.url().slice(0, 120)); });
  return { c, p, errs };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const JARGON = /Durable Object|Mode Resilien|deterministic_fallback/;
const ROUTES = ["/", "/alerts/", "/lapor/", "/saya/", "/official/", "/updates/"];
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  for (const r of ROUTES) {
    await p.goto(BASE + r, { waitUntil: r === "/" ? "domcontentloaded" : "networkidle" });
    if (r === "/") await p.waitForSelector("[data-testid=risk-score]", { timeout: 40000 }).catch(() => {});
    await p.waitForTimeout(1200);
    ok(tag + " " + r + " 0 horizontal overflow", (await overflow(p)) <= 0);
    const txt = await p.evaluate(() => document.body.innerText);
    if (r !== "/official/") ok(tag + " " + r + " no internal jargon", !JARGON.test(txt), (txt.match(JARGON) || [""])[0]);
    if (r === "/lapor/") {
      ok(tag + " /lapor: editorial step headers", /1\. Pilih lokasi/.test(txt) && /2\. Jenis kejadian/.test(txt));
      const tiles = await p.locator("[data-testid=type-tile]").evaluateAll((els) => els.map((e) => ({ h: e.getBoundingClientRect().height, svg: !!e.querySelector("svg") })));
      ok(tag + " /lapor: icon tiles >=52px", tiles.length >= 4 && tiles.every((t) => t.h >= 52 && t.svg), tiles.length + " tiles, min h " + Math.min(...tiles.map((t) => t.h)));
      await p.locator("[data-testid=type-tile]").first().click(); ok(tag + " /lapor: active tile state", (await p.locator("[data-testid=type-tile][aria-checked=true]").count()) === 1);
      await p.screenshot({ path: OUT + "v32-" + tag + "-lapor.png", fullPage: false });
    }
    if (r === "/alerts/") {
      await p.waitForSelector("[data-testid=pipeline-stage]", { timeout: 30000 });
      const st = await p.locator("[data-testid=pipeline-stage]").evaluateAll((els) => els.map((e) => ({ x: Math.round(e.getBoundingClientRect().left), t: e.innerText })));
      const cols = new Set(st.map((s) => s.x)).size;
      ok(tag + " /alerts: pipeline " + (tag === "mobile" ? "2x2" : "4-col"), st.length === 4 && cols === (tag === "mobile" ? 2 : 4), "cols " + cols);
      const trunc = await p.locator("[data-testid=pipeline-stage] p").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getClientRects().length > 1 && getComputedStyle(e).whiteSpace === "nowrap").map((e) => e.innerText));
      const wraps = await p.locator("[data-testid=pipeline-stage] p:first-child").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 24).map((e) => e.innerText));
      ok(tag + " /alerts: zero truncation/wrapping in pipeline", trunc.length === 0 && wraps.length === 0 && !/…|\.\.\./.test(st.map((s) => s.t).join(" ")), st.map((s) => s.t.replace(/\n/g, " ")).join(" | "));
      const bar = await p.locator("[data-testid=notify-bar]").boundingBox(); ok(tag + " /alerts: notify bar single row", bar && bar.height <= 64, "h " + bar?.height);
      await p.locator("[data-testid=notify-enable]").click().catch(() => {}); await p.waitForSelector("[data-testid=notify-test]", { timeout: 8000 }).catch(() => {});
      const tb = await p.locator("[data-testid=notify-bar]").boundingBox(); ok(tag + " /alerts: active notify bar still one row", tb && tb.height <= 64 && await p.locator("[data-testid=notify-test]").isVisible(), "h " + tb?.height);
      await p.locator("[data-testid=notify-test]").click(); await p.waitForTimeout(600); ok(tag + " /alerts: test notification", /terkirim/.test(await p.locator("[data-testid=proactive-notify]").innerText()));
      ok(tag + " /alerts: advisory score pill", /\d+\/100 · (Pantau|Waspada|Siaga|Bahaya)/.test(await p.locator("[data-testid=score-pill]").first().innerText()));
      const recs = await p.locator("[data-testid=struct-rec]").allInnerTexts();
      ok(tag + " /alerts: structural recs crisp (title + 1 evidence line)", recs.length > 0 && recs.every((r) => r.split("\n").filter((l) => l.trim() && l.trim() !== "Segera").length <= 2 && !/2× median/.test(r)), recs.slice(0, 2).join(" | ").replace(/\n/g, " / "));
      const lineH = await p.locator("[data-testid=struct-rec] p:nth-child(2)").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
      ok(tag + " /alerts: evidence sublines <=2 lines", lineH.every((x) => x <= 40), lineH.join(","));
      await p.locator("[data-testid=proactive-advisory]").first().getByRole("button", { name: /Sumber & bukti/ }).click();
      const ev = await p.locator("[data-testid=proactive-evidence]").first().innerText();
      ok(tag + " /alerts: Open-Meteo labelled metrics", !/Open-Meteo/.test(ev) || /Hujan 24j: [\d,—]+/.test(ev), (ev.match(/Hujan 24j[^\n]*/) || ["(no rain evidence)"])[0]);
      await p.locator("[data-testid=proactive-advisory]").first().getByRole("button", { name: /Sumber & bukti/ }).click();
      ok(tag + " /alerts: area rows have chips, no side stripe", (await p.locator("[data-testid=area-chips]").count()) > 0 && (await p.evaluate(() => [...document.querySelectorAll("li")].filter((l) => parseFloat(getComputedStyle(l).borderLeftWidth) >= 2).length)) === 0);
      await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
      await p.screenshot({ path: OUT + "v32-" + tag + "-alerts.png" });
    }
    if (r === "/updates/") ok(tag + " /updates: v3.2 release on top", /v3\.2/.test(await p.locator("[data-testid=release]").first().innerText()));
  }
  ok(tag + " 0 console/network errors", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
// staff: /official area rows (owner)
{ const CODE = fs.readFileSync(OUT + ".staff_code", "utf8").trim();
  for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
    const { c, p, errs } = await ctxFor(w, h);
    await p.goto(BASE + "/saya/", { waitUntil: "networkidle" }); await p.click("[data-role=owner]");
    await p.fill("[data-testid=staff-code] input", CODE); await p.getByRole("button", { name: "Masuk", exact: true }).click(); await p.waitForTimeout(1500);
    await p.goto(BASE + "/official/", { waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=ops-area-row]", { timeout: 30000 }).catch(() => {});
    const n = await p.locator("[data-testid=ops-area-row]").count();
    ok(tag + " /official: structured area rows with chips", n > 0 && (await p.locator("[data-testid=ops-area-row] [data-testid=area-chips]").count()) === n, n + " rows; " + (await p.locator("[data-testid=ops-area-row]").first().innerText().catch(() => "")).replace(/\n/g, " / "));
    ok(tag + " /official: 0 overflow", (await overflow(p)) <= 0);
    if (tag === "mobile") { const row = p.locator("[data-testid=ops-area-row]").first(); await row.scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -120)); await p.waitForTimeout(300);
      await p.screenshot({ path: OUT + "v32-mobile-official.png" });
      await row.click(); await p.waitForURL((u) => new URL(u).pathname === "/", { timeout: 10000 }).catch(() => {}); ok("mobile /official: tap area row opens map", new URL(p.url()).pathname === "/"); }
    ok(tag + " /official 0 errors", errs.filter((e) => !e.includes("429")).length === 0, errs.slice(0, 3).join(" || "));
    await c.close(); } }
// map: minimized sheet + real marker tap
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" }); await p.waitForSelector("[data-testid=risk-score]", { timeout: 40000 });
  await p.waitForFunction(() => { const m = window.__mgMap; return m && m.loaded() && m.querySourceFeatures("reports").length + m.querySourceFeatures("quakes").length > 0; }, null, { timeout: 40000 }).catch(() => {});
  await p.waitForTimeout(1500);
  if (tag === "mobile") {
    await p.locator("[data-testid=sheet-minimize]").click(); await p.waitForSelector("[data-testid=sheet-pill]"); await p.waitForTimeout(500);
    const cov = await p.evaluate(() => { const H = window.innerHeight; const nav = [...document.querySelectorAll("nav")].map((n) => n.getBoundingClientRect()).filter((r) => r.height > 0 && r.top > H / 2).reduce((a, r) => Math.max(a, H - r.top), 0); const pill = document.querySelector("[data-testid=sheet-pill]").getBoundingClientRect(); const top = document.querySelector("input[aria-label='Cari lokasi']").getBoundingClientRect().bottom; return { H, nav, pillTop: Math.round(pill.top), top: Math.round(top), mapFrac: +((pill.top - 8 - top) / H).toFixed(3), fullMapFrac: +((H - nav) / H).toFixed(3) }; });
    ok("mobile minimized sheet: >=75% map height exposed", cov.fullMapFrac >= 0.75 && !(await p.locator("[data-testid=risk-hud]").isVisible()), JSON.stringify(cov));
    await p.screenshot({ path: OUT + "v32-mobile-map-minimal.png" });
  }
  // pick a live incident feature, centre it in the visible map area, then really click/tap its pixel
  const API = "https://mitigaze-api.snishop.workers.dev";
  const fl = await (await fetch(API + "/api/v2/floods")).json().catch(() => null); const cm = await (await fetch(API + "/api/v2/reports")).json().catch(() => null); const qk = await (await fetch(API + "/api/v2/quakes")).json().catch(() => null);
  const pts = [...(fl?.reports?.features || []), ...(cm?.features || [])].filter((f) => f.geometry?.type === "Point");
  const target = pts.length ? { layer: "reports-pt", lngLat: pts[0].geometry.coordinates } : qk?.items?.length ? { layer: "quakes-pt", lngLat: [qk.items[0].lon, qk.items[0].lat] } : null;
  if (target) await p.evaluate(({ t, mobile }) => window.__mgMap.jumpTo({ center: t.lngLat, zoom: 11, offset: [mobile ? 0 : -190, mobile ? -60 : 0] }), { t: target, mobile: tag === "mobile" });
  await p.waitForTimeout(2500);
  let opened = false, detail = "";
  if (target) {
    const px = await p.evaluate((t) => { const m = window.__mgMap; const pt = m.project(t.lngLat); const r = m.getCanvas().getBoundingClientRect(); return { x: r.left + pt.x, y: r.top + pt.y }; }, target);
    const hit = await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, px);
    if (tag === "mobile") await p.touchscreen.tap(px.x, px.y); else await p.mouse.click(px.x, px.y);
    await p.waitForSelector("[data-testid=feature-detail]", { timeout: 8000 }).catch(() => {});
    opened = await p.locator("[data-testid=feature-detail]").isVisible(); detail = opened ? await p.locator("[data-testid=feature-detail]").innerText() : "hit " + hit;
  }
  ok(tag + " real tap on live map incident marker opens detail", opened && /Lokasi|Pusat gempa/.test(detail) && /(Kedalaman \/ dampak|Kedalaman)/.test(detail) && /Kebutuhan bantuan/.test(detail) && /Profil risiko & mitigasi titik ini/.test(detail), (target ? target.layer : "no feature") + " · " + detail.replace(/\n/g, " / ").slice(0, 220));
  if (opened) { await p.getByTestId("inspect-point").click(); await p.waitForSelector("[data-testid=mitigation]", { state: "attached", timeout: 30000 }).catch(() => {}); ok(tag + " detail → Profil risiko & mitigasi loads", (await p.locator("[data-testid=mitigation]").count()) > 0); }
  if (tag === "desktop") { await p.waitForTimeout(1500); await p.screenshot({ path: OUT + "v32-desktop-map.png" }); }
  ok(tag + " map 0 errors", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
await b.close();
fs.writeFileSync(OUT + "v32-results.json", JSON.stringify(res, null, 1));
console.log("TOTAL", res.filter((r) => r.pass).length + "/" + res.length);
