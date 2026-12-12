// MitiGaze v3.5 live QA: onboarding tour (auto first visit, skip persistence, per-page tours), GeoJSON export, overflow/errors.
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE || "https://mitigaze.pages.dev", API = "https://mitigaze-api.snishop.workers.dev", OUT = "/workspace/mitigaze-qa/";
const res = []; const ok = (name, pass, info = "") => { res.push({ name, pass: !!pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
async function ctxFor(w, h, seen = false) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 500, isMobile: w < 500, permissions: ["camera", "geolocation"], geolocation: { latitude: -6.2251, longitude: 106.8702 } });
  if (seen) await c.addInitScript(() => localStorage.setItem("mitigaze_tour_v35_seen", "1"));
  const p = await c.newPage(); const errs = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("requestfailed", (r) => { const u = r.url(); if (!/rainviewer|tile|arcgis|eox|basemaps|cartocdn|openstreetmap|petabencana|bmkg|copernicus|dataspace/.test(u)) errs.push("netfail " + u.slice(0, 120)); });
  p.on("response", (r) => { if (r.status() >= 400 && r.url().includes("workers.dev")) errs.push(r.status() + " " + r.url().slice(0, 120)); });
  return { c, p, errs };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// card fully inside viewport + spotlight present & overlapping a real data-tour target
const check = (p) => p.evaluate(() => {
  const card = document.querySelector("[data-testid=tour-card]"); if (!card) return { card: false };
  const r = card.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  const spot = document.querySelector("[data-testid=tour-spotlight]"); const s = spot?.getBoundingClientRect();
  return { card: true, inside: r.left >= 0 && r.top >= 0 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5, spot: !!spot && s.width > 0 && s.height > 0, progress: document.querySelector("[data-testid=tour-progress]")?.textContent, title: document.getElementById("tour-title")?.textContent, rect: [r.left, r.top, r.width, r.height].map(Math.round).join(",") };
});
const ROUTES = ["/", "/alerts/", "/lapor/", "/saya/", "/official/", "/updates/", "/tentang/"];

// 1) first visit auto onboarding on / (mobile + desktop), next/back/skip, persistence
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h);
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  const appeared = await p.waitForSelector("[data-testid=tour-card]", { timeout: 15000 }).then(() => true).catch(() => false);
  ok(tag + " / tour auto-opens on first visit", appeared);
  await p.waitForTimeout(900);
  let st = await check(p); ok(tag + " step 1 highlights search, card on-screen", st.spot && st.inside && /Langkah 1 dari 5 · Peta/.test(st.progress) && /Cari kelurahan/.test(st.title), JSON.stringify(st));
  await p.screenshot({ path: OUT + "v35-" + tag + "-tour-map.png" });
  const titles = [];
  for (let i = 0; i < 4; i++) { await p.click("[data-testid=tour-next]"); await p.waitForTimeout(800); st = await check(p); titles.push(st.title); ok(tag + " / step " + (i + 2) + " ok", st.inside && st.spot && (await overflow(p)) <= 0, st.progress + " · " + st.title + " · " + st.rect); if (i === 2) await p.screenshot({ path: OUT + "v35-" + tag + "-tour-map-panel.png" }); }
  ok(tag + " last step offers Lanjut ke Peringatan + Selesai", (await p.locator("[data-testid=tour-next-page]").innerText()).includes("Lanjut ke Peringatan") && (await p.locator("[data-testid=tour-done]").count()) === 1);
  await p.click("[data-testid=tour-back]"); await p.waitForTimeout(500); st = await check(p); ok(tag + " Kembali goes back", /Langkah 4 dari 5/.test(st.progress), st.progress);
  await p.click("[data-testid=tour-skip]"); await p.waitForTimeout(300);
  ok(tag + " Lewati closes + persisted", (await p.locator("[data-testid=tour]").count()) === 0 && (await p.evaluate(() => localStorage.getItem("mitigaze_tour_v35_seen"))) === "1");
  await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForTimeout(4000);
  ok(tag + " reload does NOT auto-open again", (await p.locator("[data-testid=tour]").count()) === 0);
  // Esc closes
  await p.click(w < 640 ? "[data-testid=tour-btn-map]" : "[data-testid=tour-btn]"); await p.waitForSelector("[data-testid=tour-card]"); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok(tag + " ? Panduan opens and Esc closes", (await p.locator("[data-testid=tour]").count()) === 0);
  ok(tag + " / 0 errors & overflow", errs.length === 0 && (await overflow(p)) <= 0, errs.slice(0, 3).join(" || "));
  await c.close();
}

// 2) chain from / to /alerts via "Lanjut ke Peringatan" (desktop)
{ const { c, p, errs } = await ctxFor(1280, 800);
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" }); await p.waitForSelector("[data-testid=tour-card]", { timeout: 15000 });
  for (let i = 0; i < 4; i++) { await p.click("[data-testid=tour-next]"); await p.waitForTimeout(500); }
  await p.click("[data-testid=tour-next-page]"); await p.waitForURL(/\/alerts/); await p.waitForSelector("[data-testid=tour-card]", { timeout: 15000 }); await p.waitForTimeout(900);
  const st = await check(p); ok("chain / → /alerts continues at step 1", /Langkah 1 dari 3 · Peringatan/.test(st.progress) && st.inside, st.progress);
  ok("chain 0 errors", errs.length === 0, errs.slice(0, 3).join(" || ")); await c.close(); }

