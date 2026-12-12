import { chromium } from "playwright";
const B = process.env.URL || "https://mitigaze.pages.dev/";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function shot(name, vp, basemap, zoomOut, mobile) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 150))); p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 150)));
  await p.addInitScript((bm) => { localStorage.setItem("mg:basemap", bm); }, basemap);
  const t0 = Date.now();
  await p.goto(B, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("[data-testid=risk-score]", { timeout: 30000 });
  const tScore = Date.now() - t0;
  if (zoomOut) { await p.mouse.move(vp.width / 3, vp.height / 2); for (let i = 0; i < zoomOut; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(250); } }
  await p.waitForTimeout(6000);
  const info = await p.evaluate(() => { const m = document.querySelector("[data-testid=map]"); const c = m?.querySelector("canvas"); return { map: m && [Math.round(m.getBoundingClientRect().width), Math.round(m.getBoundingClientRect().height)], canvas: c && [c.width, c.height], overflowX: document.documentElement.scrollWidth > innerWidth }; });
  await p.screenshot({ path: "/workspace/mitigaze-qa/" + name + ".png" });
  console.log(name, "score_visible_ms=" + tScore, JSON.stringify(info), "errors=" + errs.length, errs.slice(0, 3).join(" | "));
  await ctx.close();
}
await shot("v2-mobile-map", { width: 360, height: 800 }, "terang", 0, true);
await shot("v2-mobile-satellite", { width: 360, height: 800 }, "satelit", 3, true);
await shot("v2-desktop-map", { width: 1280, height: 800 }, "terang", 0, false);
await shot("v2-desktop-satellite", { width: 1280, height: 800 }, "satelit", 4, false);
await b.close();

