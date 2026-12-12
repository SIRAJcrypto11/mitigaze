"""Agentic AI layer (plans 54-56, 75, 76).

Single point of call for the AI Gateway (SNI Jaga OpenAI-compatible contract):
  POST LLM_API_URL  Authorization: Bearer LLM_API_KEY  {"model": LLM_MODEL, "messages": [...]}  -> choices[0].message.content
Privacy: only aggregated kelurahan telemetry is ever sent (no email, phone, user_id, precise coordinates, photos).
Resilience: when LLM_ENABLED=0 or the gateway fails, a domain-grounded deterministic engine returns the SAME schema
(mode="deterministic_fallback"); the pipeline is never blocked.
"""
import hashlib
import json
import os
import re
import time
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from .. import db
from ..geo import level_for_score
from ..resilience import breaker, request_json
from ..security import Principal, require

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])
LEVEL_NUM = {"normal": 0, "waspada": 1, "siaga": 2, "bahaya": 3}
LEVEL_LABEL = {"normal": "Normal", "waspada": "Waspada", "siaga": "Siaga", "bahaya": "Bahaya"}
WEIGHTS = {"bmkg_rain": 0.35, "sar_flood_area": 0.30, "citizen_reports": 0.20, "history": 0.15}
FACTOR_LABEL = {"bmkg_rain": "Hujan BMKG", "sar_flood_area": "Genangan Sentinel-1", "citizen_reports": "Laporan warga", "history": "Riwayat banjir"}
SOURCES = ["BMKG", "Sentinel-1 (ESA/Copernicus)", "Laporan komunitas"]
_cache: dict[str, tuple[float, dict]] = {}
_stats = {"calls": 0, "gateway_ok": 0, "gateway_fail": 0, "fallback": 0, "last_latency_ms": None, "last_error": None, "last_call_at": None}

# ---------- config ----------

def cfg() -> dict:
    return {"enabled": os.getenv("LLM_ENABLED", "0").strip() in ("1", "true", "yes"),
            "url": os.getenv("LLM_API_URL", "").strip(), "key": os.getenv("LLM_API_KEY", "").strip(),
            "model": os.getenv("LLM_MODEL", "local").strip() or "local",
            "timeout": float(os.getenv("LLM_TIMEOUT_S", "12"))}


def gateway_br():
    b = breaker("ai_gateway")
    b.threshold, b.cooldown = 3, 120
    return b

# ---------- privacy ----------
PII_KEYS = {"email", "phone", "phone_number", "whatsapp", "user_id", "userid", "verified_by", "created_by", "actor_id", "lat", "lon",
            "latitude", "longitude", "geom", "geometry", "coordinates", "address", "photo_url", "token", "name", "display_name", "ip"}
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE = re.compile(r"(?:\+?62|0)8\d[\d\s-]{6,13}\d")
_COORD = re.compile(r"-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}")
_UUID = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I)


def scrub_text(s: str) -> str:
    s = _EMAIL.sub("[email]", s)
    s = _COORD.sub("[lokasi]", s)
    s = _PHONE.sub("[telepon]", s)
    return _UUID.sub("[id]", s)


def sanitize(obj):
    """Recursively drop PII keys and scrub PII patterns from strings before anything leaves the box."""
    if isinstance(obj, dict):
        return {k: sanitize(v) for k, v in obj.items() if k.lower() not in PII_KEYS}
    if isinstance(obj, (list, tuple)):
        return [sanitize(v) for v in obj]
    if isinstance(obj, str):
        return scrub_text(obj)
    return obj


def clean_output_text(s, limit: int) -> str:
    s = re.sub(r"<[^>]*>", "", str(s or ""))  # never render model HTML (plan 76)
    s = scrub_text(re.sub(r"\s+", " ", s)).strip()
    return s[:limit].rstrip()

# ---------- telemetry (aggregates only) ----------

