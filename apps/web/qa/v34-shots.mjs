import { chromium } from "playwright";
const BASE = "https://mitigaze.pages.dev", OUT = "/workspace/mitigaze-qa/";
const b = await chromium.launch();
for (const [w, h, tag, start, btn] of [[360, 800, "mobile", "/updates/", "about-btn-m"], [1280, 800, "desktop", "/", "about-btn"]]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 500, isMobile: w < 500 }); const p = await c.newPage();
  await p.goto(BASE + start, { waitUntil: start === "/" ? "domcontentloaded" : "networkidle" }); await p.waitForTimeout(3000);
  await p.locator("[data-testid=" + btn + "]").click(); await p.waitForSelector("[data-testid=about-sheet]"); await p.waitForTimeout(500);
  if (tag === "mobile") { await p.screenshot({ path: OUT + "v34-mobile-tentang-id.png" }); await p.locator("[data-lang=en]").click(); await p.waitForTimeout(300); await p.screenshot({ path: OUT + "v34-mobile-tentang-en.png" }); await p.locator("[data-lang=id]").click(); }
  else await p.screenshot({ path: OUT + "v34-desktop-tentang.png" });
  await c.close(); }
const c = await b.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const p = await c.newPage();
await p.goto(BASE + "/lapor/?lat=-6.2251&lon=106.8702&mode=bantuan", { waitUntil: "networkidle" }); await p.waitForTimeout(800);
await p.locator("[data-aid=evakuasi]").click(); await p.fill("[data-testid=people-count]", "5");
await p.screenshot({ path: OUT + "v34-mobile-lapor-bantuan.png" });
await b.close();