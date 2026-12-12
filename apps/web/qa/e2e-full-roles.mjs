// MitiGaze v3 live multi-role E2E QA. Creates real, clearly labelled [QA-Live] records against production.
import { chromium } from "playwright";
import fs from "fs";
const B = process.env.BASE || "https://mitigaze.pages.dev", A = process.env.API || "https://mitigaze-api.snishop.workers.dev";
const CODE = fs.readFileSync("/workspace/mitigaze-qa/.staff_code", "utf8").trim();
const OUT = "/workspace/mitigaze-qa"; const res = { started_at: new Date().toISOString(), steps: [], console_errors: [], network_errors: [], records: {} };
const step = (role, name, ok, detail = "") => { res.steps.push({ role, name, ok: !!ok, detail: String(detail).slice(0, 300) }); console.log((ok ? "PASS" : "FAIL") + " [" + role + "] " + name + (detail ? " — " + String(detail).slice(0, 160) : "")); };
const api = async (p, init = {}) => { const r = await fetch(A + p, init); return { status: r.status, body: await r.json().catch(() => null) }; };

// real active event: newest PetaBencana flood report (prefer Bima / Malang), fallback Jakarta
const fl = await api("/api/v2/floods"); const feats = fl.body?.reports?.features || [];
const ev = feats.find((f) => /bima/i.test(f.properties.city || "") ) || feats.find((f) => f.properties.disaster_type === "flood") || null;
const EV = ev ? { lat: ev.geometry.coordinates[1], lon: ev.geometry.coordinates[0], city: ev.properties.city, text: ev.properties.text, at: ev.properties.created_at } : { lat: -6.2, lon: 106.85, city: "JAKARTA" };
res.event = EV; console.log("event", JSON.stringify(EV).slice(0, 200));
const lat = +(EV.lat + 0.0021).toFixed(5), lon = +(EV.lon + 0.0017).toFixed(5);

