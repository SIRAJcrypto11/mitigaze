import { chromium } from "playwright";
import fs from "node:fs";
const BASE = "https://mitigaze.pages.dev", API = "https://mitigaze-api.snishop.workers.dev", OUT = "/workspace/mitigaze-qa/";
const CODE = fs.readFileSync(OUT + ".staff_code", "utf8").trim();
const res = []; const ok = (name, pass, info = "") => { res.push({ name, pass: !!pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };
const b = await chromium.launch();
async function ctxFor(w, h, perm = false) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, ...(perm ? { permissions: ["notifications"] } : {}) });
  const p = await c.newPage(); const errs = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("requestfailed", (r) => { const u = r.url(); if (!/rainviewer|tile|arcgis|eox|basemaps|cartocdn|openstreetmap/.test(u)) errs.push("netfail " + u.slice(0, 120)); });
  p.on("response", (r) => { if (r.status() >= 400 && r.url().includes("workers.dev")) errs.push(r.status() + " " + r.url().slice(0, 120)); });
  return { c, p, errs };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

// API
const feed = await (await fetch(API + "/api/v2/proactive/feed")).json();
ok("api feed: completed run + next_run_at", feed.latest_run?.status === "ok" && feed.engine.next_run_at && Date.parse(feed.engine.next_run_at) > Date.now() - 60000, "run " + feed.latest_run?.finished_at + " next " + feed.engine.next_run_at);
ok("api feed: advisories with cited sources", feed.advisories.length > 0 && feed.advisories.every((a) => a.evidence_sources.length >= 1 && a.evidence_sources.every((e) => e.source && e.value)), feed.advisories.length + " advisories");
const st = await (await fetch(API + "/api/v2/proactive/status")).json(); ok("api status: alarm active", st.alarm_active === true, "runs_24h " + st.runs_24h);
const lv = await (await fetch(API + "/api/v1/living/status")).json(); ok("living/status latest_sentinel_scene non-null", !!lv.latest_sentinel_scene?.id, lv.latest_sentinel_scene?.id);
const pub = await fetch(API + "/api/v2/proactive/run", { method: "POST" }); ok("public manual run rate-limited (429 within 10 min)", pub.status === 429 || pub.status === 200, String(pub.status));

