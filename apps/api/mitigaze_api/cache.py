"""Redis cache with transparent in-memory fallback (graceful degradation, plan 44)."""
import json
import time
import redis.asyncio as aioredis
from .config import get_settings

_mem: dict[str, tuple[float, str]] = {}
_r: aioredis.Redis | None = None
stats = {"hits": 0, "misses": 0, "redis_errors": 0}


async def client():
    global _r
    if _r is None:
        _r = aioredis.from_url(get_settings().redis_url, decode_responses=True, socket_timeout=2)
    return _r


async def get(key: str):
    try:
        v = await (await client()).get(key)
    except Exception:
        stats["redis_errors"] += 1
        item = _mem.get(key)
        v = item[1] if item and item[0] > time.time() else None
    if v is None:
        stats["misses"] += 1
        return None
    stats["hits"] += 1
    return json.loads(v)


async def set(key: str, value, ttl: int):
    s = json.dumps(value, default=str)
    _mem[key] = (time.time() + ttl, s)
    try:
        await (await client()).set(key, s, ex=ttl)
    except Exception:
        stats["redis_errors"] += 1


async def setnx(key: str, ttl: int) -> bool:
    """Idempotency guard. Returns True if key was newly set."""
    try:
        return bool(await (await client()).set(key, "1", ex=ttl, nx=True))
    except Exception:
        stats["redis_errors"] += 1
        if key in _mem and _mem[key][0] > time.time():
            return False
        _mem[key] = (time.time() + ttl, "1")
        return True


async def ping() -> bool:
    try:
        return bool(await (await client()).ping())
    except Exception:
        return False


def hit_ratio() -> float:
    t = stats["hits"] + stats["misses"]
    return round(stats["hits"] / t, 3) if t else 0.0