const b = await chromium.launch();
async function ctxFor(w, h) { const c = await b.newContext({ viewport: { width: w, height: h }, geolocation: { latitude: lat, longitude: lon }, permissions: ["geolocation"] }); return c; }
function watch(pg, tag) {
  pg.on("console", (m) => { if (m.type() === "error") res.console_errors.push(tag + ": " + m.text().slice(0, 200)); });
  pg.on("pageerror", (e) => res.console_errors.push(tag + " pageerror: " + String(e).slice(0, 200)));
  pg.on("response", (r) => { const u = r.url(); if (r.status() >= 400 && (u.includes("mitigaze")) ) res.network_errors.push(tag + " " + r.status() + " " + u.slice(0, 140)); });
}
const t0 = Date.now();
// ---------- 1. Warga ----------
const cW = await ctxFor(360, 800); const pW = await cW.newPage(); watch(pW, "warga");
let t = Date.now(); await pW.goto(B + "/", { waitUntil: "domcontentloaded" });
await pW.waitForSelector("[data-testid=risk-score]", { timeout: 30000 }).catch(() => {}); res.perf_first_score_ms = Date.now() - t;
step("warga", "Peta + skor risiko live tampil", await pW.locator("[data-testid=risk-score]").count(), "skor muncul " + res.perf_first_score_ms + " ms");
const cv = await pW.evaluate(() => { const c = document.querySelector(".maplibregl-canvas"); return c ? c.clientWidth + "x" + c.clientHeight : "none"; }); step("warga", "Kanvas peta full-bleed", cv !== "none" && !cv.endsWith("x0"), cv);
await pW.getByLabel("Lapisan peta").click(); await pW.waitForTimeout(400);
const sheetHidden = await pW.locator("[data-testid=panel]").isHidden(); step("warga", "Drawer lapisan menggantikan bottom sheet (satu permukaan)", sheetHidden);
await pW.getByRole("radio", { name: "Satelit" }).click(); await pW.waitForTimeout(800); await pW.screenshot({ path: OUT + "/v3-mobile-layers.png" });
await pW.getByLabel("Tutup lapisan").click();
await pW.getByLabel("Cari lokasi").fill("Kota " + String(EV.city || "Bima").replace(/^KOTA /i, "").toLowerCase()); await pW.waitForTimeout(1800);
const hit = pW.locator("[role=listbox] button").first(); const hasHit = await hit.count(); if (hasHit) await hit.click();
step("warga", "Cari lokasi kejadian nyata (" + EV.city + ")", hasHit);
await pW.waitForTimeout(2500); const nm = await pW.locator("[data-testid=risk-hud] h1").textContent().catch(() => ""); step("warga", "Skor & analisis AI untuk lokasi kejadian", !!nm, nm + " · " + (await pW.locator("[data-testid=risk-score]").textContent().catch(() => "")));
await pW.getByRole("tab", { name: "Cuaca & skor" }).click(); await pW.waitForTimeout(300); step("warga", "Tab Cuaca & skor", await pW.locator("[data-tab=cuaca]").count());
await pW.getByRole("tab", { name: "Gempa" }).click(); step("warga", "Tab Gempa", await pW.locator("[data-tab=gempa]").count());
step("warga", "CTA lapor selalu terlihat", await pW.locator("[data-testid=report-cta]").isVisible().catch(() => false) || await pW.getByLabel("Laporkan kondisi di titik ini").first().isVisible());
await pW.goto(B + "/alerts", { waitUntil: "load" }); await pW.waitForTimeout(1500);
const areas = await pW.locator("[data-testid=hazard-areas] li").count(); step("warga", "Peringatan: area aktif nyata tampil", areas > 0, areas + " area");
step("warga", "Peringatan: gempa signifikan BMKG", await pW.locator("[data-testid=quake-alerts] li").count() > 0);
// report
await pW.goto(B + "/lapor?lat=" + lat + "&lon=" + lon, { waitUntil: "load" }); await pW.waitForTimeout(1500);
await pW.getByRole("radio", { name: "Banjir" }).click(); await pW.getByLabel("Kedalaman air dalam cm").fill("35");
await pW.locator("textarea").fill("[QA-Live] Uji QA MitiGaze v3 di dekat laporan banjir " + EV.city + " (PetaBencana). Bukan kejadian baru.");
t = Date.now(); await pW.getByTestId("submit").click(); await pW.waitForSelector("[data-testid=report-done]", { timeout: 45000 }).catch(() => {}); res.perf_report_submit_ms = Date.now() - t;
const doneTxt = await pW.locator("[data-testid=report-done]").innerText().catch(() => "");
const myIds = await pW.evaluate(() => JSON.parse(localStorage.getItem("mg:myreports") || "[]")); const RID = myIds[0]; res.records.qa_report_id = RID;
step("warga", "Kirim laporan [QA-Live] + cek satelit senyap", !!RID && /Laporan diterima/.test(doneTxt), (RID || "") + " · " + doneTxt.replace(/\n/g, " ").slice(0, 160));
await pW.screenshot({ path: OUT + "/v3-mobile-lapor-done.png", fullPage: false });
const pub = await api("/api/v2/reports"); step("warga", "Laporan muncul di API peta publik", (pub.body?.features || []).some((f) => f.id === RID));
// offline
await cW.setOffline(true); await pW.getByRole("radio", { name: "Genangan" }).click(); await pW.locator("textarea").fill("[QA-Live] Uji antrean offline IndexedDB, terkirim otomatis saat online.");
await pW.getByTestId("submit").click(); await pW.waitForTimeout(1200);
step("warga", "Offline: laporan disimpan di IndexedDB", await pW.locator("[data-testid=queued-msg]").count(), await pW.locator("[data-testid=queued-msg]").innerText().catch(() => ""));
await cW.setOffline(false); await pW.reload({ waitUntil: "load" }); await pW.waitForTimeout(4000);
const ids2 = await pW.evaluate(() => JSON.parse(localStorage.getItem("mg:myreports") || "[]")); const OID = ids2.find((x) => x !== RID && !myIds.includes(x)); res.records.qa_offline_report_id = OID;
step("warga", "Online lagi: antrean tersinkron otomatis", !!OID, OID || "");
await pW.screenshot({ path: OUT + "/v3-mobile-lapor.png" });
await cW.close();

