import asyncio
import json
import logging
import time
import uuid
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from . import db
from .config import get_settings
from .services import auth, locations, bmkg, satellite, risk_engine, reports, alerts, layers, official, health, ai_agent, living
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
import os


class JsonFormatter(logging.Formatter):
    def format(self, r):
        d = {"ts": self.formatTime(r), "level": r.levelname, "logger": r.name, "msg": r.getMessage()}
        for k in ("request_id", "path", "status", "ms", "method"):
            if hasattr(r, k):
                d[k] = getattr(r, k)
        return json.dumps(d)


h = logging.StreamHandler()
h.setFormatter(JsonFormatter())
logging.basicConfig(level=logging.INFO, handlers=[h], force=True)
log = logging.getLogger("mitigaze.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    await db.connect()
    stop = asyncio.Event()
    tasks = []
    if get_settings().pollers_enabled:
        tasks.append(asyncio.create_task(bmkg.poller(stop)))
    if get_settings().pollers_enabled and os.getenv("MITIGAZE_LIVING_LOOP", "1") == "1":
        tasks.append(asyncio.create_task(living.loop(stop, int(os.getenv("MITIGAZE_LIVING_INTERVAL_S", "900")))))
    yield
    stop.set()
    for t in tasks:
        t.cancel()
    await db.close()


app = FastAPI(title="MitiGaze API", version="0.1.0", lifespan=lifespan,
              description="Hybrid satellite + community disaster intelligence for Indonesia. Data: BMKG, Copernicus Sentinel-1 (ESA), OpenStreetMap.")
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_list, allow_origin_regex=get_settings().cors_origin_regex or None, allow_credentials=True,
                   allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"], allow_headers=["Authorization", "Content-Type", "X-Request-ID", "X-Correlation-ID"], expose_headers=["X-Correlation-ID"])


@app.middleware("http")
async def request_log(request: Request, call_next):
    rid = request.headers.get("x-correlation-id") or request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    t0 = time.perf_counter()
    resp = await call_next(request)
    ms = round((time.perf_counter() - t0) * 1000, 1)
    resp.headers["X-Request-ID"] = rid
    resp.headers["X-Correlation-ID"] = rid
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    # never log query strings / bodies (may contain PII); path only
    log.info("request", extra={"request_id": rid, "path": request.url.path, "status": resp.status_code, "ms": ms, "method": request.method})
    return resp


for r in (health.router, auth.router, locations.router, bmkg.router, satellite.router, risk_engine.router, reports.router,
          alerts.router, layers.router, official.router, official.admin, ai_agent.router, living.router):
    app.include_router(r)


ERROR_COPY = {429: "Terlalu banyak percobaan. Tunggu sebentar.", 500: "Terjadi kesalahan. Coba lagi nanti."}


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    msg = exc.detail if isinstance(exc.detail, (str, list, dict)) and exc.status_code not in (500,) else ERROR_COPY.get(exc.status_code, "Terjadi kesalahan. Coba lagi nanti.")
    return JSONResponse({"detail": msg, "message": msg if isinstance(msg, str) else ERROR_COPY.get(exc.status_code, "Permintaan tidak valid.")},
                        status_code=exc.status_code, headers=getattr(exc, "headers", None))


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):  # never leak stack traces (plan 76/77)
    log.error("unhandled", extra={"path": request.url.path})
    return JSONResponse({"detail": ERROR_COPY[500], "message": ERROR_COPY[500]}, status_code=500)


@app.get("/api/v1/status", tags=["living"])
async def area_status_simple(adm4: str = "31.75.03.1001"):
    """Plan 78 shape: {area, level, message, last_updated}."""
    s = await living.area_status(adm4)
    return {"area": s["kelurahan"], "adm4": adm4, "level": s["level"], "level_num": s["level_num"], "label": s["label"],
            "message": s["message"] if s["level"] != "normal" or s["deescalated"] else "Tidak ada peringatan aktif",
            "last_updated": (await living.snapshot())["heartbeat_at"]}
