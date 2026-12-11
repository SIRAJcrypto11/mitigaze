"""Circuit breaker + stale-while-revalidate fetcher (plans 16, 44, 45)."""
import asyncio
import random
import time
import httpx
from . import cache

UA = {"User-Agent": "MitiGaze/0.1 (+https://mitigaze.snishop.com; disaster early warning)"}


class CircuitOpen(Exception):
    pass


class CircuitBreaker:
    registry: dict[str, "CircuitBreaker"] = {}

    def __init__(self, name: str, threshold: int = 3, cooldown: float = 300):
        self.name, self.threshold, self.cooldown = name, threshold, cooldown
        self.failures = 0
        self.opened_at: float | None = None
        self.last_error: str | None = None
        self.last_success: float | None = None
        self.calls = 0
        self.errors = 0
        self.latency_ms: float | None = None
        CircuitBreaker.registry[name] = self

    @property
    def state(self) -> str:
        if self.opened_at is None:
            return "closed"
        if time.time() - self.opened_at >= self.cooldown:
            return "half_open"
        return "open"

    def allow(self) -> bool:
        return self.state != "open"

    def success(self, ms: float):
        self.failures, self.opened_at, self.last_success, self.latency_ms = 0, None, time.time(), round(ms, 1)
        self.calls += 1

    def failure(self, err: str):
        self.calls += 1
        self.errors += 1
        self.failures += 1
        self.last_error = err[:300]
        if self.failures >= self.threshold:
            self.opened_at = time.time()

    def snapshot(self):
        return {"name": self.name, "state": self.state, "consecutive_failures": self.failures,
                "error_rate": round(self.errors / self.calls, 3) if self.calls else 0.0,
                "last_error": self.last_error, "last_success": self.last_success, "latency_ms": self.latency_ms}


def breaker(name: str) -> CircuitBreaker:
    return CircuitBreaker.registry.get(name) or CircuitBreaker(name)


async def request_json(method: str, url: str, *, br: CircuitBreaker, retries: int = 2, timeout: float = 15, **kw):
    if not br.allow():
        raise CircuitOpen(br.name)
    delay = 1.0
    last = None
    for attempt in range(retries + 1):
        t0 = time.perf_counter()
        try:
            async with httpx.AsyncClient(follow_redirects=True, timeout=timeout, headers=UA) as c:
                r = await c.request(method, url, **kw)
            if r.status_code == 429 or r.status_code >= 500:
                raise httpx.HTTPStatusError(f"upstream {r.status_code}", request=r.request, response=r)
            r.raise_for_status()
            data = r.json()
            br.success((time.perf_counter() - t0) * 1000)
            return data
        except Exception as e:  # transient -> backoff with jitter
            last = e
            if isinstance(e, httpx.HTTPStatusError) and e.response is not None and 400 <= e.response.status_code < 500 and e.response.status_code != 429:
                break
            if attempt < retries:
                await asyncio.sleep(delay + random.random() * 0.5)
                delay *= 2
    br.failure(repr(last))
    raise last


async def swr_json(key: str, url: str, *, br_name: str, fresh_ttl: int, stale_ttl: int = 86400, **kw):
    """Return (data, meta). Fresh cache -> upstream -> stale cache fallback with delayed flag."""
    fresh = await cache.get(f"fresh:{key}")
    if fresh is not None:
        return fresh["data"], {"cache": "fresh", "fetched_at": fresh["at"], "delayed": False}
    try:
        data = await request_json("GET", url, br=breaker(br_name), **kw)
        rec = {"data": data, "at": time.time()}
        await cache.set(f"fresh:{key}", rec, fresh_ttl)
        await cache.set(f"stale:{key}", rec, stale_ttl)
        return data, {"cache": "miss", "fetched_at": rec["at"], "delayed": False}
    except Exception as e:
        stale = await cache.get(f"stale:{key}")
        if stale is not None:
            return stale["data"], {"cache": "stale", "fetched_at": stale["at"], "delayed": True,
                                   "notice": "Data mungkin tertunda", "error": type(e).__name__}
        raise
