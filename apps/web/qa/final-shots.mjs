import { chromium } from "playwright"; import fs from "fs";
const B = "https://mitigaze.pages.dev", O = "/workspace/mitigaze-qa", CODE = fs.readFileSync(O + "/.staff_code", "utf8").trim();
const b = await chromium.launch(); const errs = []; const ow = {};
const w = (pg, t) => { pg.on("console", (m) => m.type() === "error" && errs.push(t + ": " + m.text().slice(0, 160))); pg.on("pageerror", (e) => errs.push(t + " pageerror " + String(e).slice(0, 160))); };
const m = await b.newContext({ viewport: { width: 360, height: 800 } });
for (const [p, f, wait] of [["/", "v3-mobile-map", 7000], ["/alerts", "v3-mobile-alerts", 4000], ["/lapor?lat=-8.56214&lon=118.764", "v3-mobile-lapor", 5000], ["/saya", "v3-mobile-saya", 2500]]) {
  const pg = await m.newPage(); w(pg, f); await pg.goto(B + p, { waitUntil: "load" }); await pg.waitForTimeout(wait);
  ow[f] = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); await pg.screenshot({ path: O + "/" + f + ".png" });
  if (f === "v3-mobile-map") { await pg.getByRole("tab", { name: "Cuaca & skor" }).click(); await pg.waitForTimeout(700); await pg.screenshot({ path: O + "/v3-mobile-map-expanded.png" }); }
  await pg.close();
}
const d = await b.newContext({ viewport: { width: 1280, height: 800 } });
let pg = await d.newPage(); w(pg, "desk-map"); await pg.goto(B + "/", { waitUntil: "load" }); await pg.waitForTimeout(7000); await pg.screenshot({ path: O + "/v3-desktop-map.png" }); await pg.close();
pg = await d.newPage(); w(pg, "desk-official"); await pg.goto(B + "/saya", { waitUntil: "load" }); await pg.waitForTimeout(1500);
await pg.locator("[data-role=owner]").click(); await pg.locator("[data-testid=staff-code] input").fill(CODE); await pg.locator("[data-testid=staff-code] button", { hasText: "Masuk" }).click(); await pg.waitForTimeout(2000);
await pg.goto(B + "/official", { waitUntil: "load" }); await pg.waitForTimeout(6000); await pg.screenshot({ path: O + "/v3-desktop-official.png" });
await pg.locator("[data-report]").first().locator("button").first().click(); await pg.waitForTimeout(1500); await pg.screenshot({ path: O + "/v3-desktop-official-triage.png", fullPage: true });
await b.close(); console.log("overflow", JSON.stringify(ow)); console.log("errors", errs.length, errs.join("\n"));
