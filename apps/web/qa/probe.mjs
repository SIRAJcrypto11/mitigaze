import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] }); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
const logs=[]; p.on("console", m => logs.push(m.type()+": "+m.text().slice(0,200))); p.on("pageerror", e => logs.push("pageerror: "+e.message.slice(0,200)));
p.on("requestfailed", r => logs.push("fail: "+r.url().slice(0,120)+" "+r.failure()?.errorText));
await p.goto("https://mitigaze.pages.dev/", { waitUntil: "networkidle", timeout: 45000 }).catch(e=>logs.push("goto "+e.message));
await p.waitForTimeout(4000);
const info = await p.evaluate(() => { const m = document.querySelector('[data-testid=map]'); const c = m?.querySelector('canvas'); return { map: m?.getBoundingClientRect().toJSON(), canvas: c ? [c.width, c.height] : null, skel: !!document.querySelector('[aria-label="Memuat peta"]') }; });
console.log(JSON.stringify(info)); console.log(logs.slice(0,25).join(" || ")); await b.close();
