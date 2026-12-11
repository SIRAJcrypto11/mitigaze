"""report-service with Silent Verification against SAR polygons (plans 10, 14, 34)."""
import re
import time
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from .. import db
from ..geo import feature_collection, parse_bbox
from ..security import Principal, current_principal, require

router = APIRouter(prefix="/api/v1/reports", tags=["reports"])
SAT_LABEL = "terkonfirmasi satelit"


TYPE_ALIAS = {"flood": "banjir", "inundation": "genangan", "road_blocked": "jalan_putus", "jalan_terputus": "jalan_putus", "other": "lainnya"}
IMG_RE = re.compile(r"^https://[^\s?#]+\.(jpe?g|png|webp)(\?[^\s#]*)?$", re.I)
STATUS_LABEL = {"menunggu": "Menunggu", "terkonfirmasi_satelit": "Terkonfirmasi Satelit", "terverifikasi_relawan": "Terverifikasi", "ditolak": "Ditolak"}
RATE_LIMIT, RATE_WINDOW = 10, 600
_rl: dict[str, list[float]] = {}


class ReportIn(BaseModel):
    lat: float = Field(ge=-11.5, le=6.5)
    lon: float = Field(ge=94.5, le=141.5)
    type: str
    description: str | None = Field(default=None, max_length=500)
    photo_url: str | None = Field(default=None, max_length=500)
    photo_urls: list[str] = Field(default_factory=list, max_length=3)

    @field_validator("type")
    @classmethod
    def _type(cls, v):
        v = TYPE_ALIAS.get(v, v)
        if v not in ("banjir", "genangan", "longsor", "gempa", "pohon_tumbang", "jalan_putus", "lainnya"):
            raise ValueError("jenis laporan tidak dikenal")
        return v

    @field_validator("photo_urls")
    @classmethod
    def _photos(cls, v):
        for u in v:
            if not IMG_RE.match(u or ""):
                raise ValueError("Hanya foto jpg, png, atau webp via https")
        return v

    @field_validator("photo_url")
    @classmethod
    def _photo(cls, v):
        if v and not IMG_RE.match(v):
            raise ValueError("Hanya foto jpg, png, atau webp via https")
        return v


def verification_status(d) -> str:
    if d.get("status") == "rejected":
        return "ditolak"
    if d.get("verified_by_satellite"):
        return "terkonfirmasi_satelit"
    if d.get("status") == "verified":
        return "terverifikasi_relawan"
    return "menunggu"


async def log_event(report_id, from_s, to_s, actor, actor_id=None, note=None, details=None):
    if from_s == to_s:
        return
    await db.execute("""INSERT INTO report_verification_events(report_id, from_status, to_status, actor, actor_id, note, details)
                        VALUES ($1,$2,$3,$4,$5,$6,$7)""", report_id, from_s, to_s, actor, actor_id, note, details or {})


def _rate_check(key: str):
    now = time.time()
    hits = [t for t in _rl.get(key, []) if now - t < RATE_WINDOW]
    if len(hits) >= RATE_LIMIT:
        raise HTTPException(429, "Terlalu banyak percobaan. Tunggu sebentar.", headers={"Retry-After": str(int(RATE_WINDOW - (now - hits[0])) + 1)})
    hits.append(now)
    _rl[key] = hits


async def _match_polygon(report_id):
    return await db.fetchrow(
        """SELECT f.id, f.confidence FROM reports r JOIN flood_polygons f
           ON f.is_active AND (f.acquired_at > now() - interval '72 hours' OR f.created_at > now() - interval '72 hours') AND COALESCE(f.metadata->>'seed','') <> 'history'
           AND (ST_Intersects(f.geom, r.geom) OR ST_DWithin(f.geom::geography, r.geom::geography, 150))
           WHERE r.id=$1 ORDER BY f.confidence DESC LIMIT 1""", report_id)


async def _mark_verified(report_id, poly):
    prev = await db.fetchrow("SELECT status, verified_by_satellite FROM reports WHERE id=$1", report_id)
    await log_event(report_id, verification_status(dict(prev)) if prev else None, "terkonfirmasi_satelit", "sentinel-1", details={"polygon_id": str(poly["id"]), "confidence": poly["confidence"]})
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
    d.pop("user_id", None)
    d.pop("public_visible", None)
    vs = verification_status(d)
    d["verification_status"] = vs
    d["status_label"] = STATUS_LABEL[vs]
    d["verification_label"] = SAT_LABEL if vs == "terkonfirmasi_satelit" else ("terverifikasi" if vs == "terverifikasi_relawan" else ("ditolak" if vs == "ditolak" else "menunggu verifikasi"))
    return d


