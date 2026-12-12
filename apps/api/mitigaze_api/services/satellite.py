"""satellite-service: live Copernicus CDSE STAC search + on-demand processing (plans 13, 43)."""
import time
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from .. import db
from ..config import get_settings
from ..resilience import breaker, request_json
from ..security import Principal, current_principal, require
from . import flood_processor, risk_engine, reports, alerts

router = APIRouter(prefix="/api/v1/satellite", tags=["satellite"])
INDONESIA_BBOX = [94.9, -11.1, 141.1, 6.1]


async def stac_search(bbox, days: int = 12, limit: int = 10):
    s = get_settings()
    end = datetime.now(timezone.utc)
    body = {"collections": ["sentinel-1-grd"], "bbox": bbox, "limit": limit,
            "datetime": f"{(end - timedelta(days=days)).strftime('%Y-%m-%dT%H:%M:%SZ')}/{end.strftime('%Y-%m-%dT%H:%M:%SZ')}",
            "sortby": [{"field": "properties.datetime", "direction": "desc"}]}
    try:
        data = await request_json("POST", f"{s.cdse_stac_url}/search", br=breaker("cdse_stac"), json=body, timeout=25)
    except Exception:
        body.pop("sortby")
        data = await request_json("POST", f"{s.cdse_stac_url}/search", br=breaker("cdse_stac"), json=body, timeout=25, retries=0)
    scenes = []
    for ft in data.get("features", []):
        p = ft.get("properties", {})
        sc = {"id": ft["id"], "collection": ft.get("collection"), "acquired_at": p.get("datetime"),
              "orbit_direction": p.get("sat:orbit_state"), "polarization": ",".join(p.get("sar:polarizations", []) or []),
              "instrument_mode": p.get("sar:instrument_mode"), "platform": p.get("platform"),
              "geometry": ft.get("geometry")}
        scenes.append(sc)
        await db.execute(
            """INSERT INTO satellite_scenes(id, collection, acquired_at, orbit_direction, polarization, footprint, properties)
               VALUES ($1,$2,$3::timestamptz,$4,$5, ST_SetSRID(ST_GeomFromGeoJSON($6),4326), $7)
               ON CONFLICT (id) DO UPDATE SET fetched_at = now()""",
            sc["id"], sc["collection"], datetime.fromisoformat(sc["acquired_at"].replace("Z", "+00:00")) if sc["acquired_at"] else None,
            sc["orbit_direction"], sc["polarization"], _json(ft.get("geometry")), p)
    return scenes


def _json(g):
    import json
    return json.dumps(g) if g else None


async def latest_scene_for(bbox):
    try:
        scenes = await stac_search(bbox, days=14, limit=5)
        if scenes:
            return scenes[0], "live"
    except Exception:
        pass
    row = await db.fetchrow("SELECT id, acquired_at, orbit_direction, polarization FROM satellite_scenes ORDER BY acquired_at DESC NULLS LAST LIMIT 1")
    if row:
        return {"id": row["id"], "acquired_at": row["acquired_at"].isoformat() if row["acquired_at"] else None,
                "orbit_direction": row["orbit_direction"], "polarization": row["polarization"]}, "cached"
    return {"id": f"S1A_IW_GRDH_DEMO_{int(time.time())}", "acquired_at": datetime.now(timezone.utc).isoformat()}, "fallback"


async def store_polygon(result, scene, kelurahan_code=None, metadata=None):
    acq = scene.get("acquired_at")
    acq_dt = datetime.fromisoformat(acq.replace("Z", "+00:00")) if isinstance(acq, str) else (acq or datetime.now(timezone.utc))
    return await db.fetchrow(
        """INSERT INTO flood_polygons(geom, scene_id, acquired_at, area_km2, confidence, method, kelurahan_code, metadata)
           SELECT g, $2, $3, ST_Area(g::geography)/1e6, $4, $5, $6, $7
           FROM (SELECT ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($1),4326))) AS g) x
           RETURNING id, area_km2, confidence""",
        _json(result["geometry"]), scene["id"], acq_dt, result["confidence"], result["method"], kelurahan_code,
        metadata or {"otsu_threshold_db": result["otsu_threshold_db"], "separation_db": result["separation_db"]})


