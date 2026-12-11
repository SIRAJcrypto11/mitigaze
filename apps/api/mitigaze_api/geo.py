LEVELS = ["normal", "waspada", "siaga", "bahaya"]
LEVEL_RANK = {l: i for i, l in enumerate(LEVELS)}
ATTRIBUTION = {
    "flood": "Citra banjir: Sentinel-1 (ESA/Copernicus)",
    "bmkg": "Cuaca & gempa: BMKG",
    "osm": "Peta dasar: OpenStreetMap",
    "community": "Laporan warga MitiGaze",
}
DISCLAIMER = ("MitiGaze memberikan informasi berbasis data terbuka (Sentinel-1, BMKG, OSM). "
              "Keputusan evakuasi tetap mengikuti arahan resmi BPBD/BNPB/BMKG.")


def level_for_score(score: float) -> str:
    if score <= 30:
        return "normal"
    if score <= 60:
        return "waspada"
    if score <= 80:
        return "siaga"
    return "bahaya"


def feature_collection(features, sources: list[str], **meta):
    from datetime import datetime, timezone
    return {"type": "FeatureCollection", "features": features,
            "metadata": {"attribution": [ATTRIBUTION[s] for s in sources], "disclaimer": DISCLAIMER,
                         "generated_at": datetime.now(timezone.utc).isoformat(), "count": len(features), **meta}}


def parse_bbox(bbox: str | None):
    if not bbox:
        return None
    try:
        w, s, e, n = [float(x) for x in bbox.split(",")]
    except ValueError:
        from fastapi import HTTPException
        raise HTTPException(422, "bbox harus 'minLon,minLat,maxLon,maxLat'")
    if not (-180 <= w < e <= 180 and -90 <= s < n <= 90):
        from fastapi import HTTPException
        raise HTTPException(422, "bbox di luar rentang")
    return w, s, e, n
