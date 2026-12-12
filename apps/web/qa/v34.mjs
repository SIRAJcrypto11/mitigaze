// MitiGaze v3.4 live QA: Tentang sheet + /tentang (ID/EN, SNISHOP.COM credit), Butuh bantuan mode, aid API, v3.4, overflow/errors.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE || "https://mitigaze.pages.dev", API = "https://mitigaze-api.snishop.workers.dev", OUT = "/workspace/mitigaze-qa/";
const res = []; const ok = (name, pass, info = "") => { res.push({ name, pass: !!pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
async function ctxFor(w, h) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 500, isMobile: w < 500, permissions: ["camera", "geolocation"], geolocation: { latitude: -6.2251, longitude: 106.8702 } });
  const p = await c.newPage(); const errs = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("requestfailed", (r) => { const u = r.url(); if (!/rainviewer|tile|arcgis|eox|basemaps|cartocdn|openstreetmap|petabencana|bmkg|copernicus|dataspace/.test(u)) errs.push("netfail " + u.slice(0, 120)); });
  p.on("response", (r) => { if (r.status() >= 400 && r.url().includes("workers.dev")) errs.push(r.status() + " " + r.url().slice(0, 120)); });
  return { c, p, errs };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const ROUTES = ["/", "/alerts/", "/lapor/", "/saya/", "/official/", "/updates/", "/tentang/"];

// 1) all screens, both viewports
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  for (const r of ROUTES) {
    await p.goto(BASE + r, { waitUntil: r === "/" ? "domcontentloaded" : "networkidle" }); await p.waitForTimeout(r === "/" ? 4000 : 1200);
    ok(tag + " " + r + " 0 overflow", (await overflow(p)) <= 0, "overflow " + (await overflow(p)));
    if (r === "/") ok(tag + " / about sheet NOT auto-open on first load", (await p.locator("[data-testid=about-sheet]").count()) === 0);
  }
  ok(tag + " 0 console/network errors (7 screens)", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
// 2) header ⓘ → Tentang sheet, ID/EN, SNISHOP credit, guide accordion
for (const [w, h, tag, start, btn] of [[360, 800, "mobile", "/updates/", "about-btn-m"], [360, 800, "mobile-map", "/", "about-btn-map"], [1280, 800, "desktop", "/", "about-btn"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  await p.goto(BASE + start, { waitUntil: start === "/" ? "domcontentloaded" : "networkidle" }); await p.waitForTimeout(start === "/" ? 3500 : 800);
  await p.locator("[data-testid=" + btn + "]").click(); await p.waitForSelector("[data-testid=about-sheet]"); await p.waitForTimeout(400);
  const s = p.locator("[data-testid=about-sheet]"); const box = await s.boundingBox();
  const href = await s.locator("[data-testid=snishop-link]").getAttribute("href"); const rel = await s.locator("[data-testid=snishop-link]").getAttribute("rel");
  const id = await s.innerText();
  ok(tag + " ⓘ opens Tentang MitiGaze " + (w < 500 ? "bottom drawer" : "modal"), /Tentang MitiGaze/.test(id) && box && (w < 500 ? Math.round(box.y + box.height) >= h - 2 : box.width <= 680), box && [box.x, box.y, box.width, box.height].map(Math.round).join(","));
  ok(tag + " SNISHOP.COM credit → https://snishop.com", /SNISHOP\.COM/.test(id) && /PT SNISHOP Network Indonesia/.test(id) && href === "https://snishop.com" && /noopener/.test(rel) && /noreferrer/.test(rel));
  ok(tag + " 4 differentiators + 5 open-data sources, guide collapsed", (await s.locator("[data-testid=solve-item]").count()) === 4 && (await s.locator("[data-testid=data-source]").count()) === 5 && (await s.locator("[data-testid=guide-body]").count()) === 0);
  await s.locator("[data-testid=guide-toggle]").click(); await p.waitForTimeout(250);
  const g = await s.locator("[data-testid=guide-body]").innerText().catch(() => "");
  ok(tag + " guide expands (lapor + minta bantuan)", /Lapor kondisi bencana/.test(g) && /Minta bantuan darurat/.test(g));
  await s.locator("[data-testid=guide-toggle]").click(); await p.waitForTimeout(200);
  await s.locator(".overflow-y-auto").evaluate((e) => e.scrollTo(0, 0)); await p.waitForTimeout(150); if (tag === "mobile") await p.screenshot({ path: OUT + "v34-mobile-tentang-id.png" });
  if (tag === "desktop") await p.screenshot({ path: OUT + "v34-desktop-tentang.png" });
  await s.locator("[data-lang=en]").click(); await p.waitForTimeout(250); await s.locator(".overflow-y-auto").evaluate((e) => e.scrollTo(0, 0)); await p.waitForTimeout(150); 
  const en = await s.innerText();
  ok(tag + " EN toggle switches copy", /About MitiGaze/.test(en) && /Proactive disaster mitigation & early warning platform for Indonesia/.test(en) && /Developed by/i.test(en) && /Open data sources/i.test(en));
  if (tag === "mobile") await p.screenshot({ path: OUT + "v34-mobile-tentang-en.png" });
  await s.locator("[data-lang=id]").click();
  ok(tag + " sheet links to /tentang + Lapor CTA", (await s.locator("[data-testid=about-full]").getAttribute("href"))?.startsWith("/tentang") && (await s.locator("[data-testid=about-cta-lapor]").count()) === 1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(250); ok(tag + " sheet closes (Esc)", (await p.locator("[data-testid=about-sheet]").count()) === 0);
  ok(tag + " overflow 0 & 0 errors", (await overflow(p)) <= 0 && errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
// 3) /tentang page, /updates v3.4, /saya attribution
{ const { c, p, errs } = await ctxFor(360, 800);
  await p.goto(BASE + "/tentang/", { waitUntil: "networkidle" }); const t = await p.evaluate(() => document.body.innerText);
  ok("/tentang loads with mission, SNISHOP.COM card, 4 items, 5 sources", /Platform mitigasi & peringatan dini bencana proaktif untuk Indonesia/.test(t) && /SNISHOP\.COM/.test(t) && (await p.locator("[data-testid=solve-item]").count()) === 4 && (await p.locator("[data-testid=data-source]").count()) === 5);
  await p.locator("[data-lang=en]").first().click(); await p.waitForTimeout(200); ok("/tentang EN", /About MitiGaze/.test(await p.evaluate(() => document.body.innerText)));
  await p.locator("[data-lang=id]").first().click();
  await p.goto(BASE + "/updates/", { waitUntil: "networkidle" }); const u = await p.evaluate(() => document.body.innerText);
  ok("/updates shows v3.4 entry + version badge + credit", /v3\.4/.test(u) && /Integrasi pengembang SNISHOP\.COM/.test(u) && (await p.locator("[data-testid=dev-credit] a[href='https://snishop.com']").count()) === 1);
  await p.goto(BASE + "/saya/", { waitUntil: "networkidle" });
  ok("/saya shows SNISHOP.COM attribution", (await p.locator("[data-testid=dev-credit] a[href='https://snishop.com']").count()) === 1 && /SNISHOP\.COM/.test(await p.locator("[data-testid=dev-credit]").innerText()));
  ok("/tentang /updates /saya 0 errors & overflow", errs.length === 0 && (await overflow(p)) <= 0, errs.slice(0, 3).join(" || ")); await c.close(); }
// 4) /lapor Butuh bantuan mode + live aid request
{ const { c, p, errs } = await ctxFor(360, 800);
  await p.goto(BASE + "/lapor/?lat=-6.2251&lon=106.8702", { waitUntil: "networkidle" });
  ok("/lapor default = Lapor kejadian with hazard tiles", (await p.locator("[data-mode=hazard][aria-selected=true]").count()) === 1 && (await p.locator("[data-testid=type-tile]").count()) === 7);
  await p.locator("[data-mode=aid]").click(); await p.waitForTimeout(250);
  const t = await p.evaluate(() => document.body.innerText);
  ok("Butuh bantuan: 5 aid tiles + people count + helper + live camera step", (await p.locator("[data-testid=aid-tile]").count()) === 5 && (await p.locator("[data-testid=people-count]").count()) === 1 && /Permintaan bantuan darurat masuk antrean prioritas petugas di Ruang Operasi/.test(t) && (await p.locator("[data-testid=camera-start]").count()) === 1 && (await p.locator("[data-testid=type-tile]").count()) === 0 && /mode=bantuan/.test(p.url()));
  await p.locator("[data-aid=evakuasi]").click(); await p.fill("[data-testid=people-count]", "5"); await p.fill("textarea", "QA v3.4 uji permintaan bantuan (otomatis, akan ditolak petugas)");
  await p.locator("[data-testid=lapor-mode]").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 320)); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + "v34-mobile-lapor-bantuan.png" });
  const [resp] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/v2/reports") && r.request().method() === "POST", { timeout: 40000 }), p.locator("[data-testid=submit]").click()]);
  const rep = await resp.json(); fs.writeFileSync(OUT + "v34-aid-report.json", JSON.stringify(rep, null, 1));
  ok("POST /api/v2/reports accepts aid request", resp.status() === 201 && rep.report_kind === "aid" && rep.aid_category === "evakuasi" && rep.people_count === 5, resp.status() + " " + rep.id + " " + rep.report_kind + " " + rep.aid_category + " " + rep.people_count);
  await p.waitForSelector("[data-testid=report-done]"); ok("done card says Permintaan bantuan diterima", /Permintaan bantuan diterima/.test(await p.locator("[data-testid=report-done]").innerText()));
  ok("/lapor 0 errors & overflow", errs.length === 0 && (await overflow(p)) <= 0, errs.slice(0, 3).join(" || "));
  globalThis.aidRep = rep; await c.close(); }
// 5) officer: aid pill on top, detail, reject to clean up
{ const CODE = fs.readFileSync(OUT + ".staff_code", "utf8").trim();
  for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
    const { c, p, errs } = await ctxFor(w, h);
    await p.goto(BASE + "/saya/", { waitUntil: "networkidle" }); await p.click("[data-role=official]");
    await p.fill("[data-testid=staff-code] input", CODE); await p.getByRole("button", { name: "Masuk", exact: true }).click(); await p.waitForTimeout(1500);
    await p.goto(BASE + "/official/", { waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=triage-row]", { timeout: 30000 });
    const id = globalThis.aidRep?.id; const row = p.locator("[data-report='" + id + "']");
    const first = await p.locator("[data-testid=triage-row]").first().getAttribute("data-report");
    const pill = await row.locator("[data-testid=aid-pill]").innerText().catch(() => "");
    ok(tag + " /official aid pill 'Butuh bantuan · Evakuasi (5 org)', sorted on top", pill.includes("Butuh bantuan · Evakuasi (5 org)") && first === id, pill + " · first=" + first?.slice(0, 8));
    await row.locator("[data-testid=triage-toggle]").click(); await p.waitForTimeout(500);
    ok(tag + " row tap → aid detail", /5 orang/.test(await row.locator("[data-testid=aid-detail]").innerText().catch(() => "")));
    if (tag === "desktop") { await row.scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + "v34-desktop-official-aid.png" }); await row.locator("[data-action=reject]").click(); await p.waitForTimeout(2500); }
    ok(tag + " /official overflow 0 & 0 errors", (await overflow(p)) <= 0 && errs.filter((e) => !e.includes("429")).length === 0, errs.slice(0, 3).join(" || "));
    await c.close(); } }
// 6) cleanup verified: no QA reports on the public map
{ const r = await (await fetch(API + "/api/v2/reports")).json(); const qa = r.features.filter((f) => /QA v3/.test(f.properties.text || ""));
  ok("0 QA test reports remain on public map", qa.length === 0, qa.length + " QA rows of " + r.features.length); }
const pass = res.filter((r) => r.pass).length; console.log("\n" + pass + "/" + res.length + " passed");
fs.writeFileSync(OUT + "v34-results.json", JSON.stringify({ at: new Date().toISOString(), pass, total: res.length, res }, null, 1));
await b.close();
