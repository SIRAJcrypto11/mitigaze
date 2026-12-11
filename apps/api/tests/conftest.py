import os
os.environ["MITIGAZE_DATABASE_URL"] = "postgresql://mitigaze:mitigaze_dev@127.0.0.1:5432/mitigaze_test"
os.environ["MITIGAZE_POLLERS_ENABLED"] = "false"
os.environ["MITIGAZE_REDIS_URL"] = "redis://127.0.0.1:6379/9"
import pytest
import httpx


@pytest.fixture(scope="session")
async def client():
    import redis.asyncio as r
    await r.from_url("redis://127.0.0.1:6379/9").flushdb()
    import asyncpg
    conn = await asyncpg.connect(os.environ["MITIGAZE_DATABASE_URL"])  # test DB only: start every run from a clean schema
    tables = await conn.fetch("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('spatial_ref_sys','schema_migrations')")
    if tables:
        await conn.execute("TRUNCATE " + ", ".join('"' + t["tablename"] + '"' for t in tables) + " CASCADE")
    await conn.close()
    from seed.seed import seed
    await seed(os.environ["MITIGAZE_DATABASE_URL"])
    from mitigaze_api.main import app
    from mitigaze_api import db
    await db.connect()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test", timeout=90) as c:
        yield c
    await db.close()


async def login(client, role, name=None):
    r = await client.post("/api/v1/auth/demo-login", json={"role": role, **({"name": name} if name else {})})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}
