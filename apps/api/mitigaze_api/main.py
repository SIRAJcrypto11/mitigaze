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
from .services import auth, locations, bmkg, satellite, risk_engine, reports, alerts, layers, official, health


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
    yield
    stop.set()
    for t in tasks:
        t.cancel()
    await db.close()


app = FastAPI(title="MitiGaze API", version="0.1.0", lifespan=lifespan,
              description="Hybrid satellite + community disaster intelligence for Indonesia. Data: BMKG, Copernicus Sentinel-1 (ESA), OpenStreetMap.")
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_list, allow_credentials=True,
                   allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"], allow_headers=["Authorization", "Content-Type", "X-Request-ID"])


@app.middleware("http")
async def request_log(request: Request, call_next):
    rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    t0 = time.perf_counter()
    resp = await call_next(request)
    ms = round((time.perf_counter() - t0) * 1000, 1)
    resp.headers["X-Request-ID"] = rid
    # never log query strings / bodies (may contain PII); path only
    log.info("request", extra={"request_id": rid, "path": request.url.path, "status": resp.status_code, "ms": ms, "method": request.method})
    return resp


for r in (health.router, auth.router, locations.router, bmkg.router, satellite.router, risk_engine.router, reports.router,
          alerts.router, layers.router, official.router, official.admin):
    app.include_router(r)