async def telemetry(adm4: str, risk: dict | None = None) -> dict:
    from . import risk_engine
    from .bmkg import rain_score
    k = await db.fetchrow("SELECT adm4, kelurahan, kecamatan, kotkab, provinsi FROM administrative_boundaries WHERE adm4=$1", adm4)
    if not k:
        raise HTTPException(404, "Kelurahan tidak ditemukan")
    risk = risk or await risk_engine.compute(adm4, persist=False, with_ai=False)
    wf = await db.fetch("""SELECT forecast_at, weather_desc, rain_mm FROM weather_forecasts WHERE adm4=$1
                           AND forecast_at BETWEEN now() - interval '1 hour' AND now() + interval '9 hours' ORDER BY forecast_at""", adm4)
    now = datetime.now(timezone.utc)
    rain = [{"in_h": max(0, round((r["forecast_at"] - now).total_seconds() / 3600, 1)), "desc": r["weather_desc"], "rain_mm": r["rain_mm"],
             "score": round(rain_score(r["weather_desc"], r["rain_mm"]), 2)} for r in wf]
    sar = await db.fetchrow("""SELECT f.area_km2, f.confidence, EXTRACT(EPOCH FROM now() - COALESCE(f.acquired_at, f.created_at))/3600 age_h
                               FROM flood_polygons f JOIN administrative_boundaries a ON a.adm4=$1
                               WHERE f.is_active AND (f.acquired_at > now() - interval '72 hours' OR f.created_at > now() - interval '72 hours')
                               AND COALESCE(f.metadata->>'seed','') <> 'history' AND ST_Intersects(f.geom, a.geom)
                               ORDER BY f.created_at DESC LIMIT 1""", adm4)
    rep = await db.fetchrow("""SELECT count(*) FILTER (WHERE status='pending') pending, count(*) FILTER (WHERE status='verified') verified
                               FROM reports WHERE kelurahan_code=$1 AND created_at > now() - interval '6 hours'""", adm4)
    return {"kelurahan": k["kelurahan"], "kecamatan": k["kecamatan"], "kota": k["kotkab"], "adm4": adm4,
            "risk": {"score": risk["score"], "level": risk["level"], "delta_3h": risk.get("delta_3h"), "components": {x: risk["components"][x] for x in WEIGHTS}},
            "rain_forecast": rain[:8],
            "sar": ({"area_km2": round(float(sar["area_km2"] or 0), 3), "confidence": round(float(sar["confidence"] or 0), 2), "age_h": round(float(sar["age_h"]), 1)} if sar else None),
            "reports_6h": {"pending": rep["pending"], "verified": rep["verified"]},
            "flood_days_12m": risk["components"].get("raw", {}).get("flood_days_12m", 0)}

# ---------- deterministic engine (same schema as gateway) ----------
ACTIONS = {
    "normal": ["Pantau status wilayah tiap pagi", "Bersihkan saluran air di sekitar rumah", "Simpan nomor darurat BPBD"],
    "waspada": ["Siapkan dokumen penting dalam tas kedap air", "Isi daya ponsel dan power bank", "Pindahkan barang berharga ke tempat tinggi"],
    "siaga": ["Siapkan tas siaga: dokumen, obat, air minum", "Cek rute ke titik evakuasi terdekat", "Bantu lansia dan anak bersiap lebih dulu", "Matikan listrik jika air masuk rumah"],
    "bahaya": ["Evakuasi sekarang ke titik terdekat", "Matikan listrik dan gas", "Hindari berjalan di arus air", "Kabari keluarga: tekan Saya Aman"],
}


def _trajectory(t: dict) -> list[dict]:
    c = t["risk"]["components"]
    by_h = {}
    for r in t["rain_forecast"]:
        h = int(min(6, max(1, round(r["in_h"] or 1))))
        by_h[h] = max(by_h.get(h, 0), r["score"])
    out, rain_prev, sar = [], c["bmkg_rain"], c["sar_flood_area"]
    for h in range(1, 7):
        rain_h = by_h.get(h, rain_prev * 0.85)  # forecast if known, else gentle decay
        sar = min(1.0, sar * (1 + 0.12 * rain_h) if rain_h >= 0.5 else sar * 0.93)  # water keeps rising under heavy rain
        score = round(100 * (WEIGHTS["bmkg_rain"] * rain_h + WEIGHTS["sar_flood_area"] * sar + WEIGHTS["citizen_reports"] * c["citizen_reports"] + WEIGHTS["history"] * c["history"]), 1)
        out.append({"h": h, "score": score, "level": level_for_score(score)})
        rain_prev = rain_h
    return out


