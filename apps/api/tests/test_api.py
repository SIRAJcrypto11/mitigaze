import time
import pytest
from .conftest import login


async def test_health(client):
    assert (await client.get("/health")).json()["status"] == "ok"
    d = (await client.get("/health/deep")).json()
    checks = {c["name"]: c["ok"] for c in d["checks"]}
    assert checks["postgres"] and checks["postgis_spatial"] and checks["redis"]


async def test_geofence_precision(client):
    from mitigaze_api import db
    inside = await db.fetchval("SELECT ST_DWithin(ST_SetSRID(ST_MakePoint(106.8456,-6.2088),4326)::geography, ST_SetSRID(ST_MakePoint(106.8456 + 0.0179,-6.2088),4326)::geography, 2000)")
    outside = await db.fetchval("SELECT ST_DWithin(ST_SetSRID(ST_MakePoint(106.8456,-6.2088),4326)::geography, ST_SetSRID(ST_MakePoint(106.8456 + 0.0185,-6.2088),4326)::geography, 2000)")
    assert inside is True and outside is False  # ~1.98 km vs ~2.04 km


async def test_location_search(client):
    r = await client.get("/api/v1/locations/search", params={"q": "Kampung Melayu"})
    assert r.json()["items"][0]["adm4"] == "31.75.03.1001"
    r = await client.get("/api/v1/locations/search", params={"q": "Bengkulu"})
    assert r.json()["count"] > 5


async def test_live_bmkg_earthquake_and_weather(client):
    r = await client.get("/api/v1/bmkg/earthquakes")
    assert r.status_code == 200 and r.json()["items"][0]["magnitude"] > 0 and "BMKG" in r.json()["attribution"]
    r2 = await client.get("/api/v1/bmkg/earthquakes")
    assert r2.json()["cache"] == "fresh"
    w = await client.get("/api/v1/bmkg/weather/31.71.03.1001")
    assert w.status_code == 200 and len(w.json()["forecasts"]) > 0


async def test_bmkg_stale_fallback(client):
    from mitigaze_api import resilience
    br = resilience.breaker("bmkg_tews")
    from mitigaze_api import cache
    await cache.set("fresh:bmkg:autogempa", None, 1)  # expire fresh
    import redis.asyncio as r
    await r.from_url("redis://127.0.0.1:6379/9").delete("fresh:bmkg:autogempa")
    br.opened_at = time.time(); br.failures = 3  # simulate BMKG outage (circuit open)
    d = (await client.get("/api/v1/bmkg/earthquakes")).json()
    assert d["delayed"] is True
    br.opened_at = None; br.failures = 0


async def test_live_cdse_stac(client):
    d = (await client.get("/api/v1/satellite/scenes", params={"bbox": "106.6,-6.4,107.1,-6.0", "days": 14})).json()
    assert d["source"] in ("cdse-stac-live", "cache")
    if d["source"] == "cdse-stac-live":
        assert d["count"] >= 1


async def test_rbac(client):
    assert (await client.get("/api/v1/auth/me")).status_code == 401
    cit = await login(client, "citizen")
    assert (await client.get("/api/v1/official/overview", headers=cit)).status_code == 403
    vol = await login(client, "volunteer")
    assert (await client.get("/api/v1/official/verification-queue", headers=vol)).status_code == 200
    assert (await client.post("/api/v1/official/alerts", headers=vol, json={})).status_code in (403, 422)
    off = await login(client, "official")
    assert (await client.get("/api/v1/official/overview", headers=off)).status_code == 200
    assert (await client.get("/api/v1/admin/users", headers=off)).status_code == 403
    adm = await login(client, "admin")
    assert (await client.get("/api/v1/admin/users", headers=adm)).status_code == 200
    r = await client.post("/api/v1/official/alerts", headers=off, json={"level": "siaga", "title": "x", "message_short": "x", "message_long": "x"})
    assert r.status_code == 422  # no geofence -> refused (no mass blast)


