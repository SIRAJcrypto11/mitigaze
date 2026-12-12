import { chromium } from "playwright";
const B = process.env.BASE || "https://mitigaze.pages.dev"; const OUT = process.env.OUT || "/workspace/mitigaze-qa/v3-before"; const pre = process.env.PRE || "before";
import fs from "fs"; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
const errs = [];
for (const [vw, vh, tag] of [[360, 800, "mobile"], [1280, 800, "desktop"]]) {
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  for (const p of ["/", "/alerts", "/lapor", "/saya", "/official"]) {
    const pg = await ctx.newPage();
    pg.on("console", (m) => m.type() === "error" && errs.push(tag + p + ": " + m.text().slice(0, 160)));
    pg.on("pageerror", (e) => errs.push(tag + p + " pageerror: " + String(e).slice(0, 160)));
    await pg.goto(B + p, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
    await pg.waitForTimeout(p === "/" ? 5000 : 2500);
    const ow = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await pg.screenshot({ path: OUT + "/" + pre + "-" + tag + (p === "/" ? "-map" : p.replace("/", "-")) + ".png" });
    console.log(tag, p, "overflowX", ow);
    await pg.close();
  }
  await ctx.close();
}
console.log("errors", errs.length, errs.slice(0, 15).join("\n"));
await b.close();