def deterministic(t: dict) -> dict:
    r = t["risk"]
    traj = _trajectory(t)
    peak = max(traj, key=lambda x: x["score"])
    now_score, lvl = r["score"], r["level"]
    trend = "naik" if peak["score"] - now_score >= 5 else ("turun" if traj[-1]["score"] - now_score <= -5 else "stabil")
    worst = peak["level"] if LEVEL_NUM[peak["level"]] > LEVEL_NUM[lvl] else lvl
    contrib = sorted(({"key": k, "label": FACTOR_LABEL[k], "weight": w, "value": r["components"][k], "contribution": round(100 * w * r["components"][k], 1)}
                      for k, w in WEIGHTS.items()), key=lambda x: -x["contribution"])
    for f in contrib:
        f["note"] = {"bmkg_rain": "Hujan lebat diprakirakan" if f["value"] >= 0.6 else ("Hujan ringan–sedang" if f["value"] > 0.2 else "Tidak ada hujan berarti"),
                     "sar_flood_area": (f"Genangan {t['sar']['area_km2']} km² terdeteksi" if t.get("sar") else "Tidak ada genangan terdeteksi"),
                     "citizen_reports": f"{t['reports_6h']['verified']} laporan terverifikasi (6 jam)",
                     "history": f"{t['flood_days_12m']} hari banjir dalam 12 bulan"}[f["key"]]
    name = t["kelurahan"]
    if worst in ("siaga", "bahaya") and trend == "naik":
        headline = f"Risiko naik ke {LEVEL_LABEL[peak['level']]} dalam {peak['h']} jam"
    elif lvl == "bahaya":
        headline = "Genangan meluas. Evakuasi sekarang"
    elif lvl == "siaga":
        headline = "Risiko genangan dalam 1–2 jam"
    elif lvl == "waspada" or trend == "naik":
        headline = "Hujan meningkat. Tetap waspada"
    elif trend == "turun" and (r.get("delta_3h") or 0) < 0:
        headline = "Risiko menurun"
    else:
        headline = "Wilayah aman saat ini"
    top = contrib[0]
    summary = f"{name}: skor {now_score}, puncak {peak['score']} di jam ke-{peak['h']}. Faktor utama: {top['label'].lower()}."
    n_sig = sum(1 for f in contrib if f["value"] > 0.15)
    conf = round(min(0.95, 0.45 + 0.1 * n_sig + (0.15 * t["sar"]["confidence"] if t.get("sar") else 0) + (0.05 if t["rain_forecast"] else 0)), 2)
    de = (r.get("delta_3h") is not None and r["delta_3h"] <= -10) or (lvl in ("normal", "waspada") and trend == "turun")
    return {"label": "Rekomendasi AI", "kelurahan": name, "adm4": t["adm4"],
            "risk_level": lvl, "alert_level": LEVEL_NUM[lvl], "projected_level": worst, "projected_alert_level": LEVEL_NUM[worst],
            "confidence": conf, "forecast_hours": peak["h"] if trend == "naik" else 6, "trend": trend,
            "trajectory": traj, "peak": peak, "factors": contrib,
            "headline": headline, "recommendation": ACTIONS[worst][0], "actions": ACTIONS[worst][:4],
            "reasoning_summary": summary,
            "deescalation": {"eligible": bool(de), "message": "Risiko menurun. Tetap pantau update." if de else None},
            "sources": SOURCES, "mode": "deterministic_fallback", "model": "mitigaze-rules-v1",
            "generated_at": datetime.now(timezone.utc).isoformat()}

# ---------- gateway ----------
SYSTEM = ("Kamu adalah analis mitigasi banjir MitiGaze. Jawab HANYA JSON valid tanpa teks lain. "
          "Bahasa Indonesia sehari-hari, pendek, actionable. Jangan menyebut 'sistem', 'algoritma', atau 'model'. "
          'Skema: {"headline": str<=70, "recommendation": str<=90, "actions": [str<=60, 3-4 item], '
          '"reasoning_summary": str<=180, "confidence": 0..1, "forecast_hours": 1..6, "risk_level": "normal|waspada|siaga|bahaya"}')