async function loginAs(pg, role) { await pg.goto(B + "/saya", { waitUntil: "load" }); await pg.locator("[data-role=" + role + "]").click(); if (["official", "admin", "owner"].includes(role)) { await pg.locator("[data-testid=staff-code] input").fill(CODE); await pg.locator("[data-testid=staff-code] button", { hasText: "Masuk" }).click(); } await pg.waitForTimeout(1800); return pg.locator("[data-role=" + role + "][aria-pressed=true]").count(); }
async function openRow(pg, id) { await pg.goto(B + "/official", { waitUntil: "load" }); await pg.waitForSelector("[data-report='" + id + "']", { timeout: 20000 }).catch(() => {}); const row = pg.locator("[data-report='" + id + "']"); await row.locator("button").first().click(); await pg.waitForTimeout(800); return row; }

// ---------- 2. Relawan ----------
const cR = await ctxFor(360, 800); const pR = await cR.newPage(); watch(pR, "relawan");
step("relawan", "Masuk sebagai Relawan", await loginAs(pR, "volunteer"));
await pR.screenshot({ path: OUT + "/v3-mobile-saya.png" });
let row = await openRow(pR, RID); step("relawan", "Laporan [QA-Live] ada di antrean triase", await row.count());
step("relawan", "Relawan tidak melihat tombol Verifikasi (RBAC)", (await row.locator("[data-action=verify]").count()) === 0);
await row.locator("[data-action=confirm]").click(); await pR.waitForTimeout(2000);
step("relawan", "Konfirmasi lapangan tercatat", /Dikonfirmasi relawan/.test(await row.innerText()));
if (OID) { const r2 = await openRow(pR, OID); await r2.locator("[data-action=confirm]").click().catch(() => {}); await pR.waitForTimeout(1500); }
const forb = await api("/api/v3/reports/" + RID, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await pR.evaluate(() => localStorage.getItem("mg:token"))) }, body: JSON.stringify({ action: "verify" }) });
step("relawan", "API menolak verifikasi oleh relawan (403)", forb.status === 403, forb.status + " " + forb.body?.detail);
await cR.close();

