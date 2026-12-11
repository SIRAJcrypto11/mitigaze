"""BPBD official + admin endpoints (plans 06, 07, 27, 53)."""
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from .. import db, cache
from ..resilience import CircuitBreaker
from ..security import Principal, require
from . import alerts

router = APIRouter(prefix="/api/v1/official", tags=["official"])
admin = APIRouter(prefix="/api/v1/admin", tags=["admin"])


async def audit(p, action, target, details=None):
    await db.execute("INSERT INTO audit_log(actor_id, actor_role, action, target, details) VALUES ($1,$2,$3,$4,$5)", p.user_id, p.role, action, target, details or {})


@router.get("/verification-queue")
async def queue(p: Principal = Depends(require("volunteer"))):
    rows = await db.fetch("""SELECT id, type, description, photo_url, status, confidence, kelurahan_code, created_at, ai_assessment, ST_Y(geom) lat, ST_X(geom) lon
                             FROM reports WHERE status='pending' ORDER BY created_at LIMIT 200""")
    return {"items": [dict(r) for r in rows], "count": len(rows)}


@router.get("/overview")
async def overview(p: Principal = Depends(require("official"))):
    return {
        "active_alerts": [dict(r) for r in await db.fetch("SELECT level, count(*) n FROM alerts WHERE ends_at IS NULL OR ends_at > now() GROUP BY level")],
        "reports_24h": [dict(r) for r in await db.fetch("SELECT status, verified_by_satellite, count(*) n FROM reports WHERE created_at > now() - interval '24 hours' GROUP BY 1,2")],
        "flood_polygons_72h": dict(await db.fetchrow("""SELECT count(*) n, COALESCE(sum(area_km2),0)::float area_km2 FROM flood_polygons WHERE is_active
                   AND (acquired_at > now() - interval '72 hours' OR (created_at > now() - interval '72 hours' AND COALESCE(metadata->>'seed','') <> 'history'))""")),
        "top_risk": [dict(r) for r in await db.fetch("""SELECT DISTINCT ON (kelurahan_code) kelurahan_code, score, level, prediction, computed_at FROM risk_scores
                                                         ORDER BY kelurahan_code, computed_at DESC""")],
        "recovery": [dict(r) for r in await db.fetch("SELECT DISTINCT ON (kelurahan_code) kelurahan_code, status, notes, updated_at FROM recovery_status ORDER BY kelurahan_code, updated_at DESC")],
    }


class BroadcastIn(BaseModel):
    level: Literal["waspada", "siaga", "bahaya"]
    hazard: str = "flood"
    title: str = Field(max_length=120)
    message_short: str = Field(max_length=200)
    message_long: str = Field(max_length=1000)
    kelurahan_codes: list[str] = []
    geometry: dict | None = None
    hours: int = Field(default=6, ge=1, le=72)


@router.post("/alerts", status_code=201)
async def broadcast(body: BroadcastIn, p: Principal = Depends(require("official"))):
    import json
    if not body.kelurahan_codes and not body.geometry:
        raise HTTPException(422, "Wajib geofence: kelurahan_codes atau geometry. Blast nasional dilarang.")
    out = await alerts.create_and_dispatch(level=body.level, hazard=body.hazard, title=body.title, message_short=body.message_short,
                                           message_long=body.message_long, geom_json=json.dumps(body.geometry) if body.geometry else None,
                                           kelurahan_codes=body.kelurahan_codes, source="official", created_by=p.user_id, hours=body.hours)
    await audit(p, "alert.publish", out["alert_id"], {"level": body.level, "kelurahan_codes": body.kelurahan_codes})
    return out


@router.post("/alerts/{alert_id}/end")
async def end_alert(alert_id: str, p: Principal = Depends(require("official"))):
    await db.execute("UPDATE alerts SET ends_at=now() WHERE id=$1", alert_id)
    await audit(p, "alert.end", alert_id)
    return {"ended": True}


class RecoveryIn(BaseModel):
    kelurahan_code: str
    status: Literal["terdampak", "tanggap_darurat", "pemulihan", "pulih"]
    notes: str | None = None


@router.post("/recovery", status_code=201)
async def recovery(body: RecoveryIn, p: Principal = Depends(require("official"))):
    await db.execute("INSERT INTO recovery_status(kelurahan_code, status, notes, updated_by) VALUES ($1,$2,$3,$4)", body.kelurahan_code, body.status, body.notes, p.user_id)
    await audit(p, "recovery.update", body.kelurahan_code, {"status": body.status})
    return {"ok": True}


@router.get("/recovery")
async def recovery_list(p: Principal = Depends(require("volunteer"))):
    return {"items": [dict(r) for r in await db.fetch("SELECT kelurahan_code, status, notes, updated_at FROM recovery_status ORDER BY updated_at DESC LIMIT 200")]}


class EvacIn(BaseModel):
    name: str
    lat: float
    lon: float
    capacity: int | None = None
    type: str = "posko"


@router.post("/evacuation-points", status_code=201)
async def add_evac(body: EvacIn, p: Principal = Depends(require("official"))):
    i = await db.fetchval("""INSERT INTO evacuation_points(name, type, capacity, geom, created_by, kelurahan_code) VALUES ($1,$2,$3, ST_SetSRID(ST_MakePoint($4,$5),4326), $6,
                             (SELECT adm4 FROM administrative_boundaries ORDER BY centroid <-> ST_SetSRID(ST_MakePoint($4,$5),4326) LIMIT 1)) RETURNING id""",
                          body.name, body.type, body.capacity, body.lon, body.lat, p.user_id)
    return {"id": str(i)}


@router.get("/metrics")
async def metrics(p: Principal = Depends(require("official"))):
    return await system_metrics()


async def system_metrics():
    deliv = await db.fetch("""SELECT channel, count(*) total, count(*) FILTER (WHERE status='sent') sent FROM alert_deliveries
                              WHERE created_at > now() - interval '24 hours' GROUP BY channel""")
    return {"delivery_success_24h": {r["channel"]: {"total": r["total"], "sent": r["sent"], "rate": round(r["sent"] / r["total"], 3) if r["total"] else None} for r in deliv},
            "dlq_size": await db.fetchval("SELECT count(*) FROM dead_letter_queue WHERE requeued_at IS NULL"),
            "active_alerts": await db.fetchval("SELECT count(*) FROM alerts WHERE ends_at IS NULL OR ends_at > now()"),
            "dependencies": [b.snapshot() for b in CircuitBreaker.registry.values()],
            "cache": {**cache.stats, "hit_ratio": cache.hit_ratio()}}


@router.get("/dlq")
async def dlq(p: Principal = Depends(require("admin"))):
    return {"items": [dict(r) for r in await db.fetch("SELECT * FROM dead_letter_queue ORDER BY created_at DESC LIMIT 200")]}


@admin.get("/users")
async def users(p: Principal = Depends(require("admin"))):
    rows = await db.fetch("SELECT id, role, display_name, created_at FROM users ORDER BY created_at DESC LIMIT 500")
    return {"items": [dict(r) for r in rows]}


class RoleIn(BaseModel):
    role: Literal["citizen", "volunteer", "official", "admin"]


@admin.patch("/users/{uid}/role")
async def set_role(uid: str, body: RoleIn, p: Principal = Depends(require("admin"))):
    r = await db.execute("UPDATE users SET role=$2 WHERE id=$1", uid, body.role)
    await audit(p, "user.role", uid, {"role": body.role})
    return {"updated": not r.endswith("0")}
