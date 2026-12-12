"""bmkg-service: live BMKG weather, earthquakes, nowcast with cache + circuit breaker (plans 12, 31)."""
import asyncio
import logging
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from .. import db
from ..config import get_settings
from ..resilience import swr_json

router = APIRouter(prefix="/api/v1/bmkg", tags=["bmkg"])
log = logging.getLogger("mitigaze.bmkg")
ATTR = "Data: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)"
RAIN_SCORE = {"hujan petir": 0.9, "hujan lebat": 1.0, "hujan sedang": 0.6, "hujan ringan": 0.3, "hujan lokal": 0.25,
              "udara kabur": 0.0, "berawan": 0.05, "cerah": 0.0}


def rain_score(desc: str | None, mm: float | None) -> float:
    d = (desc or "").lower()
    s = max([v for k, v in RAIN_SCORE.items() if k in d] or [0.0])
    return round(max(s, min((mm or 0) / 20.0, 1.0)), 3)


def normalize_quake(g: dict) -> dict:
    lat, lon = [float(x) for x in g["Coordinates"].split(",")]
    return {"event_id": g.get("DateTime") or f"{g.get('Tanggal')} {g.get('Jam')}", "magnitude": float(g["Magnitude"]),
            "depth_km": float(str(g.get("Kedalaman", "0")).split()[0] or 0), "lat": lat, "lon": lon,
            "location": g.get("Wilayah"), "felt": g.get("Dirasakan"), "tsunami_potential": g.get("Potensi"),
            "occurred_at": g.get("DateTime"), "shakemap": g.get("Shakemap")}


async def store_quakes(quakes):
    new = []
    for q in quakes:
        row = await db.fetchrow(
            """INSERT INTO bmkg_events(event_id, type, magnitude, data, geom, occurred_at)
               VALUES ($1,'earthquake',$2,$3, ST_SetSRID(ST_MakePoint($4,$5),4326), $6::timestamptz)
               ON CONFLICT (event_id) DO NOTHING RETURNING id""",
            q["event_id"], q["magnitude"], q, q["lon"], q["lat"],
            datetime.fromisoformat(q["occurred_at"]) if q.get("occurred_at") else None)
        if row:
            new.append(q)
    return new


async def earthquakes(feed: str = "autogempa"):
    if feed not in ("autogempa", "gempaterkini", "gempadirasakan"):
        raise HTTPException(422, "feed tidak dikenal")
    s = get_settings()
    data, meta = await swr_json(f"bmkg:{feed}", f"{s.bmkg_tews_base}/{feed}.json", br_name="bmkg_tews", fresh_ttl=90)
    g = data["Infogempa"]["gempa"]
    items = [g] if isinstance(g, dict) else g
    quakes = [normalize_quake(x) for x in items]
    new = await store_quakes(quakes)
    return quakes, meta, new


async def weather(adm4: str):
    s = get_settings()
    data, meta = await swr_json(f"bmkg:cuaca:{adm4}", f"{s.bmkg_weather_url}?adm4={adm4}", br_name="bmkg_weather", fresh_ttl=1800)
    lok = data.get("lokasi") or data["data"][0]["lokasi"]
    rows = []
    for block in data["data"][0].get("cuaca", []):
        for c in block:
            rows.append({"forecast_at": c.get("utc_datetime") or c.get("local_datetime"), "local_datetime": c.get("local_datetime"),
                         "temp": c.get("t"), "humidity": c.get("hu"), "weather_desc": c.get("weather_desc"),
                         "rain_mm": c.get("tp"), "wind_kmh": c.get("ws"), "cloud_pct": c.get("tcc")})
    for r in rows:
        try:
            ts = datetime.fromisoformat(str(r["forecast_at"]).replace(" ", "T")).replace(tzinfo=timezone.utc)
        except Exception:
            continue
        await db.execute(
            """INSERT INTO weather_forecasts(adm4, forecast_at, temp, humidity, weather_desc, rain_mm, geom)
               VALUES ($1,$2,$3,$4,$5,$6, ST_SetSRID(ST_MakePoint($7,$8),4326))
               ON CONFLICT (adm4, forecast_at) DO UPDATE SET temp=EXCLUDED.temp, humidity=EXCLUDED.humidity,
               weather_desc=EXCLUDED.weather_desc, rain_mm=EXCLUDED.rain_mm, fetched_at=now()""",
            adm4, ts, _f(r["temp"]), _f(r["humidity"]), r["weather_desc"], _f(r["rain_mm"]), float(lok["lon"]), float(lok["lat"]))
    return {"lokasi": lok, "forecasts": rows}, meta