// ---------- 3. Petugas ----------
const cP = await ctxFor(1280, 800); const pP = await cP.newPage(); watch(pP, "petugas");
step("petugas", "Masuk sebagai Petugas BPBD (kode akses)", await loginAs(pP, "official"));
const bad = await api("/api/v1/auth/demo-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "owner", code: "SALAH" }) });
step("petugas", "Kode akses salah ditolak (403)", bad.status === 403);
row = await openRow(pP, RID); step("petugas", "Laporan [QA-Live] + kejadian nyata terlihat", await row.count() && await pP.locator("[data-testid=national-monitor] li").count() > 0);
await row.locator("[data-action=crosscheck]").click(); await pP.waitForTimeout(6000);
const cx = await row.locator("[data-testid=crosscheck]").innerText().catch(() => ""); step("petugas", "Cek ulang satelit/telemetri (Sentinel STAC, hujan, korroborasi)", /\/100/.test(cx), cx.replace(/\n/g, " | ").slice(0, 260));
step("petugas", "Briefing AI operasional tampil", (await pP.locator("[data-testid=ai-briefing]").innerText()).length > 60);
await cP.close();

// ---------- 4. Admin BPBD ----------
const cA = await ctxFor(1280, 800); const pA = await cA.newPage(); watch(pA, "admin");
step("admin", "Masuk sebagai Admin BPBD", await loginAs(pA, "admin"));
row = await openRow(pA, RID); await row.locator("[data-action=verify]").click(); await pA.waitForTimeout(2500);
step("admin", "Verifikasi laporan [QA-Live]", /Terverifikasi/.test(await row.innerText()));
await pA.reload({ waitUntil: "load" }); await pA.waitForTimeout(2500);
const aud = await pA.locator("[data-testid=audit-log]").innerText(); step("admin", "Audit log mencatat verifikasi", /verifikasi/.test(aud) && /konfirmasi lapangan/.test(aud));
const hp = await pA.locator("[data-testid=health-panel]").innerText(); step("admin", "Living system: sumber data hidup", /Open-Meteo/.test(hp), hp.replace(/\n/g, " ").slice(0, 200));
await pA.close(); await cA.close();

// ---------- 5. Owner ----------
const cO = await ctxFor(1280, 800); const pO = await cO.newPage(); watch(pO, "owner");
step("owner", "Masuk sebagai Owner", await loginAs(pO, "owner"));
await pO.goto(B + "/official", { waitUntil: "load" }); await pO.waitForTimeout(3500);
step("owner", "Ringkasan owner (pengguna per peran, audit)", await pO.locator("[data-testid=owner-overview]").count());
await pO.screenshot({ path: OUT + "/v3-desktop-official.png" });
const tok = await pO.evaluate(() => localStorage.getItem("mg:token"));
const hd = await api("/health/deep"); res.health = hd.body; step("owner", "/health/deep semua cek ok", hd.body?.status === "ok", hd.body?.checks?.map((c) => c.name + ":" + (c.ok ? "ok" : "X")).join(" "));
const lv = await api("/api/v1/living/status"); step("owner", "/api/v1/living/status merespons", lv.status === 200, "AI " + lv.body?.ai?.label);
const ov = await api("/api/v3/admin/overview", { headers: { Authorization: "Bearer " + tok } }); res.overview = { users: ov.body?.users, reports: ov.body?.reports, audit_total: ov.body?.audit_total }; step("owner", "API overview owner", ov.status === 200, JSON.stringify(res.overview));
const fin = await api("/api/v3/reports/" + RID); res.records.qa_report_final = { status: fin.body?.status_label, crosscheck: fin.body?.crosscheck?.label + " " + fin.body?.crosscheck?.score, timeline: fin.body?.timeline?.map((e) => e.to_label + " (" + e.actor_label + ", " + e.created_at + ")") };
step("owner", "Timeline laporan lengkap", (fin.body?.timeline || []).length >= 3, res.records.qa_report_final.timeline?.join(" → "));
await cO.close();

// ---------- final screenshots ----------
const cS = await ctxFor(360, 800); for (const [p, f] of [["/", "v3-mobile-map"], ["/alerts", "v3-mobile-alerts"]]) { const pg = await cS.newPage(); watch(pg, "shot" + p); await pg.goto(B + p, { waitUntil: "load" }); await pg.waitForTimeout(p === "/" ? 6000 : 2500); await pg.screenshot({ path: OUT + "/" + f + ".png" }); await pg.close(); }
await cS.close();
const cD = await ctxFor(1280, 800); const pd = await cD.newPage(); watch(pd, "shot-desk"); await pd.goto(B + "/", { waitUntil: "load" }); await pd.waitForTimeout(6000); await pd.screenshot({ path: OUT + "/v3-desktop-map.png" }); await cD.close();
await b.close();
res.finished_at = new Date().toISOString(); res.duration_s = Math.round((Date.now() - t0) / 1000);
res.passed = res.steps.filter((s) => s.ok).length; res.total = res.steps.length;
fs.writeFileSync(OUT + "/e2e-results.json", JSON.stringify(res, null, 2));
console.log("RESULT", res.passed + "/" + res.total, "console_errors", res.console_errors.length, "network_errors", res.network_errors.length);
console.log(res.console_errors.slice(0, 8).join("\n")); console.log(res.network_errors.slice(0, 8).join("\n"));
