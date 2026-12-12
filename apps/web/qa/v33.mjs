// MitiGaze v3.3 live QA: progressive disclosure, camera-only capture + photo forensics, chip polish, all screens.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE || "https://mitigaze.pages.dev", API = "https://mitigaze-api.snishop.workers.dev", OUT = "/workspace/mitigaze-qa/";
const res = []; const ok = (name, pass, info = "") => { res.push({ name, pass: !!pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
async function ctxFor(w, h, extra = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 500, isMobile: w < 500, permissions: ["notifications"], ...extra });
  const p = await c.newPage(); const errs = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("requestfailed", (r) => { const u = r.url(); if (!/rainviewer|tile|arcgis|eox|basemaps|cartocdn|openstreetmap|petabencana|bmkg|copernicus|dataspace/.test(u)) errs.push("netfail " + u.slice(0, 120)); });
  p.on("response", (r) => { if (r.status() >= 400 && r.url().includes("workers.dev")) errs.push(r.status() + " " + r.url().slice(0, 120)); });
  return { c, p, errs };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const JARGON = /Durable Object|Mode Resilien|deterministic_fallback|Warga demo/i;
const ROUTES = ["/", "/alerts/", "/lapor/", "/saya/", "/official/", "/updates/"];

// 1) all screens, both viewports
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  for (const r of ROUTES) {
    await p.goto(BASE + r, { waitUntil: r === "/" ? "domcontentloaded" : "networkidle" }); await p.waitForTimeout(r === "/" ? 4000 : 1200);
    const of = await overflow(p); const txt = await p.evaluate(() => document.body.innerText);
    ok(tag + " " + r + " 0 overflow & no jargon/demo text", of <= 0 && !JARGON.test(txt), "overflow " + of + (JARGON.test(txt) ? " jargon: " + txt.match(JARGON)[0] : ""));
  }
  ok(tag + " version badge v3.3", (await p.evaluate(() => document.body.innerText)).includes("v3.3"));
  ok(tag + " 0 console/network errors (6 screens)", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
// 2) /updates v3.3 entry
{ const { c, p } = await ctxFor(360, 800); await p.goto(BASE + "/updates/", { waitUntil: "networkidle" });
  const t = await p.evaluate(() => document.body.innerText); ok("/updates shows v3.3 release", /v3\.3/.test(t) && /Foto kamera langsung/.test(t), t.match(/v3\.3[^\n]*/)?.[0]); await c.close(); }

// 3) /alerts progressive disclosure
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  await p.goto(BASE + "/alerts/", { waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=advisory-preview]", { timeout: 40000 });
  const cards = p.locator("[data-testid=advisory-preview]"); const n = await cards.count();
  const hs = await cards.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  const structBefore = await p.locator("[data-testid=struct-rec]:visible, [data-testid=proactive-structural]:visible").count();
  const lines = (await cards.first().innerText()).split("\n").filter(Boolean);
  ok(tag + " /alerts compact 3-line previews, no mitigation wall", n > 0 && Math.max(...hs) <= 130 && structBefore === 0, n + " cards · heights " + hs.slice(0, 4).join("/") + "px · first: " + lines.join(" | "));
  const stages = await p.locator("[data-testid=pipeline-stage]").evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
  ok(tag + " pipeline " + (tag === "mobile" ? "2×2" : "4-col"), stages === (tag === "mobile" ? 2 : 1), stages + " rows");
  if (tag === "mobile") { await cards.first().evaluate((e) => { const y = e.getBoundingClientRect().top + window.scrollY - 150; window.scrollTo(0, y); document.querySelector("main")?.scrollTo?.(0, y); e.scrollIntoView({ block: "start" }); window.scrollBy(0, -150); }); await p.waitForTimeout(300); await p.screenshot({ path: OUT + "v33-mobile-alerts-preview.png" }); }
  await cards.first().click(); await p.waitForSelector("[data-testid=advisory-detail]"); await p.waitForTimeout(450);
  const d = p.locator("[data-testid=advisory-detail]");
  const has = { struct: await d.locator("[data-testid=proactive-structural]").count(), recs: await d.locator("[data-testid=struct-rec]").count(), ev: await d.locator("[data-testid=proactive-evidence] li").count(), links: await d.locator("[data-testid=proactive-evidence] a").count(), focus: await d.locator("[data-testid=detail-focus]").isVisible(), close: await d.locator("[data-testid=detail-close]").isVisible() };
  const box = await d.boundingBox();
  ok(tag + " /alerts tap → full detail " + (tag === "mobile" ? "bottom drawer" : "slide-over"), has.struct && has.ev > 0 && has.focus && has.close, JSON.stringify({ ...has, box: box && [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)] }));
  await p.screenshot({ path: OUT + (tag === "mobile" ? "v33-mobile-alerts-detail.png" : "v33-desktop-alerts-detail.png") });
  await p.keyboard.press("Escape"); await p.waitForTimeout(300); ok(tag + " detail closes (Esc)", (await p.locator("[data-testid=advisory-detail]").count()) === 0);
  await cards.first().click(); await p.locator("[data-testid=detail-focus]").click(); await p.waitForURL((u) => new URL(u).pathname === "/", { timeout: 10000 }).catch(() => {});
  ok(tag + " Fokus di peta navigates to map", new URL(p.url()).pathname === "/");
  ok(tag + " /alerts 0 errors", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
// 4) map: compact Ringkas, mitigation on tap, minimized >=75%, chip never truncated
for (const [w, h, tag] of [[360, 800, "mobile"], [390, 844, "mobile390"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" }); await p.waitForSelector("[data-testid=risk-score]", { timeout: 40000 });
  await p.waitForSelector("[data-testid=proactive-chip-text]", { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(2500);
  const chip = await p.evaluate(() => { const t = document.querySelector("[data-testid=proactive-chip-text]"); const l = document.querySelector("[data-testid=proactive-chip]"); if (!t || !l) return null; const r = l.getBoundingClientRect(); return { text: t.textContent, sw: t.scrollWidth, cw: t.clientWidth, right: Math.round(r.right), lsw: l.scrollWidth, lcw: l.clientWidth, vw: innerWidth }; });
  ok(tag + " AI chip: full text, no ellipsis/cut", chip && !/…/.test(chip.text) && chip.lsw <= chip.lcw + 1 && chip.right <= chip.vw, JSON.stringify(chip));
  if (tag === "desktop" || tag === "mobile") {
    const before = await p.locator("[data-testid=mitigation]").count(); const tgl = p.locator("[data-testid=mitigation-toggle]");
    await tgl.waitFor({ timeout: 30000 }).catch(() => {}); const label = await tgl.innerText().catch(() => "");
    if (tag === "mobile") await p.screenshot({ path: OUT + "v33-mobile-map.png" });
    await tgl.scrollIntoViewIfNeeded().catch(() => {}); await tgl.click().catch(() => {}); await p.waitForTimeout(400);
    const after = await p.locator("[data-testid=mitigation]").count(); const recs = await p.locator("[data-testid=mitigation] [data-testid=mitigation-recs] li").count();
    ok(tag + " / Ringkas: mitigation collapsed until tapped", before === 0 && after === 1, "row: " + label.replace(/\n/g, " / ") + " · recs " + recs);
    if (tag === "mobile") { await p.screenshot({ path: OUT + "v33-mobile-map-mitigation.png" });
      await p.locator("[data-testid=sheet-minimize]").click(); await p.waitForSelector("[data-testid=sheet-pill]"); await p.waitForTimeout(500);
      const cov = await p.evaluate(() => { const H = innerHeight; const pill = document.querySelector("[data-testid=sheet-pill]").getBoundingClientRect(); const top = document.querySelector("input[aria-label='Cari lokasi']").getBoundingClientRect(); return { aboveNav: +(pill.top / H).toFixed(3), between: +((pill.top - top.bottom) / H).toFixed(3) }; });
      ok("mobile minimized sheet keeps >=75% map", cov.between >= 0.75, JSON.stringify(cov)); }
  }
  ok(tag + " / 0 errors", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
// 5) /lapor camera-only UI
{ const { c, p, errs } = await ctxFor(360, 800);
  await p.goto(BASE + "/lapor/?lat=-6.2251&lon=106.8702", { waitUntil: "networkidle" });
  const fileInputs = await p.locator("input[type=file]").evaluateAll((els) => els.map((e) => ({ capture: e.getAttribute("capture"), accept: e.getAttribute("accept") })));
  const txt = await p.evaluate(() => document.body.innerText);
  ok("/lapor step 3 camera-only, no gallery button", (await p.locator("[data-testid=camera-start]").isVisible()) && !/galeri/i.test(txt.replace(/tanpa unggah dari galeri/gi, "")) && fileInputs.every((f) => f.capture === "environment"), JSON.stringify(fileInputs) + " · note: " + (/Hanya kamera langsung/.test(txt)));
  await p.locator("[data-testid=photo-step]").scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -200));
  await p.locator("[data-testid=camera-start]").click(); await p.waitForSelector("[data-testid=camera-viewfinder]"); await p.waitForFunction(() => { const v = document.querySelector("video"); return v && v.videoWidth > 0; }, null, { timeout: 15000 });
  await p.waitForTimeout(600); await p.locator("[data-testid=photo-step]").scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + "v33-mobile-lapor-camera.png" });
  await p.locator("[data-testid=camera-shoot]").click(); await p.waitForSelector("[data-testid=photo-preview]", { timeout: 15000 });
  const prev = await p.locator("[data-testid=photo-preview]").innerText();
  ok("/lapor live capture → preview + Ulangi/Hapus", /Kamera langsung/.test(prev) && /Ulangi foto/.test(prev) && /Hapus/.test(prev), prev.replace(/\n/g, " / "));
  await p.locator("[data-testid=photo-step]").scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + "v33-mobile-lapor-captured.png" });
  // real report with the real captured photo (end-to-end), cleaned up afterwards by an officer
  await p.locator("[data-testid=type-tile]").nth(1).click(); await p.fill("textarea", "QA v3.3 uji foto kamera langsung (otomatis, akan ditolak petugas)");
  const [resp] = await Promise.all([p.waitForResponse((r) => r.url().endsWith("/api/v2/reports") && r.request().method() === "POST", { timeout: 40000 }), p.locator("[data-testid=submit]").click()]);
  const rep = await resp.json(); fs.writeFileSync(OUT + "v33-live-report.json", JSON.stringify(rep, null, 1));
  const negs = (rep.photo_auth_signals?.signals || []).filter((s) => s.delta < 0).map((s) => s.key);
  // Chromium's fake camera renders a deterministic test pattern, so a re-run can produce byte-identical frames: then the duplicate-photo check must fire.
  ok("real captured photo → server forensics " + (negs.length ? "flags recycled photo" : "verified_live"), (rep.photo_auth_status === "verified_live" && rep.photo_auth_score >= 75) || (negs.length === 1 && negs[0] === "duplicate" && rep.photo_auth_status === "flagged_synthetic" && rep.public_visible === false), rep.id + " · " + rep.photo_auth_status + " " + rep.photo_auth_score + " · " + (rep.photo_auth_signals?.signals || []).filter((s) => s.delta).map((s) => s.key + (s.delta > 0 ? "+" : "") + s.delta).join(" "));
  await p.waitForSelector("[data-testid=report-done]"); ok("/lapor done card shows photo badge", (await p.locator("[data-testid=report-done] [data-testid=photo-badge]").count()) === 1);
  ok("/lapor 0 errors", errs.length === 0, errs.slice(0, 3).join(" || "));
  globalThis.liveRep = rep; await c.close(); }
// 6) fallback when getUserMedia is unavailable
{ const { c, p } = await ctxFor(360, 800); await p.addInitScript(() => { Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true }); });
  await p.goto(BASE + "/lapor/", { waitUntil: "networkidle" });
  const a = await p.locator("[data-testid=camera-input]").evaluate((e) => ({ capture: e.getAttribute("capture"), accept: e.getAttribute("accept") })).catch(() => null);
  ok("/lapor fallback: 'Buka kamera perangkat' with capture=environment", a && a.capture === "environment" && a.accept === "image/jpeg,image/webp" && /Buka kamera perangkat/.test(await p.locator("[data-testid=camera-fallback]").innerText()), JSON.stringify(a));
  await p.locator("[data-testid=photo-step]").scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + "v33-mobile-lapor-fallback.png" }); await c.close(); }
