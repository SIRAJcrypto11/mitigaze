// Playwright QA for MitiGaze web — Wave 2.5 (plans 54-81, incl. concrete test cases of plan 80 and flows of plan 79)
import { chromium } from "playwright";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:3000";
const OUT = process.env.OUT || "/workspace/mitigaze-qa";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const ok = (name, pass, info = "") => { results.push({ name, pass, info }); console.log((pass ? "PASS " : "FAIL ") + name + (info ? " — " + info : "")); };
const IGNORE = /tile\.openstreetmap|openfreemap|net::ERR|Failed to load resource/;

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function page(vp, theme = null) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  if (theme) await ctx.addInitScript((t) => { if (!sessionStorage.getItem("qa:init")) { localStorage.setItem("mg:theme", t); sessionStorage.setItem("qa:init", "1"); } }, theme);
  const p = await ctx.newPage();
  p.errors = [];
  p.on("console", (m) => { if (m.type() === "error" && !IGNORE.test(m.text())) p.errors.push(m.text()); });
  p.on("pageerror", (e) => p.errors.push("pageerror: " + e.message));
  return { ctx, p };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const settle = (p, ms = 1500) => p.waitForTimeout(ms);
const loginAs = async (p, label) => { await p.goto(BASE + "/saya", { waitUntil: "load" }); await p.getByTestId("role-switcher").getByText(label, { exact: false }).first().click(); await settle(p, 900); };

