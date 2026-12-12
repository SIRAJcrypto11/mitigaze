"""Idempotent EKRAF showcase seed (plan 20): kelurahan boundaries, evacuation points, historical + current SAR flood polygons."""
import asyncio
import json
import pathlib
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from mitigaze_api import db  # noqa: E402
from mitigaze_api.migrate import migrate  # noqa: E402
from mitigaze_api.services import flood_processor, satellite  # noqa: E402

HERE = pathlib.Path(__file__).parent
EVAC = {"31.75.03.1001": "Posko Banjir Kampung Melayu (GOR Jatinegara)", "32.75.01.1001": "Posko Bekasi Jaya (Masjid Agung Al-Barkah)",
        "17.71.03.1001": "Posko Berkas (Kantor Lurah Berkas)", "33.74.02.1001": "Posko Bandarharjo (Balai Kelurahan)"}


async def seed(dsn=None):
    await migrate(dsn)
    await db.connect(dsn)
    for k in json.loads((HERE / "kelurahan.json").read_text()):
        await db.execute(
            """INSERT INTO administrative_boundaries(adm4, kelurahan, kecamatan, kotkab, provinsi, centroid, geom)
               VALUES ($1,$2,$3,$4,$5, ST_SetSRID(ST_MakePoint($6,$7),4326),
                       ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint($6,$7),4326)::geography, 1000, 16)::geometry))
               ON CONFLICT (adm4) DO UPDATE SET kelurahan=EXCLUDED.kelurahan, centroid=EXCLUDED.centroid, geom=EXCLUDED.geom""",
            k["adm4"], k["kelurahan"], k["kecamatan"], k["kotkab"], k["provinsi"], k["lon"], k["lat"])
    for adm4, name in EVAC.items():
        await db.execute("""INSERT INTO evacuation_points(name, type, capacity, geom, kelurahan_code)
                            SELECT $1, 'posko', 300, ST_Translate(centroid, 0.004, 0.003), $2 FROM administrative_boundaries a WHERE adm4=$2
                            AND NOT EXISTS (SELECT 1 FROM evacuation_points WHERE name=$1)""", name, adm4)
    now = datetime.now(timezone.utc)
    for adm4 in satellite.HOTSPOTS.values():
        if await db.fetchval("SELECT count(*) FROM flood_polygons WHERE kelurahan_code=$1 AND metadata->>'seed'='history'", adm4):
            continue
        k = await db.fetchrow("SELECT ST_X(centroid) lon, ST_Y(centroid) lat FROM administrative_boundaries WHERE adm4=$1", adm4)
        bbox = (k["lon"] - 0.02, k["lat"] - 0.02, k["lon"] + 0.02, k["lat"] + 0.02)
        for i, days in enumerate([300, 240, 75, 45, 30, 20]):  # historical flood events (12-month baseline)
            sid = f"S1A_IW_GRDH_1SDV_HIST_{adm4}_{i}"
            res = flood_processor.run_pipeline(sid, bbox, 0.45 + 0.05 * i)
            if res:
                await satellite.store_polygon(res, {"id": sid, "acquired_at": (now - timedelta(days=days)).isoformat()}, adm4,
                                              {"seed": "history", "otsu_threshold_db": res["otsu_threshold_db"]})
    print("seed ok:", await db.fetchval("SELECT count(*) FROM administrative_boundaries"), "kelurahan,",
          await db.fetchval("SELECT count(*) FROM flood_polygons"), "flood polygons")
    await db.close()


if __name__ == "__main__":
    asyncio.run(seed(sys.argv[1] if len(sys.argv) > 1 else None))