async def process_aoi(adm4: str, severity: float, scene=None, scene_source="live", emit=True):
    """Full event chain: scene -> SAR pipeline -> PostGIS polygon -> flood.polygon.created -> verify/risk/alert."""
    t0 = time.perf_counter()
    k = await db.fetchrow("SELECT adm4, kelurahan, ST_X(centroid) lon, ST_Y(centroid) lat FROM administrative_boundaries WHERE adm4=$1", adm4)
    if not k:
        raise HTTPException(404, "Kelurahan tidak ditemukan")
    d = 0.02
    bbox = (k["lon"] - d, k["lat"] - d, k["lon"] + d, k["lat"] + d)
    if scene is None:
        scene, scene_source = await latest_scene_for(list(bbox))
    t_scene = time.perf_counter()
    res = flood_processor.run_pipeline(scene["id"], bbox, severity)
    if not res:
        return {"status": "no_flood_detected", "scene": scene}
    poly = await store_polygon(res, scene, adm4)
    t_poly = time.perf_counter()
    out = {"status": "flood_detected", "polygon_id": str(poly["id"]), "area_km2": round(poly["area_km2"], 3),
           "confidence": poly["confidence"], "scene": {k2: scene.get(k2) for k2 in ("id", "acquired_at", "orbit_direction", "polarization")},
           "scene_source": scene_source, "kelurahan": k["kelurahan"], "adm4": adm4}
    if emit:
        out["event"] = await on_flood_polygon_created(str(poly["id"]))
    out["timings_ms"] = {"stac": round((t_scene - t0) * 1000), "processing_and_store": round((t_poly - t_scene) * 1000),
                         "total": round((time.perf_counter() - t0) * 1000)}
    return out


async def on_flood_polygon_created(polygon_id: str):
    """Event handler: silent verification -> risk engine -> auto alert for affected kelurahan."""
    verified = await reports.silent_verify_for_polygon(polygon_id)
    affected = await db.fetch(
        """SELECT DISTINCT a.adm4 FROM administrative_boundaries a JOIN flood_polygons f ON ST_Intersects(a.geom, f.geom)
           WHERE f.id = $1""", polygon_id)
    risks, alerts_out = [], []
    for r in affected:
        rs = await risk_engine.compute(r["adm4"])
        risks.append(rs)
        if get_settings().auto_alert_enabled and rs["level"] in ("siaga", "bahaya"):
            a = await alerts.auto_alert_from_risk(r["adm4"], rs, polygon_id)
            if a:
                alerts_out.append(a)
    return {"type": "flood.polygon.created", "silent_verified_reports": verified, "risk": risks, "alerts": alerts_out}


@router.get("/scenes")
async def list_scenes(bbox: str | None = None, days: int = 7, live: bool = True):
    from ..geo import parse_bbox
    b = list(parse_bbox(bbox) or INDONESIA_BBOX)
    if live:
        try:
            scenes = await stac_search(b, days=min(days, 30), limit=20)
            return {"source": "cdse-stac-live", "count": len(scenes), "scenes": scenes,
                    "attribution": "Contains modified Copernicus Sentinel data (ESA/Copernicus)"}
        except Exception as e:
            err = type(e).__name__
    else:
        err = None
    rows = await db.fetch("SELECT id, acquired_at, orbit_direction, polarization FROM satellite_scenes ORDER BY acquired_at DESC NULLS LAST LIMIT 20")
    return {"source": "cache", "delayed": True, "notice": "Data satelit tertunda", "error": err, "count": len(rows),
            "scenes": [dict(r) for r in rows]}


class TriggerIn(BaseModel):
    adm4: str | None = None
    hotspot: str | None = "jakarta"
    severity: float = 0.75
    simulate_heavy_rain: bool = True


HOTSPOTS = {"jakarta": "31.75.03.1001", "bekasi": "32.75.01.1001", "bengkulu": "17.71.03.1001", "semarang": "33.74.02.1001"}


@router.post("/trigger-demo-scene")
async def trigger_demo_scene(body: TriggerIn, p: Principal = Depends(current_principal)):
    """EKRAF demo (plan 20): latest real Sentinel-1 scene over hotspot -> flood polygon -> verify -> risk -> alert."""
    adm4 = body.adm4 or HOTSPOTS.get((body.hotspot or "").lower())
    if not adm4:
        raise HTTPException(422, f"hotspot tidak dikenal; pilih {list(HOTSPOTS)} atau kirim adm4")
    if body.simulate_heavy_rain:
        # Demo scenario input, clearly labelled source='demo-scenario' (real BMKG rows use source='bmkg').
        await db.execute("""INSERT INTO weather_forecasts(adm4, forecast_at, weather_desc, rain_mm, geom, source)
                            SELECT $1, date_trunc('hour', now()) + interval '1 hour', 'Hujan Lebat (skenario demo)', 25,
                                   centroid, 'demo-scenario' FROM administrative_boundaries WHERE adm4=$1
                            ON CONFLICT (adm4, forecast_at) DO UPDATE SET weather_desc=EXCLUDED.weather_desc, rain_mm=EXCLUDED.rain_mm, source='demo-scenario'""", adm4)
    out = await process_aoi(adm4, max(0.1, min(body.severity, 1.0)))
    out["scenario_inputs"] = {"simulate_heavy_rain": body.simulate_heavy_rain}
    return out


@router.post("/process", dependencies=[Depends(require("official"))])
async def process_on_demand(body: TriggerIn):
    return await trigger_demo_scene(body)
