// MitiGaze v4.2 live QA: Legenda + source links everywhere (/, Hydro-Fusion, /alerts, /official, /tentang, /updates), 360px + 1280px.
import { chromium } from "playwright";
const BASE = process.env.BASE || "https://mitigaze.pages.dev";
const OUT = "/workspace/mitigaze-qa/";
const PT = { lat: -3.766, lon: 102.313 };
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const issues = []; const note = (m) => { issues.push(m); console.log("ISSUE", m); };
const allExternal = new Set(); const stats = {};
const collect = (p, sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((a) => ({ href: a.getAttribute("href"), target: a.getAttribute("target"), rel: a.getAttribute("rel") || "", text: (a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60), vis: !!(a.offsetWidth || a.offsetHeight) })), sel);
function checkLinks(where, links, min = 1) {
  let ok = 0;
  for (const l of links) {
    if (!l.href || l.href === "#" || l.href.trim() === "") { note(where + ": empty href on '" + l.text + "'"); continue; }
    if (l.href.startsWith("https://")) { if (l.target !== "_blank" || !/noopener/.test(l.rel)) note(where + ": external link lacks target=_blank/noopener: " + l.href.slice(0, 70)); else { ok++; allExternal.add(l.href); } }
    else if (l.href.startsWith("/")) ok++;
    else note(where + ": non-https link " + l.href.slice(0, 70));
  }
  if (ok < min) note(where + ": expected >= " + min + " valid links, got " + ok);
  stats[where] = ok; return ok;
}
const b = await chromium.launch();
for (const w of [360, 1280]) {
  const mob = w < 500, tag = mob ? "m" : "d";
  const ctx = await b.newContext({ viewport: { width: w, height: mob ? 780 : 860 }, deviceScaleFactor: mob ? 2 : 1, userAgent: UA });
  await ctx.addInitScript((pt) => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); try { localStorage.setItem("mitigaze_tour_v35_seen", "1"); localStorage.setItem("mg:tour:done", "1"); localStorage.setItem("mg:pt", JSON.stringify(pt)); localStorage.setItem("mg:basemap", "satelit"); } catch {} }, PT);
  const p = await ctx.newPage(); const errs = [], fails = [];
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
  p.on("pageerror", (e) => errs.push("pageerror " + String(e).slice(0, 160)));
  p.on("response", (s) => { if (s.status() >= 400) fails.push(s.status() + " " + s.url().slice(0, 110)); });
  p.on("requestfailed", (r) => { const u = r.url(); if (!/rainviewer|tile/.test(u) || true) fails.push("FAILED " + r.failure()?.errorText + " " + u.slice(0, 100)); });
  const overflow = async (where) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 1) note(where + " [" + w + "]: horizontal overflow " + o + "px"); };

  // ---------- / : Legenda
  await p.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
  await p.waitForFunction(() => !!window.__mgMap && window.__mgMap.loaded(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  const ver = await p.evaluate(() => document.body.innerText.match(/v4\.\d/)?.[0] || ""); stats["version" + tag] = ver;
  const lbtn = p.locator("[data-testid=legend-btn]"); if (!(await lbtn.isVisible())) note("legend button not visible [" + w + "]");
  if (await p.locator("[data-testid=legend-panel]").count()) note("legend must be collapsed by default [" + w + "]");
  const bb = await lbtn.boundingBox(); if (!bb || bb.width < 40 || bb.height < 40) note("legend button too small " + JSON.stringify(bb));
  await lbtn.click(); await p.locator("[data-testid=legend-panel]").waitFor({ timeout: 5000 }); await p.waitForTimeout(500);
  const lg = await p.evaluate(() => {
    const el = document.querySelector("[data-testid=legend-panel]"); const r = el.getBoundingClientRect(); const nav = document.querySelector("nav[aria-label='Navigasi utama']"); const nr = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect() : null;
    const cx = r.left + r.width / 2, cy = Math.min(r.bottom - 6, innerHeight - 6); const top = document.elementFromPoint(cx, cy);
    const texts = [...el.querySelectorAll("h3")].map((h) => h.textContent);
    return { r: { t: r.top, b: r.bottom, l: r.left, rr: r.right }, vw: innerWidth, vh: innerHeight, navTop: nr ? nr.top : null, onTop: !!top && el.contains(top), groups: el.querySelectorAll("[data-testid=legend-group]").length, items: el.querySelectorAll("[data-testid=legend-item]").length, ramp: !!el.querySelector("[data-testid=legend-radar-ramp]"), texts, text: el.innerText, sw: el.scrollWidth - el.clientWidth };
  });
  if (lg.groups < 5) note("legend groups " + lg.groups); if (lg.items < 12) note("legend items " + lg.items); if (!lg.ramp) note("no radar ramp");
  for (const t of ["Tingkat risiko lokasi", "Radar hujan", "Aliran sungai & bantaran", "Lintasan satelit Sentinel", "Titik & peringatan di peta"]) if (!lg.texts.includes(t)) note("legend missing section " + t);
  for (const t of ["Aman", "Waspada", "Siaga", "Awas", "Lokasi terpilih", "Gempa bumi BMKG", "Butuh bantuan", "Buka RainViewer", "Buka OpenStreetMap", "Buka Copernicus Browser", "BMKG InaTEWS", "PetaBencana.id"]) if (!lg.text.includes(t)) note("legend missing text " + t);
  if (!lg.onTop) note("legend not topmost at its bottom edge [" + w + "] (covered by nav?)");
  if (lg.r.b > lg.vh + 1 || lg.r.t < 0) note("legend outside viewport " + JSON.stringify(lg.r));
  if (!mob && lg.r.rr > lg.vw) note("legend overflows right");
  if (lg.sw > 1) note("legend inner horizontal overflow " + lg.sw);
  { const hit = await p.evaluate(() => { const bt = document.querySelector("[data-testid=legend-btn]"); const r = bt.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && bt.contains(e); }); if (!hit && !mob) note("legend button is covered while legend is open [" + w + "]"); }
  const links = await collect(p, "[data-testid=legend-panel] a[href]");
  checkLinks("legend-links[" + tag + "]", links, 8);
  const hrefs = links.map((l) => l.href).join(" ");
  for (const [needle, nm] of [["rainviewer.com/map.html?loc=-3.766,102.313,9", "RainViewer@pt"], ["openstreetmap.org/#map=13/-3.766/102.313", "OSM@pt"], ["browser.dataspace.copernicus.eu/?zoom=11&lat=-3.766&lng=102.313&datasetId=S1_AWS_IW_VVVH", "CopernicusBrowser@pt"], ["inatews.bmkg.go.id", "InaTEWS"], ["petabencana.id", "PetaBencana"], ["openfreemap.org", "OpenFreeMap"]]) if (!hrefs.includes(needle)) note("legend lacks link " + nm);
  if (!links.some((l) => l.href.startsWith("/lapor"))) note("legend lacks /lapor link");
  // toggle: rivers
  const before = await p.evaluate(() => window.__mgMap.getLayoutProperty("mitigaze-rivers-centerline", "visibility"));
  await p.locator("[data-testid=legend-panel] [role=switch][aria-label='Tampilkan aliran sungai']").click(); await p.waitForTimeout(400);
  const mid = await p.evaluate(() => window.__mgMap.getLayoutProperty("mitigaze-rivers-centerline", "visibility"));
  await p.locator("[data-testid=legend-panel] [role=switch][aria-label='Tampilkan aliran sungai']").click(); await p.waitForTimeout(300);
  const after = await p.evaluate(() => window.__mgMap.getLayoutProperty("mitigaze-rivers-centerline", "visibility"));
  if (!(before === "visible" && mid === "none" && after === "visible")) note("legend river toggle did not drive the map: " + [before, mid, after]);
  await overflow("legend");
  await p.screenshot({ path: OUT + (mob ? "v42-mobile-legend.png" : "v42-desktop-legend.png") });
  if (mob) { await p.evaluate(() => { const s = document.querySelector("[data-testid=legend-panel] .overflow-y-auto"); s.scrollTop = s.scrollHeight; }); await p.waitForTimeout(300); await p.screenshot({ path: OUT + "v42-mobile-legend-bottom.png" }); }
  await p.keyboard.press("Escape"); await p.waitForTimeout(300); if (await p.locator("[data-testid=legend-panel]").count()) note("legend did not close on Escape");

  // ---------- / : panel source links (Ringkasan, Cuaca & skor, Gempa, footer)
  await p.waitForSelector("[data-testid=risk-hud]", { timeout: 25000 });
  if (mob) { await p.locator("[role=tab]", { hasText: "Cuaca & skor" }).click(); await p.waitForTimeout(500); await p.locator("[role=tab]", { hasText: "Ringkasan" }).click(); await p.waitForTimeout(400); }
  const badges = await collect(p, "[data-testid=risk-hud] [data-testid=src-badge]"); checkLinks("tile-badges[" + tag + "]", badges, 3);
  const bt = badges.map((l) => l.text).join("|"); for (const t of ["Open-Meteo", "GloFAS"]) if (!bt.includes(t)) note("tile badges lack " + t + " (" + bt + ")");
  await p.locator("[role=tab]", { hasText: "Cuaca & skor" }).click(); await p.waitForTimeout(600);
  const fac = await collect(p, "[data-testid=factor-src]"); checkLinks("factor-src[" + tag + "]", fac, 2);
  const rows = await p.locator("[data-tab=cuaca] table tbody tr").count(); if (rows && fac.length < rows) note("factor rows " + rows + " but source links " + fac.length);
  const foot = await collect(p, "[data-testid=source-footer] a"); checkLinks("footer[" + tag + "]", foot, 8);
  await p.locator("[role=tab]", { hasText: "Gempa" }).click(); await p.waitForTimeout(600);
  const qb = await collect(p, "[data-tab=gempa] a[href]"); checkLinks("gempa-tab[" + tag + "]", qb, 2);
  await p.locator("[role=tab]", { hasText: "Ringkasan" }).click(); await p.waitForTimeout(500);

  // ---------- Hydro-Fusion
  const hp = p.locator("[data-testid=hydro-preview]"); await hp.waitFor({ timeout: 20000 }); await p.waitForFunction(() => !document.querySelector("[data-testid=hydro-preview]").disabled, null, { timeout: 30000 });
  await hp.click(); await p.locator("[data-testid=hydro-sheet]").waitFor({ timeout: 8000 });
  const ht = await collect(p, "[data-testid=hydro-tile-src] a"); checkLinks("hydro-tiles[" + tag + "]", ht, 5);
  await p.locator("[data-testid=hydro-method] summary").click(); await p.waitForTimeout(300);
  const hm = await collect(p, "[data-testid=hydro-method] a[href]"); checkLinks("hydro-method[" + tag + "]", hm, 8);
  const hs = await collect(p, "[data-testid=hydro-sources] a[href]"); checkLinks("hydro-sources[" + tag + "]", hs, 5);
  const hv = await p.evaluate(() => /v4\.2/i.test(document.querySelector("[data-testid=hydro-sheet]").innerText)); if (!hv) note("hydro sheet lacks v4.2");
  await overflow("hydro");
  if (mob) { await p.evaluate(() => document.querySelector("[data-testid=hydro-method]").scrollIntoView()); await p.waitForTimeout(300); await p.screenshot({ path: OUT + "v42-mobile-hydro-sources.png" }); }
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);

  // ---------- map feature card (quake / sentinel / flood / report)
  const picks = await p.evaluate(async (api) => {
    const out = [];
    try { const q = await (await fetch(api + "/api/v2/quakes")).json(); if (q.items?.[0]) out.push({ layer: "quakes", lon: q.items[0].lon, lat: q.items[0].lat, z: 7 }); } catch {}
    try { const f = await (await fetch(api + "/api/v2/floods")).json(); const g = f.floods?.features?.[0]; if (g) { const c = g.geometry.type === "Polygon" ? g.geometry.coordinates[0][0] : g.geometry.coordinates?.[0]?.[0]?.[0]; if (c) out.push({ layer: "floods", lon: c[0], lat: c[1], z: 12 }); } } catch {}
    return out;
  }, "https://mitigaze-api.snishop.workers.dev");
  let cardOK = 0; if (mob) { await p.locator("[data-testid=sheet-minimize]").click().catch(() => {}); await p.waitForTimeout(500); }
  for (const pk of picks) {
    await p.evaluate((pk) => { window.__mgMap.jumpTo({ center: [pk.lon, pk.lat], zoom: pk.z }); window.__mgMap.panBy([0, window.innerWidth < 500 ? 170 : 0], { animate: false }); }, pk); await p.waitForTimeout(1800);
    const xy = await p.evaluate((pk) => { const q = window.__mgMap.project([pk.lon, pk.lat]); return [q.x, q.y]; }, pk);
    const box = await p.locator("[data-testid=map]").boundingBox();
    await p.mouse.click(box.x + xy[0], box.y + xy[1]); await p.waitForTimeout(900);
    if (await p.locator("[data-testid=feature-detail]").count()) {
      const fb = await p.locator("[data-testid=feature-badge]").count(); const fl = await collect(p, "[data-testid=feature-source] a[href]");
      if (!fb) note("feature card lacks icon badge (" + pk.layer + ")"); const n = checkLinks("feature-" + pk.layer + "[" + tag + "]", fl, 1);
      const btn = await p.locator("[data-testid=feature-source] [data-testid=src-button]").innerText().catch(() => ""); if (!/Buka sumber asli/.test(btn)) note("feature card lacks 'Buka sumber asli' (" + pk.layer + "): " + btn); else cardOK++;
      await p.locator("[aria-label='Kembali ke titik']").click().catch(() => {}); await p.waitForTimeout(300);
    } else console.log("note: no feature hit for " + pk.layer + " [" + w + "]");
  }
  stats["feature-cards[" + tag + "]"] = cardOK; if (!cardOK) note("no map feature card could be exercised [" + w + "]");
  await overflow("/");

  // ---------- /alerts
  await p.goto(BASE + "/alerts", { waitUntil: "load" }); await p.waitForTimeout(3500);
  const tabs = p.locator("[role=tab]", { hasText: "Semua area" }); if (await tabs.count()) { await tabs.click(); await p.waitForTimeout(500); }
  const ar = p.locator("[data-testid=area-row]"); const nAr = await ar.count(); stats["alert-rows[" + tag + "]"] = nAr;
  if (nAr) {
    const iconN = await p.locator("[data-testid=area-icon]").count(); const bdgN = await p.locator("[data-testid=area-row] [data-testid=level-badge]").count();
    if (iconN < nAr) note("alert rows lacking icon " + iconN + "/" + nAr); if (bdgN < nAr) note("alert rows lacking severity badge " + bdgN + "/" + nAr);
    await ar.first().locator("button").first().click(); await p.waitForTimeout(600);
    const as = await collect(p, "[data-testid=alert-source] a[href]"); checkLinks("alert-source[" + tag + "]", as, 2);
    const bt2 = await p.locator("[data-testid=alert-source] [data-testid=src-button]").innerText(); if (!/Buka sumber asli/.test(bt2)) note("alert lacks 'Buka sumber asli' button");
    await p.evaluate(() => document.querySelector("[data-testid=alert-source]").scrollIntoView({ block: "center" })); await p.waitForTimeout(400);
    if (mob) await p.screenshot({ path: OUT + "v42-mobile-alerts-source.png" }); else await p.screenshot({ path: OUT + "v42-desktop-alerts-source.png" });
  } else note("no alert rows to test [" + w + "]");
  const qs = await collect(p, "[data-testid=quake-row] a[href]"); if (qs.length) checkLinks("alert-quakes[" + tag + "]", qs, 1);
  const hd = await collect(p, "main a[href^='https://'], [data-testid=live-sources] a"); checkLinks("alerts-all-external[" + tag + "]", hd.filter((x) => x.href.startsWith("https://")), 3);
  const adv = p.locator("[data-testid=advisory-preview]"); if (await adv.count()) { await adv.first().click(); await p.waitForTimeout(800); const al2 = await collect(p, "[data-testid=advisory-source] a[href], [data-testid=proactive-evidence] a[href]"); checkLinks("advisory-detail[" + tag + "]", al2, 2); const ic = await p.locator("[data-testid=adv-icon]").count(); if (!ic) note("advisory rows lack icon"); await p.keyboard.press("Escape"); await p.waitForTimeout(300); }
  await overflow("/alerts");

  // ---------- other routes
  for (const route of ["/tentang", "/updates", "/lapor", "/login", "/saya", "/official"]) {
    if (route === "/official") { await p.goto(BASE + "/saya", { waitUntil: "load" }); await p.waitForTimeout(1500); await p.locator("[data-role=volunteer]").click().catch(() => note("demo volunteer login unavailable")); await p.waitForTimeout(2500); }
    await p.goto(BASE + route, { waitUntil: "load" }); await p.waitForTimeout(route === "/official" ? 5000 : 2500);
    if (route === "/updates") stats["version-badge[" + tag + "]"] = await p.evaluate(() => document.querySelector("[data-testid=version-pill],[data-testid=version-pill-m]")?.textContent || "");
    if (route === "/tentang") { const ds = await collect(p, "[data-testid=data-source]"); checkLinks("tentang-sources[" + tag + "]", ds, 7); const foot2 = await collect(p, "[data-testid=attribution] a"); checkLinks("attribution-bar[" + tag + "]", foot2, 8); }
    if (route === "/updates") { const t = await p.evaluate(() => document.body.innerText); if (!/v4\.2/.test(t)) note("/updates lacks v4.2"); const cl = await p.evaluate(() => [...document.querySelectorAll("a")].some((a) => (a.getAttribute("href") || "").endsWith("/commit/4f87b17"))); if (!cl) note("/updates v4.1 commit link 4f87b17 missing"); }
    if (route === "/official") { const links2 = await collect(p, "[data-testid=stats] a, [data-testid=health-panel] a, [data-testid=ai-briefing] a"); stats["official-links[" + tag + "]"] = links2.length; if (links2.length) checkLinks("official[" + tag + "]", links2, 6); else note("/official has no source links [" + w + "]"); if (false) console.log("note: /official shows gate/no source links for guest [" + w + "]: " + (await p.evaluate(() => document.body.innerText.slice(0, 80).replace(/\n/g, " ")))); }
    if (route === "/official") { const tg = p.locator("[data-testid=triage-toggle]"); if (await tg.count()) { await tg.first().click(); await p.waitForTimeout(700); const rs = await collect(p, "[data-testid=report-sources] a[href]"); checkLinks("official-report-sources[" + tag + "]", rs, 4); } else console.log("note: no triage rows"); }
    await overflow(route);
  }
  const csp = await p.evaluate(() => window.__csp || []);
  stats["errors[" + tag + "]"] = errs.length; stats["csp[" + tag + "]"] = csp.length; stats["failed[" + tag + "]"] = fails.length;
  if (errs.length) note("console errors [" + w + "]: " + errs.slice(0, 4).join(" || ")); if (csp.length) note("CSP [" + w + "]: " + csp.slice(0, 3)); if (fails.length) note("failed requests [" + w + "]: " + fails.slice(0, 6).join(" || "));
  await ctx.close();
}
await b.close();
// resolve every unique external href (real URLs, no 404)
const bad = [];
const needBrowser = [];
await Promise.all([...allExternal].map(async (u) => { try { const r = await fetch(u, { redirect: "follow", headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(25000) }); if (r.status >= 400) { if (/bmkg\.go\.id/.test(u)) needBrowser.push(u); else bad.push(r.status + " " + u); } } catch (e) { bad.push("ERR " + String(e).slice(0, 40) + " " + u); } }));
if (needBrowser.length) { const pb = await chromium.launch(); const bctx = await pb.newContext({ userAgent: UA }); const bpg = await bctx.newPage(); for (const u of needBrowser) { const resp = await bpg.goto(u, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => null); if (!resp || resp.status() >= 400) bad.push("browser " + (resp && resp.status()) + " " + u); else console.log("bmkg ok in real browser: " + resp.status() + " " + u.slice(0, 70)); } await pb.close(); }
console.log("external hrefs checked: " + allExternal.size + ", broken: " + bad.length); for (const x of bad) note("link check: " + x);
console.log(JSON.stringify(stats));
console.log(issues.length ? "V42 QA: " + issues.length + " issue(s)" : "V42 QA: 0 issues");
process.exit(issues.length ? 1 : 0);