def _parse_json(text: str) -> dict:
    text = text.strip()
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("no json")
    return json.loads(m.group(0))


async def gateway_json(user_payload: dict, system: str = SYSTEM) -> tuple[dict, float]:
    c = cfg()
    if not (c["enabled"] and c["url"]):
        raise RuntimeError("gateway_disabled")
    body = {"model": c["model"], "temperature": 0.2,
            "messages": [{"role": "system", "content": system},
                         {"role": "user", "content": json.dumps(sanitize(user_payload), ensure_ascii=False, default=str)}]}
    headers = {"Authorization": f"Bearer {c['key']}"} if c["key"] else {}
    t0 = time.perf_counter()
    data = await request_json("POST", c["url"], br=gateway_br(), retries=1, timeout=c["timeout"], json=body, headers=headers)
    content = data["choices"][0]["message"]["content"]
    return _parse_json(content), round((time.perf_counter() - t0) * 1000, 1)


def merge_gateway(base: dict, g: dict, latency: float) -> dict:
    out = dict(base)
    if g.get("headline"):
        out["headline"] = clean_output_text(g["headline"], 70)
    if g.get("recommendation"):
        out["recommendation"] = clean_output_text(g["recommendation"], 90)
    if isinstance(g.get("actions"), list) and g["actions"]:
        out["actions"] = [clean_output_text(a, 60) for a in g["actions"][:4] if str(a).strip()] or base["actions"]
    if g.get("reasoning_summary"):
        out["reasoning_summary"] = clean_output_text(g["reasoning_summary"], 180)
    try:
        out["confidence"] = round(min(0.99, max(0.05, float(g.get("confidence", base["confidence"])))), 2)
        out["forecast_hours"] = int(min(6, max(1, int(g.get("forecast_hours", base["forecast_hours"])))))
    except (TypeError, ValueError):
        pass
    # model may refine wording, never downgrade a deterministic danger signal (human-safety guard)
    gl = g.get("risk_level")
    if gl in LEVEL_NUM and LEVEL_NUM[gl] > LEVEL_NUM[out["projected_level"]]:
        out["projected_level"], out["projected_alert_level"] = gl, LEVEL_NUM[gl]
    out.update(mode="gateway_live", model=cfg()["model"], latency_ms=latency)
    return out


def _digest(t: dict) -> str:
    return hashlib.sha256(json.dumps(t, sort_keys=True, default=str).encode()).hexdigest()[:16]


async def brief(adm4: str, risk: dict | None = None, persist: bool = False, use_cache: bool = True) -> dict:
    t = await telemetry(adm4, risk)
    dg = _digest(t)
    hit = _cache.get(adm4)
    if use_cache and hit and hit[1].get("_digest") == dg and time.time() - hit[0] < 300:
        return {k: v for k, v in hit[1].items() if k != "_digest"}
    out = deterministic(t)
    _stats["calls"] += 1
    _stats["last_call_at"] = time.time()
    if cfg()["enabled"]:
        try:
            g, ms = await gateway_json({"task": "flood_brief", "telemetry": t, "baseline": {k: out[k] for k in ("risk_level", "projected_level", "trend", "peak", "headline", "actions")}})
            out = merge_gateway(out, g, ms)
            _stats["gateway_ok"] += 1
            _stats["last_latency_ms"] = ms
        except Exception as e:  # never block the pipeline (plan 56)
            _stats["gateway_fail"] += 1
            _stats["last_error"] = type(e).__name__
            out["fallback_reason"] = "gateway_unavailable" if str(e) != "gateway_disabled" else "gateway_disabled"
    else:
        out["fallback_reason"] = "gateway_disabled"
    if out["mode"] == "deterministic_fallback":
        _stats["fallback"] += 1
    ov = await db.fetchrow("SELECT output, created_at FROM ai_insights WHERE kind='override' AND kelurahan_code=$1 AND created_at > now() - interval '6 hours' ORDER BY created_at DESC LIMIT 1", adm4)
    if ov:
        out["human_override"] = {**ov["output"], "at": ov["created_at"].isoformat()}
    _cache[adm4] = (time.time(), {**out, "_digest": dg})
    if persist:
        await db.execute("INSERT INTO ai_insights(kind, kelurahan_code, mode, model, output, input_digest, latency_ms) VALUES ('brief',$1,$2,$3,$4,$5,$6)",
                         adm4, out["mode"], out["model"], out, dg, out.get("latency_ms"))
    return out


