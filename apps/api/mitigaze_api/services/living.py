"""Living system (plans 58, 73) + progressive alert level 0-3 with de-escalation (plan 71)."""
import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from .. import db
from ..resilience import CircuitBreaker
from ..security import Principal, require
from . import ai_agent

log = logging.getLogger("mitigaze.living")
router = APIRouter(prefix="/api/v1", tags=["living"])
STARTED_AT = time.time()
LEVEL_NUM = ai_agent.LEVEL_NUM
LEVEL_LABEL = ai_agent.LEVEL_LABEL
STATUS_COPY = {"normal": "Tidak ada peringatan aktif", "waspada": "Hujan meningkat di wilayah Anda", "siaga": "Risiko genangan dalam 1–2 jam",
               "bahaya": "Evakuasi sekarang"}


def _iso(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return datetime.fromtimestamp(v, timezone.utc).isoformat()
    return v.isoformat()


async def beat(name: str, ok: bool = True, details: dict | None = None):
    await db.execute("""INSERT INTO system_heartbeats(name, last_run, last_ok, details) VALUES ($1, now(), CASE WHEN $2 THEN now() END, $3)
                        ON CONFLICT (name) DO UPDATE SET last_run=now(), last_ok=CASE WHEN $2 THEN now() ELSE system_heartbeats.last_ok END, details=$3""",
                     name, ok, details or {})


def _src_state(last, warn_s, bad_s, br=None) -> str:
    if br is not None and br.state == "open":
        return "merah"
    if last is None:
        return "kuning"
    age = time.time() - (last if isinstance(last, (int, float)) else last.timestamp())
    return "hijau" if age <= warn_s else ("kuning" if age <= bad_s else "merah")


async def snapshot() -> dict:
    bmkg_last = await db.fetchval("SELECT GREATEST((SELECT max(fetched_at) FROM weather_forecasts WHERE source='bmkg'), (SELECT max(received_at) FROM bmkg_events))")
    cdse_last = await db.fetchval("SELECT max(fetched_at) FROM satellite_scenes WHERE COALESCE(source,'cdse-stac')='cdse-stac'")
    scene = await db.fetchrow("SELECT id, acquired_at FROM satellite_scenes ORDER BY acquired_at DESC NULLS LAST LIMIT 1")
    hb = {r["name"]: {"last_run": _iso(r["last_run"]), "last_ok": _iso(r["last_ok"]), "details": r["details"]} for r in await db.fetch("SELECT * FROM system_heartbeats")}
    active = await db.fetch("SELECT level, count(*) n FROM alerts WHERE ends_at IS NULL OR ends_at > now() GROUP BY level")
    verified = await db.fetchval("SELECT count(*) FROM reports WHERE status='verified' AND created_at > now() - interval '24 hours'")
    pending = await db.fetchval("SELECT count(*) FROM reports WHERE status='pending'")
    floods = await db.fetchrow("""SELECT count(*) n, COALESCE(sum(area_km2),0)::float area FROM flood_polygons WHERE is_active
                                  AND (acquired_at > now() - interval '72 hours' OR (created_at > now() - interval '72 hours' AND COALESCE(metadata->>'seed','') <> 'history'))""")
    deliv = await db.fetchrow("SELECT count(*) total, count(*) FILTER (WHERE status IN ('sent','delivered')) ok FROM alert_deliveries WHERE created_at > now() - interval '24 hours'")
    dlq = await db.fetchval("SELECT count(*) FROM dead_letter_queue WHERE requeued_at IS NULL")
    br = CircuitBreaker.registry
    ai = ai_agent.status()
    sources = [
        {"key": "bmkg", "label": "BMKG", "last_sync": _iso(bmkg_last), "state": _src_state(bmkg_last, 3 * 3600, 24 * 3600, br.get("bmkg_weather"))},
        {"key": "sentinel", "label": "Sentinel-1", "last_sync": _iso(cdse_last), "latest_scene": scene["id"] if scene else None,
         "latest_acquired": _iso(scene["acquired_at"]) if scene else None, "state": _src_state(cdse_last, 12 * 3600, 48 * 3600, br.get("cdse_stac"))},
        {"key": "ai", "label": "AI", "last_sync": _iso(ai["stats"]["last_call_at"]), "mode": ai["mode"],
         "state": "hijau" if ai["mode"] == "gateway_live" else "kuning", "note": ai["label"]},
    ]
    loop = hb.get("living_loop")
    return {"heartbeat_at": datetime.now(timezone.utc).isoformat(), "uptime_s": int(time.time() - STARTED_AT),
            "loop": loop, "sources": sources, "ai": {"mode": ai["mode"], "label": ai["label"], "model": ai["model"]},
            "active_alerts": {r["level"]: r["n"] for r in active}, "active_alerts_total": sum(r["n"] for r in active),
            "verified_reports_24h": verified, "pending_reports": pending,
            "flood_polygons_72h": {"n": floods["n"], "area_km2": round(floods["area"], 2)},
            "delivery_success_24h": round(deliv["ok"] / deliv["total"], 3) if deliv["total"] else None, "dlq_size": dlq,
            "breakers": [b.snapshot() for b in br.values()]}


@router.get("/living/status")
async def living_status():
    return await snapshot()

# ---------- progressive alert level 0-3 + de-escalation ----------

async def area_status(adm4: str, risk: dict | None = None) -> dict:
    from . import risk_engine
    k = await db.fetchrow("SELECT kelurahan FROM administrative_boundaries WHERE adm4=$1", adm4)
    if not k:
        raise HTTPException(404, "Kelurahan tidak ditemukan")
    risk = risk or await risk_engine.compute(adm4, persist=False, with_ai=False)
    alerts = await db.fetch("""SELECT id, level, title, message_short, created_at FROM alerts WHERE $1 = ANY(kelurahan_codes)
                               AND (ends_at IS NULL OR ends_at > now()) ORDER BY created_at DESC""", adm4)
    alert_level = max([LEVEL_NUM[a["level"]] for a in alerts] or [0])
    lvl_num = max(alert_level, LEVEL_NUM[risk["level"]])
    lvl = [x for x, n in LEVEL_NUM.items() if n == lvl_num][0]
    last = await db.fetchrow("SELECT from_level, to_level, direction, message, actor, created_at FROM area_status_events WHERE kelurahan_code=$1 ORDER BY created_at DESC LIMIT 1", adm4)
    de = bool(last and last["direction"] == "deescalate" and (datetime.now(timezone.utc) - last["created_at"]).total_seconds() < 6 * 3600 and lvl_num <= LEVEL_NUM[last["to_level"]])
    return {"adm4": adm4, "kelurahan": k["kelurahan"], "level": lvl, "level_num": lvl_num, "label": LEVEL_LABEL[lvl],
            "message": "Risiko menurun. Tetap pantau." if de and lvl == "normal" else STATUS_COPY[lvl],
            "score": risk["score"], "active_alerts": [dict(a) for a in alerts[:3]],
            "deescalated": de, "last_transition": dict(last) if last else None}


async def record_transition(adm4: str, prev: str | None, new: str, reason: str, actor: str = "system", actor_id=None, message=None):
    if prev == new:
        return
    d = "escalate" if LEVEL_NUM[new] > LEVEL_NUM.get(prev or "normal", 0) else "deescalate"
    await db.execute("""INSERT INTO area_status_events(kelurahan_code, from_level, to_level, direction, reason, actor, actor_id, message)
                        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)""", adm4, prev, new, d, reason, actor, actor_id, message)


async def deescalate(adm4: str, to_level: str = "normal", reason: str = "risk_dropped", actor: str = "system", actor_id=None, note: str | None = None) -> dict:
    rows = await db.fetch("""UPDATE alerts SET ends_at=now(), metadata = metadata || jsonb_build_object('deescalated_at', now()::text, 'deescalated_by', $3::text)
                             WHERE $1 = ANY(kelurahan_codes) AND (ends_at IS NULL OR ends_at > now()) AND
                             CASE level WHEN 'bahaya' THEN 3 WHEN 'siaga' THEN 2 ELSE 1 END > $2 RETURNING id, level""",
                          adm4, LEVEL_NUM[to_level], actor)
    prev = max((r["level"] for r in rows), key=lambda x: LEVEL_NUM[x], default=None)
    if prev is None:
        last = await db.fetchrow("SELECT to_level FROM area_status_events WHERE kelurahan_code=$1 ORDER BY created_at DESC LIMIT 1", adm4)
        prev = last["to_level"] if last else None
    msg = note or ("Aman. Risiko menurun." if to_level == "normal" else f"Turun ke {LEVEL_LABEL[to_level]}.")
    if prev and LEVEL_NUM[prev] > LEVEL_NUM[to_level]:
        await record_transition(adm4, prev, to_level, reason, actor, actor_id, msg)
    return {"ended_alerts": [str(r["id"]) for r in rows], "from_level": prev, "to_level": to_level, "message": msg}


async def on_risk(adm4: str, prev_level: str | None, risk: dict):
    """Called after every persisted risk computation: records transitions, auto de-escalates system alerts when risk drops."""
    new = risk["level"]
    if prev_level and prev_level != new:
        if LEVEL_NUM[new] < LEVEL_NUM[prev_level] and LEVEL_NUM[new] <= 1:
            sys_active = await db.fetchval("""SELECT count(*) FROM alerts WHERE $1 = ANY(kelurahan_codes) AND source='system'
                                              AND (ends_at IS NULL OR ends_at > now()) AND level IN ('siaga','bahaya')""", adm4)
            if sys_active:
                await deescalate(adm4, new, "risk_dropped")
                return
        await record_transition(adm4, prev_level, new, "risk_recomputed")


@router.get("/area/{adm4}/status")
async def get_area_status(adm4: str):
    return await area_status(adm4)


class DeescalateIn(BaseModel):
    to_level: Literal["normal", "waspada", "siaga"] = "normal"
    note: str | None = Field(default=None, max_length=160)


@router.post("/area/{adm4}/deescalate")
async def post_deescalate(adm4: str, body: DeescalateIn, p: Principal = Depends(require("official"))):
    if not await db.fetchval("SELECT 1 FROM administrative_boundaries WHERE adm4=$1", adm4):
        raise HTTPException(404, "Kelurahan tidak ditemukan")
    out = await deescalate(adm4, body.to_level, "official_deescalation", "official", p.user_id, body.note)
    await db.execute("INSERT INTO audit_log(actor_id, actor_role, action, target, details) VALUES ($1,$2,'alert.deescalate',$3,$4)",
                     p.user_id, p.role, adm4, {"to_level": body.to_level, "ended": len(out["ended_alerts"])})
    return {**out, "status": await area_status(adm4)}


@router.get("/area/{adm4}/history")
async def area_history(adm4: str, limit: int = 30):
    rows = await db.fetch("SELECT from_level, to_level, direction, reason, actor, message, created_at FROM area_status_events WHERE kelurahan_code=$1 ORDER BY created_at DESC LIMIT $2", adm4, min(limit, 200))
    return {"items": [dict(r) for r in rows]}

# ---------- continuous monitoring loop (plan 58) ----------

async def loop(stop: asyncio.Event, interval_s: int = 900):
    from . import risk_engine, satellite
    tick = 0
    while not stop.is_set():
        ok, det = True, {}
        try:
            codes = list(satellite.HOTSPOTS.values())
            for c in codes:
                await risk_engine.compute(c)  # persists, records transitions, refreshes AI brief cache
            det["risk_recomputed"] = len(codes)
            if tick % 24 == 0:  # ~6 h: check for a new Sentinel-1 scene over the hotspots
                try:
                    k = await db.fetchrow("SELECT ST_XMin(geom) x0, ST_YMin(geom) y0, ST_XMax(geom) x1, ST_YMax(geom) y1 FROM administrative_boundaries WHERE adm4=$1", codes[0])
                    sc = await satellite.stac_search([k["x0"], k["y0"], k["x1"], k["y1"]], days=12, limit=3)
                    det["stac_scenes"] = len(sc)
                    await beat("cdse_sync", True, {"scenes": len(sc)})
                except Exception as e:
                    await beat("cdse_sync", False, {"error": type(e).__name__})
            await ai_agent.daily_insight()
        except Exception as e:
            ok, det["error"] = False, type(e).__name__
            log.warning("living loop error %s", type(e).__name__)
        try:
            await beat("living_loop", ok, det)
        except Exception:
            pass
        tick += 1
        try:
            await asyncio.wait_for(stop.wait(), timeout=interval_s)
        except asyncio.TimeoutError:
            pass