async def test_ekraf_demo_scenario(client):
    # user opts in for Kampung Melayu; outsider in Bengkulu must receive nothing
    inside = await login(client, "citizen", "Ibu Siti")
    outside = await login(client, "citizen", "Pak Budi Bengkulu")
    assert (await client.post("/api/v1/locations", headers=inside, json={"kelurahan_code": "31.75.03.1001"})).status_code == 201
    assert (await client.post("/api/v1/alerts/subscribe", headers=inside, json={"channels": {"push": True, "whatsapp": True, "email": True}, "phone": "+6281234567890"})).status_code == 200
    assert (await client.post("/api/v1/locations", headers=outside, json={"kelurahan_code": "17.71.04.1001", "radius_m": 2000})).status_code in (201, 404)
    await client.post("/api/v1/alerts/subscribe", headers=outside, json={"channels": {"push": True}})
    # citizen report placed before the satellite pass
    from mitigaze_api import db
    c = await db.fetchrow("SELECT ST_Y(centroid) lat, ST_X(centroid) lon FROM administrative_boundaries WHERE adm4='31.75.03.1001'")
    before = (await client.get("/api/v1/risk/31.75.03.1001")).json()["score"]
    t0 = time.perf_counter()
    d = (await client.post("/api/v1/satellite/trigger-demo-scene", json={"hotspot": "jakarta", "severity": 0.8})).json()
    elapsed = time.perf_counter() - t0
    assert d["status"] == "flood_detected", d
    assert elapsed < 60
    risk = [x for x in d["event"]["risk"] if x["adm4"] == "31.75.03.1001"][0]
    assert risk["components"]["sar_flood_area"] > 0 and risk["level"] in ("siaga", "bahaya")
    assert d["event"]["alerts"], d["event"]
    alert = d["event"]["alerts"][0]
    assert alert["delivery"]["recipients"] >= 1
    rows = await db.fetch("SELECT DISTINCT user_id FROM alert_deliveries WHERE alert_id=$1", alert["alert_id"])
    from mitigaze_api.security import issue_token
    out_uid = (await client.get("/api/v1/auth/me", headers=outside)).json()["id"]
    assert out_uid not in {str(r["user_id"]) for r in rows}  # zero leakage
    # report overlapping polygon -> terkonfirmasi satelit
    poly = await db.fetchrow("SELECT ST_Y(ST_PointOnSurface(geom)) lat, ST_X(ST_PointOnSurface(geom)) lon FROM flood_polygons WHERE id=$1", d["polygon_id"])
    rep = (await client.post("/api/v1/reports", headers=inside, json={"lat": poly["lat"], "lon": poly["lon"], "type": "banjir", "description": "Air setinggi lutut"})).json()
    assert rep["verified_by_satellite"] is True and rep["verification_label"] == "terkonfirmasi satelit"
    # idempotency: re-dispatching the same alert sends nothing new
    from mitigaze_api.services import alerts
    n1 = await db.fetchval("SELECT count(*) FROM alert_deliveries WHERE alert_id=$1", alert["alert_id"])
    st = await alerts.dispatch(alert["alert_id"], fast_retry=True)
    n2 = await db.fetchval("SELECT count(*) FROM alert_deliveries WHERE alert_id=$1", alert["alert_id"])
    assert n1 == n2 and st["duplicates_prevented"] >= 1
    # layers
    fc = (await client.get("/api/v1/layers/flood")).json()
    assert fc["type"] == "FeatureCollection" and fc["features"] and "Sentinel-1" in fc["metadata"]["attribution"][0]
    al = (await client.get("/api/v1/alerts", params={"kelurahan": "31.75.03.1001"})).json()
    assert al["count"] >= 1 and al["items"][0].get("evacuation_point")


async def test_family_limit_and_verify(client):
    cit = await login(client, "citizen", "Keluarga Test")
    for i in range(3):
        assert (await client.post("/api/v1/alerts/family", headers=cit, json={"name": f"A{i}", "phone": f"+62812000000{i}"})).status_code == 201
    assert (await client.post("/api/v1/alerts/family", headers=cit, json={"name": "A4", "phone": "+628120000009"})).status_code == 409
    r = (await client.post("/api/v1/reports", headers=cit, json={"lat": -3.8, "lon": 102.27, "type": "pohon_tumbang"})).json()
    assert r["status"] == "pending"
    vol = await login(client, "volunteer")
    v = await client.patch(f"/api/v1/reports/{r['id']}/verify", headers=vol, json={"status": "verified"})
    assert v.status_code == 200 and v.json()["status"] == "verified"