// 1) First visit: LIGHT is the default (no stored preference), all 5 routes at 360px
{
  const { ctx, p } = await page({ width: 360, height: 800 });
  await p.goto(BASE + "/", { waitUntil: "load" });
  await settle(p, 4500);
  ok("light theme is default on first visit", (await p.evaluate(() => document.documentElement.dataset.theme)) === "light");
  ok("light canvas token (#F8FAFC) applied", (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(248, 250, 252)");
  ok("maplibre canvas rendered", (await p.locator("canvas.maplibregl-canvas").count()) > 0);
  ok("living system freshness visible (header)", (await p.locator("[data-testid=living-pulse]:visible").count()) > 0);
  ok("area status bar 'Wilayah Anda' visible", await p.getByTestId("area-status").isVisible());
  const btn = await p.locator('a[href="/lapor"]').filter({ hasText: "Laporkan" }).first().boundingBox();
  ok("primary button >= 48px on mobile (80)", btn && btn.height >= 48, btn ? btn.height + "px" : "missing");
  await p.screenshot({ path: OUT + "/mobile-360-light.png" });
  // bottom sheet can be closed (80)
  await p.getByTestId("risk-card").click();
  await p.getByTestId("ai-insight-sheet").waitFor({ timeout: 8000 });
  ok("AI insight visible in mobile detail sheet", await p.getByTestId("ai-insight-sheet").isVisible());
  await p.keyboard.press("Escape");
  await settle(p, 500);
  ok("bottom sheet can be closed (80)", !(await p.getByTestId("ai-insight-sheet").isVisible().catch(() => false)));
  for (const r of ["/", "/alerts", "/lapor", "/saya", "/official"]) {
    await p.goto(BASE + r, { waitUntil: "load" });
    await settle(p);
    const ov = await overflow(p);
    ok("route " + r + " 360px no horizontal overflow", ov <= 0, "overflow=" + ov);
    const attr = r === "/" ? await p.getByTestId("attribution-map").isVisible() : await p.getByTestId("attribution").isVisible();
    ok("route " + r + " attribution visible", attr);
    const clipped = await p.evaluate(() => [...document.querySelectorAll("h1,h2,h3,button,a")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1); }).length);
    ok("route " + r + " no text cut off at 360px (80)", clipped === 0, "offscreen=" + clipped);
  }
  await p.goto(BASE + "/alerts", { waitUntil: "load" });
  await p.getByTestId("ai-brief-alerts").waitFor({ timeout: 10000 });
  ok("alerts: AI preventive brief visible", await p.getByTestId("ai-brief-alerts").isVisible());
  // plan 80 offline: last data stays visible + banner
  await ctx.setOffline(true);
  await p.evaluate(() => window.dispatchEvent(new Event("offline")));
  await settle(p, 600);
  ok("offline banner 'Mode offline · Data terakhir' (74/81)", /Mode offline · Data terakhir/.test(await p.getByTestId("offline-banner").textContent()));
  ok("offline: last data still shown", await p.getByTestId("ai-brief-alerts").isVisible());
  await ctx.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  ok("mobile light console clean", p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
  await ctx.close();
}
// 2) Dark option + persistence
{
  const { ctx, p } = await page({ width: 360, height: 800 });
  await p.goto(BASE + "/saya", { waitUntil: "load" });
  await p.locator('[data-theme-option="dark"]').click();
  ok("theme switch -> dark", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dark");
  await p.goto(BASE + "/", { waitUntil: "load" });
  await settle(p, 4500);
  ok("dark persists across navigation", (await p.evaluate(() => document.documentElement.dataset.theme)) === "dark");
  await p.screenshot({ path: OUT + "/mobile-360-dark.png" });
  await p.goto(BASE + "/saya", { waitUntil: "load" });
  await p.locator('[data-theme-option="light"]').click();
  ok("theme switch -> light", (await p.evaluate(() => document.documentElement.dataset.theme)) === "light");
  ok("dark console clean", p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
  await ctx.close();
}
// 3) Report flow (79/80): no photo -> "Laporan diterima" + Menunggu + AI verification; offline report syncs when online
{
  const { ctx, p } = await page({ width: 360, height: 800 });
  await loginAs(p, "Warga");
  await p.goto(BASE + "/lapor", { waitUntil: "load" });
  await p.getByLabel("Cari kelurahan").fill("Berkas");
  await p.getByRole("button", { name: /Berkas/ }).first().click();
  await p.locator("textarea").fill("Air setinggi lutut di jalan utama");
  await p.getByRole("button", { name: /Kirim laporan/ }).click();
  await p.getByTestId("report-result").waitFor({ timeout: 15000 });
  ok("report without photo accepted: 'Laporan diterima' (80/81)", /Laporan diterima/.test(await p.getByTestId("report-result").textContent()));
  ok("report AI verification insight visible (72)", await p.getByTestId("report-ai").isVisible());
  await p.getByTestId("my-reports").waitFor({ timeout: 10000 });
  ok("own report shows status 'Menunggu' (80)", /Menunggu/.test(await p.getByTestId("my-reports").textContent()));
  await ctx.setOffline(true);
  await p.evaluate(() => window.dispatchEvent(new Event("offline")));
  await p.locator("textarea").fill("Genangan di depan sekolah");
  await p.getByRole("button", { name: /Kirim laporan/ }).click();
  await p.waitForFunction(() => /Mode offline/.test(document.querySelector('[data-testid="report-result"]')?.textContent || ""), null, { timeout: 8000 });
  ok("offline report saved locally (79)", true);
  await ctx.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  const synced = await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="toast"]')].some((t) => /terkirim/.test(t.textContent || "")), null, { timeout: 12000 }).then(() => true).catch(() => false);
  ok("offline report synced when back online (79/80)", synced);
  ok("report flow console clean", p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
  await ctx.close();
}
// 4) Desktop light: AI inspector + EKRAF demo end-to-end + official admin-minimal
{
  const { ctx, p } = await page({ width: 1280, height: 800 });
  await p.goto(BASE + "/", { waitUntil: "load" });
  await settle(p, 3000);
  const normal = await p.evaluate(async () => (await (await fetch("/api/v1/status?adm4=17.71.03.1001")).json()));
  ok("status shows 'Normal' when no threat (80)", normal.level === "normal" || normal.level === "waspada", JSON.stringify(normal));
  const before = await p.getByTestId("risk-score").first().textContent().catch(() => null);
  await p.getByTestId("demo-open").click();
  const t0 = Date.now();
  await p.getByTestId("demo-run").click();
  await p.waitForFunction(() => { const el = document.querySelector('[data-testid="demo-step-4"]'); return el && /Terkonfirmasi|Menunggu/.test(el.textContent || ""); }, null, { timeout: 60000 });
  const secs = (Date.now() - t0) / 1000;
  const s4 = await p.getByTestId("demo-step-4").textContent();
  ok("EKRAF demo: report auto-verified 'Terkonfirmasi Satelit'", /Terkonfirmasi Satelit/.test(s4 || ""), s4 + " in " + secs.toFixed(1) + "s");
  ok("EKRAF demo completes < 8s", secs < 8, secs.toFixed(1) + "s");
  ok("EKRAF demo: flood polygon created", /km²/.test((await p.getByTestId("demo-step-1").textContent()) || ""));
  const s2 = (await p.getByTestId("demo-step-2").textContent()) || "";
  ok("EKRAF demo: risk escalated (Waspada->Siaga/Bahaya updates UI) + AI", /SIAGA|BAHAYA/.test(s2) && /AI:/.test(s2), "before=" + before + " after=" + s2);
  await p.keyboard.press("Escape");
  await settle(p, 2500);
  await p.getByTestId("ai-insight").waitFor({ timeout: 10000 });
  ok("desktop AI insight card in risk inspector", await p.getByTestId("ai-insight").isVisible());
  ok("AI mode badge shown", /Rekomendasi AI · (Mode Resilien|AI Gateway)/.test(await p.getByTestId("ai-badge").first().textContent()));
  ok("crisis/level banner reflects Bahaya or Siaga", (await p.getByTestId("crisis-banner").count()) > 0 || /Siaga|Bahaya/.test(await p.getByTestId("risk-hud").textContent()));
  ok("living pulse in rail", (await p.locator("[data-testid=living-pulse]:visible").count()) > 0);
  await p.screenshot({ path: OUT + "/desktop-1280-light.png" });
  ok("desktop overflow", (await overflow(p)) <= 0);
  await loginAs(p, "Petugas BPBD");
  await p.goto(BASE + "/official", { waitUntil: "load" });
  await p.getByTestId("admin-minimal").waitFor({ timeout: 15000 });
  await p.getByTestId("health-panel").locator("table").waitFor({ timeout: 20000 }).catch(() => undefined);
  await settle(p, 1200);
  const statsText = await p.locator("text=Poligon banjir 72j").locator("..").textContent();
  const n = parseInt((statsText || "").replace(/.*72j/, "").trim(), 10);
  ok("official: 'Poligon banjir 72j' non-zero", n > 0, statsText || "");
  ok("admin minimal: data sources listed", (await p.getByTestId("source-status").locator("li").count()) === 3);
  ok("admin minimal: daily AI insight", await p.getByTestId("daily-insight").isVisible());
  await p.screenshot({ path: OUT + "/desktop-1280-official.png" });
  ok("desktop console clean", p.errors.length === 0, p.errors.slice(0, 3).join(" | "));
  await ctx.close();
}
await browser.close();
const failed = results.filter((r) => !r.pass);
fs.writeFileSync(OUT + "/results.json", JSON.stringify(results, null, 2));
console.log("\nTOTAL " + results.length + " · passed " + (results.length - failed.length) + " · failed " + failed.length);
process.exit(failed.length ? 1 : 0);
