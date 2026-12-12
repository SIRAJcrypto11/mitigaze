import json
import asyncpg
from .config import get_settings

_pool: asyncpg.Pool | None = None


async def _init(conn):
    await conn.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")
    await conn.set_type_codec("json", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")


async def connect(dsn: str | None = None) -> asyncpg.Pool:
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(dsn or get_settings().database_url, min_size=1, max_size=10, init=_init)
    return _pool


async def close():
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


def pool() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError("DB pool not initialised")
    return _pool


async def fetch(q, *a):
    return await pool().fetch(q, *a)


async def fetchrow(q, *a):
    return await pool().fetchrow(q, *a)


async def fetchval(q, *a):
    return await pool().fetchval(q, *a)


async def execute(q, *a):
    return await pool().execute(q, *a)