def _f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


async def nowcast():
    s = get_settings()
    data, meta = await swr_json("bmkg:nowcast", s.bmkg_nowcast_url, br_name="bmkg_nowcast", fresh_ttl=180)
    items = data.get("data", data) if isinstance(data, dict) else data
    if isinstance(items, dict):
        items = items.get("warnings") or items.get("items") or [items]
    return items if isinstance(items, list) else [], meta


@router.get("/earthquakes")
async def get_earthquakes(feed: str = "autogempa"):
    try:
        quakes, meta, _ = await earthquakes(feed)
    except Exception:
        rows = await db.fetch("SELECT data FROM bmkg_events WHERE type='earthquake' ORDER BY occurred_at DESC NULLS LAST LIMIT 15")
        if not rows:
            raise HTTPException(503, "BMKG tidak tersedia dan belum ada cache")
        return {"attribution": ATTR, "delayed": True, "notice": "Data BMKG tertunda", "items": [r["data"] for r in rows]}
    return {"attribution": ATTR, **meta, "items": quakes}


@router.get("/weather/{adm4}")
async def get_weather(adm4: str):
    try:
        w, meta = await weather(adm4)
    except Exception:
        rows = await db.fetch("SELECT forecast_at, temp, humidity, weather_desc, rain_mm FROM weather_forecasts WHERE adm4=$1 AND forecast_at > now() - interval '6 hours' ORDER BY forecast_at", adm4)
        if not rows:
            raise HTTPException(503, "Prakiraan BMKG tidak tersedia")
        return {"attribution": ATTR, "delayed": True, "notice": "Data BMKG tertunda", "forecasts": [dict(r) for r in rows]}
    return {"attribution": ATTR, **meta, **w}


@router.get("/nowcast")
async def get_nowcast():
    try:
        items, meta = await nowcast()
        return {"attribution": ATTR, **meta, "items": items[:100]}
    except Exception as e:
        return {"attribution": ATTR, "delayed": True, "notice": "Peringatan dini BMKG tertunda", "items": [], "error": type(e).__name__}


async def poller(stop: asyncio.Event):
    """Background polling: quakes ~90 s, weather for hotspot/opted-in kelurahan ~45 min (rate-limit aware)."""
    from . import alerts
    tick = 0
    while not stop.is_set():
        try:
            _, _, new = await earthquakes("autogempa")
            _, _, new2 = await earthquakes("gempaterkini")
            for q in new + new2:
                if q["magnitude"] >= 5.0 and get_settings().auto_alert_enabled:
                    await alerts.auto_alert_from_quake(q)
            if tick % 30 == 0:
                codes = await db.fetch("""SELECT DISTINCT kelurahan_code c FROM user_locations WHERE kelurahan_code IS NOT NULL
                                          UNION SELECT DISTINCT kelurahan_code FROM flood_polygons WHERE kelurahan_code IS NOT NULL LIMIT 50""")
                for c in codes:
                    try:
                        await weather(c["c"])
                    except Exception as e:
                        log.warning("weather poll failed %s %s", c["c"], type(e).__name__)
                    await asyncio.sleep(1.2)
        except Exception as e:
            log.warning("bmkg poll error %s", type(e).__name__)
        tick += 1
        try:
            await asyncio.wait_for(stop.wait(), timeout=90)
        except asyncio.TimeoutError:
            pass
