"""Minimal idempotent SQL migration runner (tracks applied files in schema_migrations)."""
import asyncio
import pathlib
import sys
import asyncpg
from .config import get_settings

MIG_DIR = pathlib.Path(__file__).resolve().parent.parent / "migrations"


async def migrate(dsn: str | None = None):
    conn = await asyncpg.connect(dsn or get_settings().database_url)
    try:
        await conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())")
        done = {r["name"] for r in await conn.fetch("SELECT name FROM schema_migrations")}
        for f in sorted(MIG_DIR.glob("*.sql")):
            if f.name in done:
                continue
            async with conn.transaction():
                await conn.execute(f.read_text())
                await conn.execute("INSERT INTO schema_migrations(name) VALUES ($1)", f.name)
            print("applied", f.name)
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(migrate(sys.argv[1] if len(sys.argv) > 1 else None))
