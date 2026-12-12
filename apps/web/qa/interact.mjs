import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage(); const errs = [];
p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 150)));
await p.addInitScript(() => localStorage.setItem("mg:basemap", "satelit"));
await p.goto("https://mitigaze.pages.dev/"); await p.waitForSelector("[data-testid=risk-score]");
await p.click("[aria-label='Lapisan peta']"); await p.waitForTimeout(800);
console.log("layers:", (await p.locator("[data-testid=layer-panel]").innerText()).replace(/\n/g, " | "));
await p.screenshot({ path: "/workspace/mitigaze-qa/v2-desktop-layers.png" });
await p.click("[aria-label='Lapisan peta']");
// search
await p.fill("[aria-label='Cari lokasi']", "berkas"); await p.waitForSelector("[role=listbox] button", { timeout: 8000 }); await p.click("[role=listbox] button >> nth=0");
await p.waitForTimeout(3500); console.log("after search:", await p.locator("[data-testid=risk-hud] h1").innerText(), await p.locator("[data-testid=risk-score]").innerText());
// click map features: try sentinel footprint by zooming out and clicking around
for (let i = 0; i < 3; i++) { await p.mouse.move(640, 400); await p.mouse.wheel(0, 500); await p.waitForTimeout(300); }
await p.waitForTimeout(3000);
let found = false;
for (const [x, y] of [[400, 300], [500, 500], [300, 600], [600, 200], [450, 450], [350, 250]]) { await p.mouse.click(x, y); await p.waitForTimeout(500); if (await p.locator("[data-testid=feature-detail]").count()) { found = true; break; } }
console.log("feature detail:", found ? (await p.locator("[data-testid=feature-detail]").innerText()).replace(/\n/g, " | ").slice(0, 300) : "none (clicked empty area -> point analysis)");
await p.waitForTimeout(2500); await p.screenshot({ path: "/workspace/mitigaze-qa/v2-desktop-feature.png" });
const m = await b.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); const mp = await m.newPage();
await mp.goto("https://mitigaze.pages.dev/alerts/"); await mp.waitForTimeout(4000); await mp.screenshot({ path: "/workspace/mitigaze-qa/v2-mobile-alerts.png" });
await mp.goto("https://mitigaze.pages.dev/lapor/"); await mp.waitForTimeout(3000); await mp.screenshot({ path: "/workspace/mitigaze-qa/v2-mobile-lapor.png" });
console.log("errors:", errs.length, errs.slice(0, 3).join(" | ")); await b.close();

