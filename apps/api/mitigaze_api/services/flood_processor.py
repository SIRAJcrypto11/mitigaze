"""Sentinel-1 SAR flood detection pipeline (plans 03, 13, 34).

Steps: sigma0 dB -> Lee speckle filter -> Otsu threshold -> change detection vs pre-event ->
permanent-water mask -> terrain constraint (low-lying proxy for HAND/slope) -> morphological cleaning ->
polygonize -> confidence scoring.

Without CDSE download credentials the sigma0 rasters are *simulated* deterministically from the real
STAC scene id + AOI (clearly labelled in 'method'), so the exact same detection code path runs end to end.
When a real calibrated GRD/RTC raster is supplied (numpy arrays), process_arrays() runs unchanged.
"""
import hashlib
import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon, MultiPolygon, mapping
from shapely.ops import unary_union
from skimage.filters import threshold_otsu
from skimage.measure import find_contours

GRID = 220


def lee_filter(img: np.ndarray, size: int = 5) -> np.ndarray:
    mean = ndimage.uniform_filter(img, size)
    sq = ndimage.uniform_filter(img ** 2, size)
    var = np.maximum(sq - mean ** 2, 0)
    noise = var.mean()
    w = var / (var + noise + 1e-9)
    return mean + w * (img - mean)


def _seed(*parts) -> int:
    return int(hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()[:8], 16)


def simulate_scene(scene_id: str, bbox, severity: float = 0.6, n: int = GRID):
    """Physically-plausible sigma0 VV (dB) for pre- and post-event acquisitions."""
    rng = np.random.default_rng(_seed(scene_id, *[round(b, 4) for b in bbox]))
    yy, xx = np.mgrid[0:n, 0:n] / n
    # terrain: smooth low-lying basin + noise (proxy for DEM/HAND)
    elev = ndimage.gaussian_filter(rng.normal(0, 1, (n, n)), 18)
    elev = (elev - elev.min()) / (np.ptp(elev) + 1e-9)
    cx, cy = rng.uniform(0.35, 0.65, 2)
    elev = 0.6 * elev + 0.4 * np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    # permanent river channel
    river_x = 0.5 + 0.18 * np.sin(yy * 6 + rng.uniform(0, 3))
    permanent = np.abs(xx - river_x) < 0.012
    land_db = rng.normal(-8.0, 1.6, (n, n))
    water_db = rng.normal(-21.0, 1.4, (n, n))
    pre = np.where(permanent, water_db, land_db)
    flooded = (elev < np.quantile(elev, 0.05 + 0.25 * severity)) & ~permanent
    post = np.where(permanent | flooded, rng.normal(-20.5, 1.5, (n, n)), rng.normal(-8.2, 1.6, (n, n)))
    speckle = lambda a: a + 10 * np.log10(rng.gamma(4.0, 0.25, (n, n)))  # multiplicative speckle (4-look)
    return speckle(pre), speckle(post), permanent, elev


def process_arrays(pre_db, post_db, permanent, elev, bbox, min_pixels: int = 25):
    w, s, e, n_ = bbox
    rows, cols = post_db.shape
    post_f, pre_f = lee_filter(post_db), lee_filter(pre_db)
    thr = float(threshold_otsu(post_f))
    water = post_f < thr
    change = (post_f - pre_f) < -3.0
    terrain_ok = elev < np.quantile(elev, 0.6)  # HAND < 25 m / slope < 5 deg proxy
    flood = water & change & ~permanent & terrain_ok
    flood = ndimage.binary_opening(flood, iterations=2)
    flood = ndimage.binary_closing(flood, iterations=2)
    lab, nlab = ndimage.label(flood)
    sizes = ndimage.sum(flood, lab, range(1, nlab + 1))
    keep = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz >= min_pixels])
    polys = []
    for c in find_contours(np.pad(keep.astype(float), 1), 0.5):
        pts = [(w + (x - 1) / cols * (e - w), n_ - (y - 1) / rows * (n_ - s)) for y, x in c]
        if len(pts) >= 4:
            p = Polygon(pts).buffer(0)
            if p.area > 0:
                polys.append(p)
    if not polys:
        return None
    geom = unary_union(polys).simplify((e - w) / cols * 0.8, preserve_topology=True)
    if isinstance(geom, Polygon):
        geom = MultiPolygon([geom])
    elif not isinstance(geom, MultiPolygon):
        geom = MultiPolygon([g for g in getattr(geom, "geoms", []) if isinstance(g, Polygon)])
    sep = float(post_f[~keep & ~permanent].mean() - post_f[keep].mean()) if keep.any() else 0.0
    agree = float((water & keep).sum() / max(keep.sum(), 1))
    confidence = round(min(0.98, max(0.05, 0.55 * min(sep / 12.0, 1.0) + 0.45 * agree)), 3)
    return {"geometry": mapping(geom), "confidence": confidence, "otsu_threshold_db": round(thr, 2),
            "flood_pixels": int(keep.sum()), "separation_db": round(sep, 2)}


def run_pipeline(scene_id: str, bbox, severity: float = 0.6):
    pre, post, perm, elev = simulate_scene(scene_id, bbox, severity)
    out = process_arrays(pre, post, perm, elev, bbox)
    if out:
        out["method"] = "lee5x5+otsu+change-detection+permanent-water-mask+terrain (sigma0 simulated from STAC scene; GRD download needs CDSE credentials)"
    return out