def compact(b: dict) -> dict:
    """Small embed for risk/alert responses (no UI waterfalls)."""
    return {k: b.get(k) for k in ("label", "headline", "recommendation", "actions", "confidence", "forecast_hours", "trend", "projected_level",
                                  "projected_alert_level", "peak", "trajectory", "factors", "reasoning_summary", "deescalation", "mode", "model", "generated_at", "human_override")}

# ---------- report verification assistant (plan 72) ----------

async def assess_report(report_id) -> dict:
    r = await db.fetchrow("""SELECT r.id, r.type, r.description, r.photo_url IS NOT NULL has_photo, r.kelurahan_code, r.verified_by_satellite,
                                    r.created_at, (SELECT count(*) FROM reports o WHERE o.id <> r.id AND o.created_at > r.created_at - interval '3 hours'
                                       AND ST_DWithin(o.geom::geography, r.geom::geography, 400)) nearby,
                                    (SELECT ST_Distance(a.centroid::geography, r.geom::geography) FROM administrative_boundaries a WHERE a.adm4=r.kelurahan_code) dist_m
                             FROM reports r WHERE r.id=$1""", report_id)
    if not r:
        raise HTTPException(404, "Laporan tidak ditemukan")
    rain = 0.0
    if r["kelurahan_code"]:
        from .bmkg import rain_score
        wf = await db.fetch("""SELECT weather_desc, rain_mm FROM weather_forecasts WHERE adm4=$1
                               AND forecast_at BETWEEN now() - interval '6 hours' AND now() + interval '3 hours'""", r["kelurahan_code"])
        rain = max([rain_score(x["weather_desc"], x["rain_mm"]) for x in wf] or [0.0])
    desc = (r["description"] or "").lower()
    water_words = any(w in desc for w in ("air", "banjir", "genang", "lutut", "pinggang", "dada", "cm", "meter", "arus", "rob"))
    flood_type = r["type"] in ("banjir", "genangan")
    checks = [
        {"key": "satellite", "label": "Cocok dengan citra Sentinel-1", "ok": bool(r["verified_by_satellite"])},
        {"key": "weather", "label": "Didukung hujan BMKG", "ok": rain >= 0.4 or not flood_type},
        {"key": "location", "label": "Lokasi masuk akal", "ok": r["dist_m"] is not None and float(r["dist_m"]) < 5000},
        {"key": "corroboration", "label": "Ada laporan serupa di dekatnya", "ok": int(r["nearby"]) >= 1},
        {"key": "detail", "label": "Deskripsi jelas", "ok": (water_words or not flood_type) and len(desc) >= 12},
    ]
    w = {"satellite": 0.45, "weather": 0.15, "location": 0.15, "corroboration": 0.15, "detail": 0.10}
    score = round(sum(w[c["key"]] for c in checks if c["ok"]), 2)
    verdict = "kuat" if score >= 0.6 else ("perlu_tinjau" if score >= 0.3 else "meragukan")
    out = {"label": "Rekomendasi AI", "verdict": verdict, "score": score, "checks": checks,
           "summary": {"kuat": "Laporan kuat. Layak tampil di peta.", "perlu_tinjau": "Perlu tinjauan relawan.", "meragukan": "Meragukan. Hanya terlihat petugas."}[verdict],
           "duplicate_nearby": int(r["nearby"]), "mode": "deterministic_fallback", "model": "mitigaze-rules-v1",
           "generated_at": datetime.now(timezone.utc).isoformat()}
    if cfg()["enabled"] and r["description"]:
        try:
            g, ms = await gateway_json({"task": "report_triage", "type": r["type"], "description": r["description"][:300], "checks": checks},
                                       system='Nilai laporan banjir warga. Jawab HANYA JSON: {"summary": str<=80, "verdict": "kuat|perlu_tinjau|meragukan"}. Bahasa Indonesia singkat.')
            if g.get("summary"):
                out["summary"] = clean_output_text(g["summary"], 80)
            if g.get("verdict") in ("kuat", "perlu_tinjau", "meragukan") and not r["verified_by_satellite"]:
                out["verdict"] = g["verdict"]
            out.update(mode="gateway_live", model=cfg()["model"], latency_ms=ms)
        except Exception as e:
            out["fallback_reason"] = type(e).__name__
    await db.execute("UPDATE reports SET ai_assessment=$2, public_visible = (verified_by_satellite OR $3 <> 'meragukan') WHERE id=$1", report_id, out, out["verdict"])
    return out