// 3) per-page tours via ? Panduan button, mobile + desktop, logged in as official for /official
const CODE = fs.existsSync(OUT + ".staff_code") ? fs.readFileSync(OUT + ".staff_code", "utf8").trim() : null;
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h, true);
  for (const [route, n, shot] of [["/alerts/", 3, "alerts"], ["/lapor/", 4, "lapor"], ["/saya/", 3, null], ["/official/", 3, null]]) {
    if (route === "/official/" && CODE) { await p.goto(BASE + "/saya/", { waitUntil: "networkidle" }); await p.locator("[data-role=official]").click(); await p.fill("[data-testid=staff-code] input", CODE); await p.getByRole("button", { name: "Masuk", exact: true }).click(); await p.waitForTimeout(1500); }
    await p.goto(BASE + route, { waitUntil: "networkidle" }); await p.waitForTimeout(1500);
    await p.click(w < 1024 ? "[data-testid=tour-btn-m]" : "[data-testid=tour-btn]"); await p.waitForSelector("[data-testid=tour-card]");
    let all = true, info = [];
    for (let i = 0; i < n; i++) {
      await p.waitForTimeout(1100); const st = await check(p); const of = await overflow(p);
      const good = st.inside && st.spot && of <= 0 && new RegExp("Langkah " + (i + 1) + " dari " + n).test(st.progress);
      all &&= good; info.push((i + 1) + (good ? "✓" : "✗ " + JSON.stringify(st) + " of" + of));
      if (shot && w < 640 && i === (shot === "lapor" ? 3 : 2)) await p.screenshot({ path: OUT + "v35-mobile-tour-" + shot + ".png" });
      if (i < n - 1) await p.click("[data-testid=tour-next]");
    }
    ok(tag + " " + route + " tour " + n + " steps, spotlight + card on-screen, 0 overflow", all, info.join(" "));
    await p.click("[data-testid=tour-done]"); await p.waitForTimeout(200);
  }
  ok(tag + " per-page tours 0 errors", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}

// 4) Tentang drawer + /saya replay, /tentang API card, /updates v3.5
{ const { c, p, errs } = await ctxFor(360, 800, true);
  await p.goto(BASE + "/updates/", { waitUntil: "networkidle" });
  ok("/updates v3.5 entry + badge", /v3\.5/.test(await p.evaluate(() => document.body.innerText)) && /Panduan interaktif/.test(await p.evaluate(() => document.body.innerText)));
  await p.click("[data-testid=about-btn-m]"); await p.waitForSelector("[data-testid=about-sheet]"); await p.click("[data-testid=about-tour]");
  await p.waitForURL((u) => new URL(u).pathname === "/"); const t = await p.waitForSelector("[data-testid=tour-card]", { timeout: 15000 }).then(() => true).catch(() => false);
  ok("Tentang drawer → Mulai panduan interaktif starts tour on Peta", t); await p.keyboard.press("Escape");
  await p.goto(BASE + "/saya/", { waitUntil: "networkidle" }); await p.click("[data-testid=saya-tour]"); await p.waitForURL((u) => new URL(u).pathname === "/");
  ok("/saya replay starts tour", await p.waitForSelector("[data-testid=tour-card]", { timeout: 15000 }).then(() => true).catch(() => false)); await p.keyboard.press("Escape");
  await p.goto(BASE + "/tentang/", { waitUntil: "networkidle" }); await p.click("[data-testid=api-toggle]"); await p.waitForTimeout(200);
  ok("/tentang API & Integrasi card lists 4 endpoints", (await p.locator("[data-testid=api-endpoint]").count()) === 4 && /export\/geojson/.test(await p.locator("[data-testid=api-body]").innerText()));
  ok("misc 0 errors & overflow", errs.length === 0 && (await overflow(p)) <= 0, errs.slice(0, 3).join(" || ")); await c.close(); }

// 5) all 7 pages, both viewports, tour already seen: 0 errors/overflow
for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h, true);
  for (const r of ROUTES) { await p.goto(BASE + r, { waitUntil: r === "/" ? "domcontentloaded" : "networkidle" }); await p.waitForTimeout(r === "/" ? 4000 : 1200);
    ok(tag + " " + r + " 0 overflow", (await overflow(p)) <= 0); }
  ok(tag + " 0 console/network errors (7 pages)", errs.length === 0, errs.slice(0, 3).join(" || ")); await c.close();
}

// 6) GeoJSON export
{ const r = await fetch(API + "/api/v3/export/geojson", { headers: { Origin: "https://qgis.example" } }); const j = await r.json();
  const valid = j.type === "FeatureCollection" && Array.isArray(j.features) && j.features.every((f) => f.type === "Feature" && f.geometry?.type === "Point" && f.geometry.coordinates.length === 2 && f.properties);
  ok("GET /api/v3/export/geojson 200 + geo+json + CORS *", r.status === 200 && /application\/geo\+json/.test(r.headers.get("content-type")) && r.headers.get("access-control-allow-origin") === "*");
  ok("valid FeatureCollection with live features", valid && j.features.length > 0, j.features.length + " features " + JSON.stringify(j.counts)); }

fs.writeFileSync(OUT + "v35-results.json", JSON.stringify(res, null, 1));
const f = res.filter((x) => !x.pass); console.log("\n" + (res.length - f.length) + "/" + res.length + " passed"); f.forEach((x) => console.log("FAILED: " + x.name + " — " + x.info));
await b.close();