@router.post("", status_code=201)
async def create_report(body: ReportIn, p: Principal = Depends(require("citizen"))):
    from . import risk_engine, ai_agent
    _rate_check(str(p.user_id))
    photo = body.photo_url or (body.photo_urls[0] if body.photo_urls else None)
    row = await db.fetchrow(
        """INSERT INTO reports(user_id, geom, type, description, photo_url, kelurahan_code)
           VALUES ($1, ST_SetSRID(ST_MakePoint($2,$3),4326), $4, $5, $6,
             (SELECT adm4 FROM administrative_boundaries ORDER BY centroid <-> ST_SetSRID(ST_MakePoint($2,$3),4326) LIMIT 1))
           RETURNING id, type, status, verified_by_satellite, confidence, kelurahan_code, created_at""",
        p.user_id, body.lon, body.lat, body.type, body.description, photo)
    await log_event(row["id"], None, "menunggu", "citizen", p.user_id)
    out = _out(row)
    if body.type in ("banjir", "genangan"):
        poly = await _match_polygon(row["id"])
        if poly:
            v = await _mark_verified(row["id"], poly)
            out.update(status="verified", verified_by_satellite=True, confidence=v["confidence"],
                       satellite_polygon_id=str(poly["id"]), verification_label=SAT_LABEL,
                       verification_status="terkonfirmasi_satelit", status_label=STATUS_LABEL["terkonfirmasi_satelit"])
            if v["kelurahan_code"]:
                out["risk"] = await risk_engine.compute(v["kelurahan_code"])
    try:
        out["ai_assessment"] = await ai_agent.assess_report(row["id"])
    except Exception:
        out["ai_assessment"] = None
    out["message"] = "Laporan diterima"
    out["detail_message"] = "Terkonfirmasi satelit." if out.get("verified_by_satellite") else "Menunggu verifikasi."
    return out


@router.get("/mine")
async def my_reports(p: Principal = Depends(require("citizen"))):
    rows = await db.fetch("""SELECT id, type, description, status, verified_by_satellite, confidence, kelurahan_code, created_at, ai_assessment,
                                    ST_Y(geom) lat, ST_X(geom) lon FROM reports WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100""", p.user_id)
    return {"items": [_out(r) for r in rows], "count": len(rows), "empty_message": None if rows else "Belum ada laporan"}


@router.get("/{report_id}/timeline")
async def timeline(report_id: str, p: Principal = Depends(require("citizen"))):
    owner = await db.fetchval("SELECT user_id FROM reports WHERE id=$1", report_id)
    if owner is None and not await db.fetchval("SELECT 1 FROM reports WHERE id=$1", report_id):
        raise HTTPException(404, "Laporan tidak ditemukan")
    if str(owner) != str(p.user_id) and not p.at_least("volunteer"):
        raise HTTPException(403, "Akses ditolak")  # no IDOR: only owner or volunteer+
    ev = await db.fetch("SELECT from_status, to_status, actor, note, created_at FROM report_verification_events WHERE report_id=$1 ORDER BY created_at", report_id)
    return {"items": [{**dict(e), "label": STATUS_LABEL.get(e["to_status"], e["to_status"])} for e in ev]}


@router.get("")
async def list_reports(bbox: str | None = None, status: str | None = None, limit: int = 200, p: Principal = Depends(current_principal)):
    b = parse_bbox(bbox)
    q = """SELECT id, type, description, photo_url, status, verified_by_satellite, confidence, kelurahan_code, created_at, ai_assessment,
                  ST_Y(geom) lat, ST_X(geom) lon FROM reports WHERE ($1::float IS NULL OR geom && ST_MakeEnvelope($1,$2,$3,$4,4326))
           AND ($5::text IS NULL OR status=$5) AND ((status <> 'rejected' AND public_visible) OR $6) ORDER BY created_at DESC LIMIT $7"""
    rows = await db.fetch(q, *(b or (None,) * 4), status, p.at_least("volunteer"), min(limit, 1000))
    return {"items": [_out(r) for r in rows], "count": len(rows), "empty_message": None if rows else "Belum ada laporan"}


class VerifyIn(BaseModel):
    status: Literal["verified", "rejected"]
    note: str | None = None


@router.patch("/{report_id}/verify")
async def verify_report(report_id: str, body: VerifyIn, p: Principal = Depends(require("volunteer"))):
    from . import risk_engine
    prev = await db.fetchrow("SELECT status, verified_by_satellite FROM reports WHERE id=$1", report_id)
    row = await db.fetchrow("""UPDATE reports SET status=$2, verified_by=$3, verified_at=now(),
                               confidence = CASE WHEN $2='verified' THEN GREATEST(confidence, 0.7) ELSE 0 END
                               WHERE id=$1 RETURNING id, status, verified_by_satellite, confidence, kelurahan_code""",
                            report_id, body.status, p.user_id)
    if not row:
        raise HTTPException(404, "Laporan tidak ditemukan")
    await db.execute("INSERT INTO audit_log(actor_id, actor_role, action, target, details) VALUES ($1,$2,'report.verify',$3,$4)",
                     p.user_id, p.role, report_id, {"status": body.status, "note": body.note})
    out = _out(row)
    await log_event(report_id, verification_status(dict(prev)), "ditolak" if body.status == "rejected" else "terverifikasi_relawan", p.role, p.user_id, body.note)
    if body.status == "verified":
        await db.execute("UPDATE reports SET public_visible=true WHERE id=$1", report_id)
    if row["kelurahan_code"] and body.status == "verified":
        out["risk"] = await risk_engine.compute(row["kelurahan_code"])
    return out
