"""risk-engine: deterministic, auditable fusion score (plan 21) + prediction + history (plans 14, 34)."""
from fastapi import APIRouter, HTTPException
from .. import db
from ..geo import level_for_score
from .bmkg import rain_score

router = APIRouter(prefix="/api/v1/risk", tags=["risk"])
WEIGHTS = {"bmkg_rain": 0.35, "sar_flood_area": 0.30, "citizen_reports": 0.20, "history": 0.15}


async def components(adm4: str) -> dict:
    k = await db.fetchrow("SELECT adm4 FROM administrative_boundaries WHERE adm4=$1", adm4)
    if not k:
        raise HTTPException(404, "Kelurahan tidak ditemukan")
    wf = await db.fetch("""SELECT weather_desc, rain_mm FROM weather_forecasts WHERE adm4=$1
                           AND forecast_at BETWEEN now() - interval '3 hours' AND now() + interval '9 hours'""", adm4)
    rain = max([rain_score(r["weather_desc"], r["rain_mm"]) for r in wf] or [0.0])
    sar = await db.fetchrow(
        """SELECT COALESCE(SUM(ST_Area(ST_Intersection(f.geom, a.geom)::geography))/1e6,0) area, COALESCE(AVG(f.confidence),0) conf
           FROM flood_polygons f JOIN administrative_boundaries a ON a.adm4=$1
           WHERE f.is_active AND (f.acquired_at > now() - interval '72 hours' OR f.created_at > now() - interval '72 hours') AND COALESCE(f.metadata->>'seed','') <> 'history' AND ST_Intersects(f.geom, a.geom)""", adm4)
    sar_area = float(sar["area"])
    sar_norm = min(1.0, sar_area / 0.6) * (0.5 + 0.5 * float(sar["conf"])) if sar_area > 0 else 0.0
    rep = await db.fetchval(
        """SELECT count(*) FROM reports r JOIN administrative_boundaries a ON a.adm4=$1
           WHERE r.status='verified' AND r.created_at > now() - interval '6 hours'
           AND ST_DWithin(r.geom::geography, a.centroid::geography, 2000)""", adm4)
    hist = await db.fetchval(
        """SELECT count(DISTINCT date_trunc('day', f.acquired_at)) FROM flood_polygons f JOIN administrative_boundaries a ON a.adm4=$1
           WHERE f.acquired_at > now() - interval '12 months' AND f.acquired_at < now() - interval '72 hours' AND ST_Intersects(f.geom, a.geom)""", adm4)
    return {"bmkg_rain": round(rain, 3), "sar_flood_area": round(sar_norm, 3), "citizen_reports": round(min(1.0, rep / 5), 3),
            "history": round(min(1.0, hist / 6), 3),
            "raw": {"rain_forecast_points": len(wf), "sar_area_km2": round(sar_area, 3), "verified_reports_6h": rep, "flood_days_12m": hist}}


def score_of(c: dict) -> float:
    return round(100 * sum(WEIGHTS[k] * c[k] for k in WEIGHTS), 1)


async def compute(adm4: str, persist: bool = True) -> dict:
    c = await components(adm4)
    score = score_of(c)
    level = level_for_score(score)
    prev = await db.fetchrow("""SELECT score FROM risk_scores WHERE kelurahan_code=$1 AND computed_at >= now() - interval '3 hours'
                                ORDER BY computed_at ASC LIMIT 1""", adm4)
    delta = round(score - prev["score"], 1) if prev else None
    prediction = "air naik dalam 1–3 jam" if (delta is not None and delta > 20 and c["bmkg_rain"] >= 0.6) else None
    if persist:
        await db.execute("INSERT INTO risk_scores(kelurahan_code, score, level, components, prediction) VALUES ($1,$2,$3,$4,$5)",
                         adm4, score, level, c, prediction)
    return {"adm4": adm4, "score": score, "level": level, "components": c, "weights": WEIGHTS,
            "delta_3h": delta, "prediction": prediction}


@router.get("/{adm4}")
async def get_risk(adm4: str):
    return await compute(adm4)


@router.get("/{adm4}/history")
async def history(adm4: str, limit: int = 100):
    rows = await db.fetch("SELECT score, level, components, prediction, computed_at FROM risk_scores WHERE kelurahan_code=$1 ORDER BY computed_at DESC LIMIT $2", adm4, min(limit, 500))
    floods = await db.fetch("""SELECT f.id, f.acquired_at, f.area_km2, f.confidence FROM flood_polygons f JOIN administrative_boundaries a ON a.adm4=$1
                               WHERE ST_Intersects(f.geom, a.geom) ORDER BY f.acquired_at DESC LIMIT 50""", adm4)
    return {"adm4": adm4, "scores": [dict(r) for r in rows], "flood_events": [dict(r) for r in floods]}
