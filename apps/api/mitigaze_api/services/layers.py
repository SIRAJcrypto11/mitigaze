"""map layers as GeoJSON FeatureCollections with attribution (plans 17, 39)."""
from fastapi import APIRouter
from .. import db
from ..geo import feature_collection, parse_bbox

router = APIRouter(prefix="/api/v1/layers", tags=["layers"])
ENV = "($1::float IS NULL OR geom && ST_MakeEnvelope($1,$2,$3,$4,4326))"


def _b(bbox):
    return parse_bbox(bbox) or (None,) * 4


def _feat(r, geom="geometry"):
    d = dict(r)
    g = d.pop(geom)
    return {"type": "Feature", "id": str(d.get("id")), "geometry": g, "properties": {k: (str(v) if k == "id" else v) for k, v in d.items()}}


@router.get("/flood")
async def flood(bbox: str | None = None, hours: int = 72):
    rows = await db.fetch(f"""SELECT id, scene_id, acquired_at, round(area_km2::numeric,3)::float area_km2, confidence, source, method, kelurahan_code,
                              ST_AsGeoJSON(geom, 6)::json geometry FROM flood_polygons
                              WHERE is_active AND (acquired_at > now() - make_interval(hours => $5) OR (created_at > now() - make_interval(hours => $5) AND COALESCE(metadata->>'seed','') <> 'history')) AND {ENV} ORDER BY acquired_at DESC""", *_b(bbox), hours)
    return feature_collection([_feat(r) for r in rows], ["flood", "osm"])


@router.get("/earthquakes")
async def earthquakes(bbox: str | None = None, days: int = 7):
    rows = await db.fetch(f"""SELECT id, event_id, magnitude, data->>'location' location, (data->>'depth_km')::float depth_km,
                              data->>'tsunami_potential' tsunami_potential, data->>'felt' felt, occurred_at, ST_AsGeoJSON(geom)::json geometry
                              FROM bmkg_events WHERE type='earthquake' AND COALESCE(occurred_at, received_at) > now() - make_interval(days => $5)
                              AND {ENV} ORDER BY occurred_at DESC NULLS LAST LIMIT 200""", *_b(bbox), days)
    return feature_collection([_feat(r) for r in rows], ["bmkg", "osm"])


@router.get("/reports")
async def reports(bbox: str | None = None):
    rows = await db.fetch(f"""SELECT id, type, status, verified_by_satellite, confidence, created_at,
                              CASE WHEN verified_by_satellite THEN 'terkonfirmasi satelit' WHEN status='verified' THEN 'terverifikasi' ELSE 'menunggu verifikasi' END label,
                              ST_AsGeoJSON(geom)::json geometry FROM reports WHERE status <> 'rejected' AND created_at > now() - interval '7 days' AND {ENV}
                              ORDER BY created_at DESC LIMIT 1000""", *_b(bbox))
    return feature_collection([_feat(r) for r in rows], ["community", "osm"])


@router.get("/evacuation")
async def evacuation(bbox: str | None = None):
    rows = await db.fetch(f"SELECT id, name, type, capacity, kelurahan_code, ST_AsGeoJSON(geom)::json geometry FROM evacuation_points WHERE active AND {ENV}", *_b(bbox))
    return feature_collection([_feat(r) for r in rows], ["osm"])


@router.get("/risk-zones")
async def risk_zones(bbox: str | None = None):
    rows = await db.fetch(f"""SELECT DISTINCT ON (a.adm4) a.adm4 id, a.kelurahan, a.kotkab, r.score, r.level, r.prediction, r.computed_at,
                              ST_AsGeoJSON(a.geom, 6)::json geometry FROM administrative_boundaries a JOIN risk_scores r ON r.kelurahan_code=a.adm4
                              WHERE ($1::float IS NULL OR a.geom && ST_MakeEnvelope($1,$2,$3,$4,4326)) ORDER BY a.adm4, r.computed_at DESC""", *_b(bbox))
    return feature_collection([_feat(r) for r in rows], ["flood", "bmkg", "community", "osm"], boundary_note="Batas kelurahan aproksimasi (buffer 1 km dari centroid BMKG)")
