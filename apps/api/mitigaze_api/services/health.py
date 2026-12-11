import time
from fastapi import APIRouter
from .. import db, cache
from ..config import get_settings
from ..resilience import breaker, request_json

router = APIRouter(tags=["health"])


@router.get("/health")
async def health():
    return {"status": "ok", "service": "mitigaze-api", "version": "0.1.0"}


async def _check(name, coro):
    t0 = time.perf_counter()
    try:
        detail = await coro
        return {"name": name, "ok": True, "latency_ms": round((time.perf_counter() - t0) * 1000, 1), "detail": detail}
    except Exception as e:
        return {"name": name, "ok": False, "latency_ms": round((time.perf_counter() - t0) * 1000, 1), "error": type(e).__name__ + ": " + str(e)[:160]}


@router.get("/health/deep")
async def deep():
    s = get_settings()

    async def pg():
        return await db.fetchval("SELECT postgis_lib_version()")

    async def spatial():
        ok = await db.fetchval("SELECT ST_DWithin(ST_SetSRID(ST_MakePoint(106.8456,-6.2088),4326)::geography, ST_SetSRID(ST_MakePoint(106.8556,-6.2088),4326)::geography, 2000)")
        return {"st_dwithin_1.1km_in_2km": ok}

    async def redis():
        if not await cache.ping():
            raise RuntimeError("redis unreachable (in-memory fallback active)")
        return "PONG"

    async def bmkg():
        d = await request_json("GET", f"{s.bmkg_tews_base}/autogempa.json", br=breaker("bmkg_tews"), retries=0, timeout=10)
        return {"latest": d["Infogempa"]["gempa"].get("DateTime")}

    async def cdse():
        d = await request_json("GET", s.cdse_stac_url + "/", br=breaker("cdse_stac"), retries=0, timeout=10)
        return {"stac": d.get("id") or d.get("title")}

    async def queue():
        return {"dlq": await db.fetchval("SELECT count(*) FROM dead_letter_queue WHERE requeued_at IS NULL"),
                "jobs_pending": await db.fetchval("SELECT count(*) FROM jobs WHERE status='queued'")}

    checks = [await _check("postgres", pg()), await _check("postgis_spatial", spatial()), await _check("redis", redis()),
              await _check("bmkg_upstream", bmkg()), await _check("cdse_stac_upstream", cdse()), await _check("queue", queue())]
    critical = {c["name"]: c["ok"] for c in checks if c["name"] in ("postgres", "postgis_spatial")}
    status = "ok" if all(c["ok"] for c in checks) else ("degraded" if all(critical.values()) else "down")
    return {"status": status, "checks": checks}
