import { chromium } from "playwright";
const BASE = process.env.BASE || "https://mitigaze.id";
const out = "/workspace/mitigaze-qa/v44-audit/";
const b = await chromium.launch();
for (const [w,h,tag] of [[1280,800,"d"],[360,780,"m"]]) {
  const ctx = await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:1, geolocation:{latitude:-3.79,longitude:102.26}, permissions:["geolocation"] });
  await ctx.addInitScript(() => { try { localStorage.setItem("mg:tour-done","1"); localStorage.setItem("mg:onboarded","1"); } catch {} });
  const p = await ctx.newPage(); const errs=[];
  p.on("console", m => { if (m.type()==="error") errs.push(m.text().slice(0,150)); });
  p.on("pageerror", e => errs.push("PE "+e.message.slice(0,150)));
  for (const r of ["/","/alerts","/lapor","/saya","/official","/updates","/tentang"]) {
    await p.goto(BASE+r, { waitUntil:"domcontentloaded" }); await p.waitForTimeout(r==="/"?7000:3500);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await p.screenshot({ path: out+tag+r.replace(/\//g,"_")+".png" });
    console.log(tag, r, "overflow", ov, "title", await p.title());
  }
  console.log(tag, "errs", JSON.stringify(errs.slice(0,8)));
  await ctx.close();
}
await b.close();
