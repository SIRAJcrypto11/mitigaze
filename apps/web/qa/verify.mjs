// Playwright visual + functional QA for MitiGaze web (Wave 2)
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:3000";
const OUT = process.env.OUT || "/workspace/mitigaze-qa";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const ok = (name, pass, info = "") => { results.push({ name, pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function page(vp, theme = "dark") {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  await ctx.addInitScript((t) => localStorage.setItem("mg:theme", t), theme);
  const p = await ctx.newPage();
  p.errors = [];
  p.on("console", (m) => { if (m.type() === "error" && !/tile\.openstreetmap|openfreemap|net::ERR|Failed to load resource/.test(m.text())) p.errors.push(m.text()); });
  p.on("pageerror", (e) => p.errors.push("pageerror: " + e.message));
  return { ctx, p };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

// 1) all routes, mobile dark
{
  const { ctx, p } = await page({ width: 360, height: 800 });
  for (const r of ["/", "/alerts", "/lapor", "/saya", "/official"]) {
    await p.goto(BASE + r, { waitUntil: "load" });
    await p.waitForTimeout(1500);
    const ov = await overflow(p);
    ok("route " + r + " mobile no horizontal overflow", ov <= 0, "overflow=" + ov);
    const attr = r === "/" ? await p.getByTestId("attribution-map").isVisible() : await p.getByTestId("attribution").isVisible();
    ok("route " + r + " attribution visible", attr);
  }
  await p.goto(BASE + "/", { waitUntil: "load" });
  await p.waitForTimeout(3500);
  ok("maplibre canvas rendered", (await p.locator("canvas.maplibregl-canvas").count()) > 0);
  await p.screenshot({ path: OUT + "/mobile-360-dark.png" });
  ok("mobile console clean", p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
  await ctx.close();
}
// 2) theme switching + light screenshot
{
  const { ctx, p } = await page({ width: 360, height: 800 });
  await p.goto(BASE + "/saya", { waitUntil: "load" });
  await p.locator('[data-theme-option="light"]').click();
  ok("theme switch -> light", (await p.evaluate(() => document.documentElement.dataset.theme)) === "light");
  const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok("light canvas token applied", bg === "rgb(247, 248, 250)", bg);
  const lt = await page({ width: 360, height: 800 }, "light");
  await lt.p.goto(BASE + "/", { waitUntil: "load" });
  await lt.p.waitForTimeout(4000);
  ok("light theme persists on map route", (await lt.p.evaluate(() => document.documentElement.dataset.theme)) === "light");
  await lt.p.screenshot({ path: OUT + "/mobile-360-light.png" });
  await lt.ctx.close();
  await p.goto(BASE + "/saya", { waitUntil: "load" });
  await p.locator('[data-theme-option="dark"]').click();
  ok("theme switch -> dark", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dark");
  ok("theme console clean", p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
  await ctx.close();
}
// 3) desktop + EKRAF demo
{
  const { ctx, p } = await page({ width: 1280, height: 800 });
  await p.goto(BASE + "/", { waitUntil: "load" });
  await p.waitForTimeout(3000);
  const before = await p.getByTestId("risk-score").first().textContent().catch(() => null);
  await p.getByTestId("demo-open").click();
  const t0 = Date.now();
  await p.getByTestId("demo-run").click();
  await p.getByTestId("demo-step-4").waitFor({ timeout: 60000 });
  await p.waitForFunction(() => { const el = document.querySelector('[data-testid="demo-step-4"]'); return el && /Terkonfirmasi|Menunggu/.test(el.textContent || ""); }, null, { timeout: 60000 });
  const secs = (Date.now() - t0) / 1000;
  const s4 = await p.getByTestId("demo-step-4").textContent();
  ok("EKRAF demo: report auto-verified 'Terkonfirmasi Satelit'", /Terkonfirmasi Satelit/.test(s4 || ""), s4 + " in " + secs.toFixed(1) + "s");
  ok("EKRAF demo completes < 5s", secs < 5, secs.toFixed(1) + "s");
  const s1 = await p.getByTestId("demo-step-1").textContent();
  ok("EKRAF demo: flood polygon created", /km²/.test(s1 || ""), s1);
  const s2 = await p.getByTestId("demo-step-2").textContent();
  ok("EKRAF demo: risk score updated", /SIAGA|BAHAYA/.test(s2 || ""), "before=" + before + " after=" + s2);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(2500);
  const floodCount = await p.evaluate(async () => (await (await fetch("/api/v1/layers/flood")).json()).features.length);
  ok("flood layer has polygons", floodCount > 0, String(floodCount));
  await p.screenshot({ path: OUT + "/desktop-1280-dark.png" });
  ok("desktop overflow", (await overflow(p)) <= 0);
  // official dashboard as official role
  await p.goto(BASE + "/saya", { waitUntil: "load" });
  await p.getByTestId("role-switcher").getByText("Petugas BPBD").click();
  await p.waitForTimeout(1500);
  await p.goto(BASE + "/official", { waitUntil: "load" });
  await p.getByTestId("health-panel").locator("table").waitFor({ timeout: 20000 });
  await p.waitForTimeout(1500);
  ok("official dashboard health panel", await p.getByTestId("health-panel").isVisible());
  await p.screenshot({ path: OUT + "/desktop-1280-official.png" });
  ok("desktop console clean", p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(OUT + "/results.json", JSON.stringify(results, null, 2));
console.log("\nTOTAL " + results.length + " · passed " + (results.length - failed.length) + " · failed " + failed.length);
process.exit(failed.length ? 1 : 0);