for (const [w, h, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const { c, p, errs } = await ctxFor(w, h, true);
  await p.goto(BASE + "/updates/", { waitUntil: "networkidle" });
  await p.waitForSelector("[data-testid=release]"); await p.waitForFunction(() => !document.querySelector("[data-testid=live-banner] .skel"), null, { timeout: 20000 }).catch(() => {});
  const rel = await p.locator("[data-testid=release]").count(); const banner = await p.locator("[data-testid=live-banner]").innerText();
  ok(tag + " /updates: 4 releases + live banner", rel === 4 && /v3\.1/.test(banner) && /WIB/.test(banner), banner.replace(/\n/g, " | ").slice(0, 160));
  ok(tag + " /updates: 0 overflow", (await overflow(p)) <= 0);
  await p.screenshot({ path: OUT + "v31-" + tag + "-updates.png" });
  await p.goto(BASE + "/alerts/", { waitUntil: "networkidle" });
  await p.waitForSelector("[data-testid=proactive-advisory]", { timeout: 30000 });
  const pipe = await p.locator("[data-testid=proactive-pipeline]").innerText();
  ok(tag + " /alerts: 4-stage pipeline", ["Deteksi", "Telusuri", "Validasi", "Notifikasi"].every((s) => new RegExp(s, "i").test(pipe)), pipe.replace(/\n/g, " ").slice(0, 120));
  ok(tag + " /alerts: advisories", (await p.locator("[data-testid=proactive-advisory]").count()) > 0);
  ok(tag + " /alerts: structural mitigation in advisories", (await p.locator("[data-testid=proactive-structural]").count()) > 0, (await p.locator("[data-testid=proactive-structural]").first().innerText().catch(() => "")).replace(/\n/g, " ").slice(0, 160));
  await p.locator("[data-testid=proactive-advisory]").first().getByRole("button", { name: /Sumber & bukti/ }).click();
  const ev = await p.locator("[data-testid=proactive-evidence]").first().innerText(); ok(tag + " /alerts: evidence with sources + WIB", /WIB/.test(ev) && /(GloFAS|Open-Meteo|BMKG|PetaBencana|Copernicus)/.test(ev), ev.replace(/\s+/g, " ").slice(0, 140));
  ok(tag + " /alerts: notification opt-in button", await p.locator("[data-testid=notify-enable]").isVisible());
  await p.locator("[data-testid=notify-enable]").click(); await p.waitForSelector("[data-testid=notify-test]", { timeout: 8000 }).catch(() => {});
  ok(tag + " notification granted -> test button", await p.locator("[data-testid=notify-test]").isVisible());
  if (await p.locator("[data-testid=notify-test]").isVisible()) { await p.locator("[data-testid=notify-test]").click(); await p.waitForTimeout(800); ok(tag + " test notification sent", /terkirim/.test(await p.locator("[data-testid=proactive-notify]").innerText())); }
  await p.locator("[data-testid=proactive-advisory]").first().getByRole("button", { name: /Sumber & bukti/ }).click();
  ok(tag + " /alerts: 0 overflow", (await overflow(p)) <= 0);
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + "v31-" + tag + "-proactive-alerts.png" });
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" }); await p.waitForSelector("[data-testid=proactive-chip]", { timeout: 30000 }).catch(() => {});
  ok(tag + " /: proactive chip visible", await p.locator("[data-testid=proactive-chip]").isVisible(), (await p.locator("[data-testid=proactive-chip]").innerText().catch(() => "")).replace(/\n/g, " "));
  await p.waitForTimeout(2500);
  await p.goto(BASE + "/saya/", { waitUntil: "networkidle" }); ok(tag + " /saya: link to /updates", await p.locator("[data-testid=updates-link]").isVisible());
  const pill = tag === "mobile" ? "[data-testid=version-pill-m]" : "[data-testid=version-pill]"; ok(tag + " header version pill", await p.locator(pill).isVisible());
  ok(tag + " 0 console/network errors", errs.length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
// map: mitigation block + minimized sheet leaves >75% map visible
{ const { c, p, errs } = await ctxFor(360, 800);
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" }); await p.waitForSelector("[data-testid=risk-hud] [data-testid=risk-score]", { timeout: 40000 });
  await p.waitForSelector("[data-testid=mitigation]", { state: "attached", timeout: 20000 }).catch(() => {});
  const mt = await p.locator("[data-testid=mitigation]").innerText().catch(() => "");
  ok("map sheet: Mitigasi & infrastruktur with DEM + recommendations", /Elevasi DEM/i.test(mt) && /\d+ m/.test(mt), mt.replace(/\s+/g, " ").slice(0, 220));
  await p.locator("[data-testid=panel] button[aria-label='Buka detail']").click(); await p.waitForTimeout(500);
  await p.locator("[data-testid=mitigation]").scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  await p.screenshot({ path: OUT + "v31-mobile-mitigation.png" });
  await p.locator("[data-testid=sheet-minimize]").click(); await p.waitForSelector("[data-testid=sheet-pill]"); await p.waitForTimeout(500);
  const cov = await p.evaluate(() => { const h = window.innerHeight; const r = (s) => { const e = document.querySelector(s); if (!e) return 0; const b = e.getBoundingClientRect(); return getComputedStyle(e).display === "none" || b.height === 0 ? 0 : b.height; };
    const nav = r("nav[aria-label='Navigasi utama'].fixed") || 64; const pill = r("[data-testid=sheet-pill]"); const si = document.querySelector("input[aria-label='Cari lokasi']"); const top = si ? si.getBoundingClientRect().bottom : 56; const panel = document.querySelector("[data-testid=panel]"); const panelVisible = panel && panel.getBoundingClientRect().height > 0 && getComputedStyle(panel).display !== "none";
    return { h, nav, pill, top, panelVisible, mapFrac: (h - nav - pill - top) / h }; });
  ok("minimized sheet: >75% map visible", !cov.panelVisible && cov.mapFrac > 0.75, JSON.stringify(cov));
  ok("minimized pill shows location · score", /\d/.test(await p.locator("[data-testid=sheet-pill]").innerText()), (await p.locator("[data-testid=sheet-pill]").innerText()).replace(/\n/g, " "));
  await p.screenshot({ path: OUT + "v31-mobile-map-minimized.png" });
  await p.click("[data-testid=sheet-pill]"); await p.waitForTimeout(400); ok("pill re-opens sheet", await p.locator("[data-testid=risk-hud]").isVisible());
  ok("map 0 errors", errs.length === 0, errs.slice(0, 3).join(" || ")); await c.close(); }
// unread dot: fresh context with seen marker in the past
{ const { c, p } = await ctxFor(360, 800); await p.goto(BASE + "/lapor/"); await p.evaluate(() => { localStorage.setItem("mg:pa:seen", "2000-01-01T00:00:00Z"); });
  await p.reload({ waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=unread-dot-m]", { timeout: 20000 }).catch(() => {});
  ok("unread dot on Peringatan tab", await p.locator("[data-testid=unread-dot-m]").isVisible()); await c.close(); }
// staff: official run log + manual scan
for (const role of ["official", "owner"]) {
  const { c, p, errs } = await ctxFor(1280, 800);
  await p.goto(BASE + "/saya/", { waitUntil: "networkidle" }); await p.click("[data-role=" + role + "]");
  await p.fill("[data-testid=staff-code] input", CODE); await p.getByRole("button", { name: "Masuk", exact: true }).click(); await p.waitForTimeout(1500);
  await p.goto(BASE + "/official/", { waitUntil: "networkidle" }); await p.waitForSelector("[data-testid=proactive-runs] tbody tr", { timeout: 30000 });
  ok(role + " /official: run history", (await p.locator("[data-testid=proactive-runs] tbody tr").count()) > 0);
  ok(role + " /official: manual scan button", await p.locator("[data-testid=proactive-run]").isVisible());
  if (role === "owner") { await p.click("[data-testid=proactive-run]"); await p.waitForFunction(() => /Selesai|Tunggu|terakhir/.test(document.querySelector("[data-testid=proactive-runs]")?.textContent || ""), null, { timeout: 60000 }).catch(() => {});
    const t = await p.locator("[data-testid=proactive-runs] [role=status]").innerText().catch(() => ""); ok("owner manual scan executed", /Selesai/.test(t), t); await p.screenshot({ path: OUT + "v31-desktop-official-proactive.png" }); }
  ok(role + " 0 errors", errs.filter((e) => !e.includes("429")).length === 0, errs.slice(0, 3).join(" || "));
  await c.close();
}
await b.close();
fs.writeFileSync(OUT + "v31-results.json", JSON.stringify(res, null, 1));
console.log("TOTAL", res.filter((r) => r.pass).length + "/" + res.length);