# ---------- daily insight (plan 55 use case 4) ----------

async def daily_insight() -> dict:
    top = await db.fetch("""SELECT DISTINCT ON (r.kelurahan_code) r.kelurahan_code adm4, a.kelurahan, a.kotkab kota, r.score, r.level, r.computed_at
                            FROM risk_scores r JOIN administrative_boundaries a ON a.adm4=r.kelurahan_code
                            WHERE r.computed_at > now() - interval '24 hours' ORDER BY r.kelurahan_code, r.computed_at DESC""")
    top = sorted((dict(x) for x in top), key=lambda x: -x["score"])[:5]
    hi = [t for t in top if t["level"] in ("siaga", "bahaya")]
    headline = (f"{len(hi)} wilayah Siaga/Bahaya hari ini" if hi else "Tidak ada wilayah Siaga hari ini")
    focus = [f"Pantau {t['kelurahan']} ({t['kota']}) · skor {t['score']}" for t in top[:3]] or ["Lanjutkan pemantauan rutin hotspot"]
    return {"label": "Rekomendasi AI", "headline": headline, "focus": focus, "top_areas": top, "mode": "gateway_live" if cfg()["enabled"] and gateway_br().state == "closed" and _stats["gateway_ok"] else "deterministic_fallback",
            "generated_at": datetime.now(timezone.utc).isoformat()}

# ---------- endpoints ----------

def status() -> dict:
    c = cfg()
    b = gateway_br().snapshot()
    mode = "gateway_live" if c["enabled"] and c["url"] and b["state"] != "open" else "deterministic_fallback"
    return {"enabled": c["enabled"], "configured": bool(c["url"]), "model": c["model"] if c["enabled"] else "mitigaze-rules-v1",
            "mode": mode, "label": "AI Gateway" if mode == "gateway_live" else "Mode Resilien", "breaker": b,
            "stats": dict(_stats), "privacy": "Hanya data agregat kelurahan dikirim. Tanpa data pribadi."}


@router.get("/status")
async def get_status():
    return status()


@router.get("/brief/{adm4}")
async def get_brief(adm4: str):
    return await brief(adm4)


class AnalyzeIn(BaseModel):
    adm4: str = Field(max_length=20)


@router.post("/analyze")
async def analyze(body: AnalyzeIn):
    return await brief(body.adm4, persist=True, use_cache=False)


@router.get("/insight/daily")
async def get_daily():
    return await daily_insight()


@router.get("/report/{report_id}")
async def get_report_assessment(report_id: str, p: Principal = Depends(require("volunteer"))):
    return await assess_report(report_id)


class OverrideIn(BaseModel):
    adm4: str = Field(max_length=20)
    risk_level: Literal["normal", "waspada", "siaga", "bahaya"]
    note: str = Field(max_length=200)


@router.post("/override", status_code=201)
async def override(body: OverrideIn, p: Principal = Depends(require("official"))):
    out = {"risk_level": body.risk_level, "note": clean_output_text(body.note, 200), "by_role": p.role}
    await db.execute("INSERT INTO ai_insights(kind, kelurahan_code, mode, model, output, created_by) VALUES ('override',$1,'human','human',$2,$3)", body.adm4, out, p.user_id)
    await db.execute("INSERT INTO audit_log(actor_id, actor_role, action, target, details) VALUES ($1,$2,'ai.override',$3,$4)", p.user_id, p.role, body.adm4, out)
    _cache.pop(body.adm4, None)
    return {"ok": True, **out}