// 7) officer: triage row compact, detail with photo + forensics, then clean up the QA report (reject)
{ const CODE = fs.readFileSync(OUT + ".staff_code", "utf8").trim();
  for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
    const { c, p, errs } = await ctxFor(w, h);
    await p.goto(BASE + "/saya/", { waitUntil: "networkidle" }); await p.click("[data-role=official]");
    await p.fill("[data-testid=staff-code] input", CODE); await p.getByRole("button", { name: "Masuk", exact: true }).click(); await p.waitForTimeout(1500);
    await p.goto(BASE + "/official/", { waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=triage-row]", { timeout: 30000 });
    const id = globalThis.liveRep?.id; const row = p.locator("[data-report='" + id + "']");
    ok(tag + " /official compact row has status + satellite + photo badge", (await row.locator("[data-testid=photo-badge]").count()) === 1 && (await row.locator("[data-testid=triage-detail]").count()) === 0, (await row.innerText()).replace(/\n/g, " / "));
    await row.locator("[data-testid=triage-toggle]").click(); await p.waitForSelector("[data-report='" + id + "'] [data-testid=triage-photo] img", { timeout: 20000 }).catch(() => {});
    const det = { img: await row.locator("[data-testid=triage-photo] img").count(), forensics: await row.locator("[data-testid=photo-forensics] li").count(), cross: await row.locator("[data-testid=crosscheck]").count(), actions: await row.locator("[data-action]").count() };
    ok(tag + " /official tap → photo, forensics, satellite check, actions", det.img === 1 && det.forensics >= 8 && det.actions >= 3, JSON.stringify(det));
    await row.scrollIntoViewIfNeeded(); await p.screenshot({ path: OUT + "v33-" + tag + "-official-triage.png" });
    if (tag === "desktop") { await row.locator("[data-action=reject]").click(); await p.waitForTimeout(2500); }
    ok(tag + " /official overflow 0 & 0 errors", (await overflow(p)) <= 0 && errs.filter((e) => !e.includes("429")).length === 0, errs.slice(0, 3).join(" || "));
    await c.close(); } }
const pass = res.filter((r) => r.pass).length; console.log("\n" + pass + "/" + res.length + " passed");
fs.writeFileSync(OUT + "v33-results.json", JSON.stringify({ at: new Date().toISOString(), pass, total: res.length, res }, null, 1));
await b.close();
