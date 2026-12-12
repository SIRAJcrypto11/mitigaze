"""location-service: kelurahan (adm4) search + user geofence locations (plans 12, 17, 32)."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from .. import db
from ..security import Principal, require

router = APIRouter(prefix="/api/v1/locations", tags=["locations"])


@router.get("/search")
async def search(q: str = "", lat: float | None = None, lon: float | None = None, limit: int = 20):
    if not q and lat is None:
        raise HTTPException(422, "Isi q (nama kelurahan/kecamatan/kota) atau lat/lon")
    rows = await db.fetch(
        """SELECT adm4, kelurahan, kecamatan, kotkab, provinsi, ST_Y(centroid) lat, ST_X(centroid) lon,
                  CASE WHEN $2::float IS NULL THEN NULL ELSE ST_Distance(centroid::geography, ST_SetSRID(ST_MakePoint($3,$2),4326)::geography) END distance_m
           FROM administrative_boundaries
           WHERE ($1 = '' OR kelurahan ILIKE '%'||$1||'%' OR kecamatan ILIKE '%'||$1||'%' OR kotkab ILIKE '%'||$1||'%' OR adm4 LIKE $1||'%')
           ORDER BY distance_m NULLS LAST, (kelurahan ILIKE $1||'%') DESC, kelurahan LIMIT $4""", q.strip(), lat, lon, min(limit, 50))
    return {"items": [dict(r) for r in rows], "count": len(rows)}


class LocIn(BaseModel):
    kelurahan_code: str | None = None
    lat: float | None = Field(default=None, ge=-11.5, le=6.5)
    lon: float | None = Field(default=None, ge=94.5, le=141.5)
    radius_m: int = Field(default=2000, ge=100, le=50000)
    label: str | None = Field(default=None, max_length=60)
    is_primary: bool = True


@router.post("", status_code=201)
async def add_location(body: LocIn, p: Principal = Depends(require("citizen"))):
    if body.lat is None or body.lon is None:
        if not body.kelurahan_code:
            raise HTTPException(422, "Izinkan lokasi atau pilih kelurahan secara manual.")
        k = await db.fetchrow("SELECT ST_Y(centroid) lat, ST_X(centroid) lon FROM administrative_boundaries WHERE adm4=$1", body.kelurahan_code)
        if not k:
            raise HTTPException(404, "Kelurahan tidak ditemukan")
        lat, lon = k["lat"], k["lon"]
    else:
        lat, lon = body.lat, body.lon
    if body.is_primary:
        await db.execute("UPDATE user_locations SET is_primary=false WHERE user_id=$1", p.user_id)
    row = await db.fetchrow(
        """INSERT INTO user_locations(user_id, geom, kelurahan_code, label, radius_m, is_primary)
           VALUES ($1, ST_SetSRID(ST_MakePoint($2,$3),4326),
                   COALESCE($4, (SELECT adm4 FROM administrative_boundaries ORDER BY centroid <-> ST_SetSRID(ST_MakePoint($2,$3),4326) LIMIT 1)),
                   $5, $6, $7)
           RETURNING id, kelurahan_code, radius_m, is_primary, label""", p.user_id, lon, lat, body.kelurahan_code, body.label, body.radius_m, body.is_primary)
    return {**dict(row), "lat": lat, "lon": lon}


@router.get("/me")
async def my_locations(p: Principal = Depends(require("citizen"))):
    rows = await db.fetch("""SELECT l.id, l.kelurahan_code, a.kelurahan, a.kotkab, l.label, l.radius_m, l.is_primary, ST_Y(l.geom) lat, ST_X(l.geom) lon
                             FROM user_locations l LEFT JOIN administrative_boundaries a ON a.adm4=l.kelurahan_code
                             WHERE l.user_id=$1 ORDER BY l.is_primary DESC, l.created_at""", p.user_id)
    return {"items": [dict(r) for r in rows]}


@router.delete("/{loc_id}")
async def delete_location(loc_id: str, p: Principal = Depends(require("citizen"))):
    r = await db.execute("DELETE FROM user_locations WHERE id=$1 AND user_id=$2", loc_id, p.user_id)
    if r.endswith("0"):
        raise HTTPException(404, "Lokasi tidak ditemukan")
    return {"deleted": True}
