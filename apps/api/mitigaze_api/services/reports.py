"""report-service with Silent Verification against SAR polygons (plans 10, 14, 34)."""
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from .. import db
from ..geo import feature_collection, parse_bbox
from ..security import Principal, current_principal, require

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])
SAT_LABEL = "terkonfirmasi satelit"


class ReportIn(BaseModel):
    lat: float = Field(ge=-11.5, le=6.5)
    lon: float = Field(ge=94.5, le=141.5)
    type: Literal["banjir", "genangan", "longsor", "gempa", "pohon_tumbang", "jalan_putus", "lainnya"]
    description: str | None = Field(default=None, max_length=1000)
    photo_url: str | None = Field(default=None, max_length=500, pattern=r"^https://")


async def _match_polygon(report_id):
    return await db.fetchrow(
        """SELECT f.id, f.confidence FROM reports r JOIN flood_polygons f
           ON f.is_active AND (f.acquired_at > now() - interval '72 hours' OR f.created_at > now() - interval '72 hours') AND COALESCE(f.metadata->>'seed','') <> 'history'
           AND (ST_Intersects(f.geom, r.geom) OR ST_DWithin(f.geom::geography, r.geom::geography, 150))
           WHERE r.id=$1 ORDER BY f.confidence DESC LIMIT 1""", report_id)


async def _mark_verified(report_id, poly):
    return await db.fetchrow(
        """UPDATE reports SET verified_by_satellite=true, satellite_polygon_id=$2, status='verified',
           confidence=LEAST(0.99, GREATEST(confidence, 0.5) + 0.4*$3), verified_at=now()
           WHERE id=$1 RETURNING id, confidence, kelurahan_code""", report_id, poly["id"], poly["confidence"])


async def silent_verify_for_polygon(polygon_id: str) -> int:
    rows = await db.fetch(
        """SELECT r.id FROM reports r JOIN flood_polygons f ON f.id=$1
           WHERE r.verified_by_satellite=false AND r.status <> 'rejected' AND r.type IN ('banjir','genangan')
           AND r.created_at > now() - interval '72 hours'
           AND (ST_Intersects(f.geom, r.geom) OR ST_DWithin(f.geom::geography, r.geom::geography, 150))""", polygon_id)
    poly = await db.fetchrow("SELECT id, confidence FROM flood_polygons WHERE id=$1", polygon_id)
    for r in rows:
        await _mark_verified(r["id"], poly)
    return len(rows)


def _out(r):
    d = dict(r)
    d["verification_label"] = SAT_LABEL if d.get("verified_by_satellite") else ("terverifikasi" if d.get("status") == "verified" else "menunggu verifikasi")
    return d


@router.post("", status_code=201)
async def create_report(body: ReportIn, p: Principal = Depends(require("citizen"))):
    from . import risk_engine
    row = await db.fetchrow(
        """INSERT INTO reports(user_id, geom, type, description, photo_url, kelurahan_code)
           VALUES ($1, ST_SetSRID(ST_MakePoint($2,$3),4326), $4, $5, $6,
             (SELECT adm4 FROM administrative_boundaries ORDER BY centroid <-> ST_SetSRID(ST_MakePoint($2,$3),4326) LIMIT 1))
           RETURNING id, type, status, verified_by_satellite, confidence, kelurahan_code, created_at""",
        p.user_id, body.lon, body.lat, body.type, body.description, body.photo_url)
    out = _out(row)
    if body.type in ("banjir", "genangan"):
        poly = await _match_polygon(row["id"])
        if poly:
            v = await _mark_verified(row["id"], poly)
            out.update(status="verified", verified_by_satellite=True, confidence=v["confidence"],
                       satellite_polygon_id=str(poly["id"]), verification_label=SAT_LABEL)
            if v["kelurahan_code"]:
                out["risk"] = await risk_engine.compute(v["kelurahan_code"])
    out["message"] = "Laporan terkirim. " + ("Lokasi cocok dengan citra satelit — terkonfirmasi satelit." if out.get("verified_by_satellite") else "Menunggu verifikasi.")
    return out


@router.get("")
async def list_reports(bbox: str | None = None, status: str | None = None, limit: int = 200, p: Principal = Depends(current_principal)):
    b = parse_bbox(bbox)
    q = """SELECT id, type, description, photo_url, status, verified_by_satellite, confidence, kelurahan_code, created_at,
                  ST_Y(geom) lat, ST_X(geom) lon FROM reports WHERE ($1::float IS NULL OR geom && ST_MakeEnvelope($1,$2,$3,$4,4326))
           AND ($5::text IS NULL OR status=$5) AND (status <> 'rejected' OR $6) ORDER BY created_at DESC LIMIT $7"""
    rows = await db.fetch(q, *(b or (None,) * 4), status, p.at_least("volunteer"), min(limit, 1000))
    return {"items": [_out(r) for r in rows], "count": len(rows)}


class VerifyIn(BaseModel):
    status: Literal["verified", "rejected"]
    note: str | None = None


@router.patch("/{report_id}/verify")
async def verify_report(report_id: str, body: VerifyIn, p: Principal = Depends(require("volunteer"))):
    from . import risk_engine
    row = await db.fetchrow("""UPDATE reports SET status=$2, verified_by=$3, verified_at=now(),
                               confidence = CASE WHEN $2='verified' THEN GREATEST(confidence, 0.7) ELSE 0 END
                               WHERE id=$1 RETURNING id, status, verified_by_satellite, confidence, kelurahan_code""",
                            report_id, body.status, p.user_id)
    if not row:
        raise HTTPException(404, "Laporan tidak ditemukan")
    await db.execute("INSERT INTO audit_log(actor_id, actor_role, action, target, details) VALUES ($1,$2,'report.verify',$3,$4)",
                     p.user_id, p.role, report_id, {"status": body.status, "note": body.note})
    out = _out(row)
    if row["kelurahan_code"] and body.status == "verified":
        out["risk"] = await risk_engine.compute(row["kelurahan_code"])
    return out
