"""Wave 2.5: Agentic AI layer (54-56), privacy (75), living system (58/73), progressive alert + de-escalation (71),
report verification flow (72), API shapes (78), flows (79) and concrete test cases (80), error copy (81)."""
import json
import pytest
from .conftest import login

JKT = "31.75.03.1001"
BKL = "17.71.03.1001"


async def _demo(client, hotspot="jakarta"):
    h = await login(client, "citizen", "Demo AI")
    r = await client.post("/api/v1/satellite/trigger-demo-scene", json={"hotspot": hotspot, "severity": 0.8, "simulate_heavy_rain": True}, headers=h)
    assert r.status_code == 200, r.text
    return r.json(), h


async def test_ai_status_defaults_to_resilient_mode(client, monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    s = (await client.get("/api/v1/ai/status")).json()
    assert s["enabled"] is False and s["mode"] == "deterministic_fallback" and s["label"] == "Mode Resilien"


async def test_ai_brief_schema_fallback(client, monkeypatch):
    monkeypatch.setenv("LLM_ENABLED", "0")
    b = (await client.post("/api/v1/ai/analyze", json={"adm4": BKL})).json()
    for k in ("risk_level", "alert_level", "confidence", "forecast_hours", "trajectory", "factors", "headline", "recommendation", "actions",
              "reasoning_summary", "deescalation", "mode", "label", "generated_at"):
        assert k in b, k
    assert b["mode"] == "deterministic_fallback" and b["label"] == "Rekomendasi AI"
    assert [p["h"] for p in b["trajectory"]] == [1, 2, 3, 4, 5, 6]
    assert 0 <= b["confidence"] <= 1 and len(b["headline"]) <= 70 and 3 <= len(b["actions"]) <= 4
    assert abs(sum(f["weight"] for f in b["factors"]) - 1.0) < 1e-9


def test_pii_sanitizer():
    from mitigaze_api.services.ai_agent import sanitize
    out = sanitize({"email": "a@b.com", "user_id": "x", "lat": -6.2, "lon": 106.8, "phone": "0812",
                    "nested": [{"description": "Hubungi 0812-3456-7890 atau siti@mail.com di -6.20881, 106.84561 id 3f2b9c1e-1111-2222-3333-444455556666"}],
                    "risk": {"score": 70}})
    s = json.dumps(out)
    assert "email" not in out and "user_id" not in out and "lat" not in out and "phone" not in out
    assert "@" not in s and "0812" not in s and "106.84561" not in s and "3f2b9c1e" not in s
    assert out["risk"]["score"] == 70


async def test_gateway_live_contract_and_no_pii(client, monkeypatch):
    from mitigaze_api.services import ai_agent
    captured = {}

    async def fake(method, url, *, br, retries, timeout, json, headers):
        captured.update(method=method, url=url, body=json, headers=headers)
        return {"choices": [{"message": {"content": '{"headline": "<b>Risiko naik</b> dalam 2 jam", "recommendation": "Siapkan dokumen penting", '
                                                    '"actions": ["Isi daya ponsel", "Cek rute evakuasi", "Bantu lansia"], "reasoning_summary": "Hujan lebat.", '
                                                    '"confidence": 0.81, "forecast_hours": 2, "risk_level": "normal"}'}}]}
    monkeypatch.setenv("LLM_ENABLED", "1")
    monkeypatch.setenv("LLM_API_URL", "https://gateway.example.test/v1/chat/completions")
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setenv("LLM_MODEL", "local")
    monkeypatch.setattr(ai_agent, "request_json", fake)
    ai_agent._cache.clear()
    b = await ai_agent.brief(BKL, use_cache=False)
    assert b["mode"] == "gateway_live" and b["model"] == "local"
    assert b["headline"] == "Risiko naik dalam 2 jam"  # HTML stripped
    assert captured["method"] == "POST" and captured["headers"]["Authorization"] == "Bearer test-key"
    assert captured["body"]["model"] == "local" and captured["body"]["messages"][0]["role"] == "system"
    sent = json.dumps(captured["body"])
    for bad in ("user_id", "email", "phone", '"lat"', '"lon"', "geom"):
        assert bad not in sent


async def test_gateway_failure_falls_back(client, monkeypatch):
    from mitigaze_api.services import ai_agent

    async def boom(*a, **k):
        raise ConnectionError("down")
    monkeypatch.setenv("LLM_ENABLED", "1")
    monkeypatch.setenv("LLM_API_URL", "https://gateway.example.test/v1/chat/completions")
    monkeypatch.setattr(ai_agent, "request_json", boom)
    b = await ai_agent.brief(BKL, use_cache=False)
    assert b["mode"] == "deterministic_fallback" and b["fallback_reason"] == "gateway_unavailable" and b["headline"]


async def test_normal_status_and_api_shape(client):
    # 80: "Saat tidak ada ancaman, status menampilkan Normal"; 78: GET /status shape + X-Correlation-ID
    r = await client.get("/api/v1/status", params={"adm4": BKL})
    d = r.json()
    assert r.headers.get("x-correlation-id")
    assert set(["area", "level", "message", "last_updated"]) <= set(d)
    assert d["level"] == "normal" and d["message"] == "Tidak ada peringatan aktif"


async def test_flood_flow_alert_card_ai_and_overview_count(client):
    # 79 alert escalation: Sentinel -> risk -> AI -> alert; 80: card has area + confidence
    d, _ = await _demo(client)
    risk = (await client.get(f"/api/v1/risk/{JKT}")).json()
    assert risk["ai"]["mode"] in ("deterministic_fallback", "gateway_live") and len(risk["ai"]["trajectory"]) == 6
    al = (await client.get("/api/v1/alerts", params={"kelurahan": JKT})).json()
    card = next(a for a in al["alerts"] if a["source"] == "sentinel-1")
    assert card["area_km2"] > 0 and 0 < card["confidence"] <= 1 and card["kelurahan"]
    assert len(al["items"][0]["message_short"]) <= 80
    st = (await client.get(f"/api/v1/area/{JKT}/status")).json()
    assert st["level_num"] >= 2
    # Wave 2 bug: overview 72h polygon count must match the flood layer
    off = await login(client, "official")
    ov = (await client.get("/api/v1/official/overview", headers=off)).json()
    layer = (await client.get("/api/v1/layers/flood")).json()
    assert ov["flood_polygons_72h"]["n"] == len(layer["features"]) > 0


async def test_deescalation(client):
    off = await login(client, "official")
    await _demo(client)
    r = await client.post(f"/api/v1/area/{JKT}/deescalate", json={"to_level": "normal", "note": "Air surut"}, headers=off)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["ended_alerts"] and d["to_level"] == "normal"
    assert (await client.get("/api/v1/alerts", params={"kelurahan": JKT})).json()["count"] == 0 or all(
        a["hazard"] != "flood" for a in (await client.get("/api/v1/alerts", params={"kelurahan": JKT})).json()["items"])
    h = (await client.get(f"/api/v1/area/{JKT}/history")).json()["items"]
    assert h[0]["direction"] == "deescalate" and h[0]["to_level"] == "normal"
    cit = await login(client, "citizen")
    assert (await client.post(f"/api/v1/area/{JKT}/deescalate", json={}, headers=cit)).status_code == 403


async def test_report_flow_badges_ai_and_idor(client):
    # 80: send without photo -> "Menunggu"; after verification badge changes; other user cannot read timeline
    a = await login(client, "citizen", "Pelapor A")
    r = await client.post("/api/v1/reports", json={"type": "flood", "lat": -3.80, "lon": 102.27, "description": "Air setinggi lutut di jalan utama", "photo_urls": []}, headers=a)
    assert r.status_code == 201, r.text
    rep = r.json()
    assert rep["message"] == "Laporan diterima" and rep["status"] == "pending" and rep["verification_status"] == "menunggu" and rep["status_label"] == "Menunggu"
    assert rep["ai_assessment"]["label"] == "Rekomendasi AI" and rep["ai_assessment"]["verdict"] in ("kuat", "perlu_tinjau", "meragukan")
    mine = (await client.get("/api/v1/reports/mine", headers=a)).json()
    assert any(x["id"] == rep["id"] for x in mine["items"]) and "user_id" not in mine["items"][0]
    b = await login(client, "citizen", "Pelapor B")
    assert (await client.get(f"/api/v1/reports/{rep['id']}/timeline", headers=b)).status_code == 403
    v = await login(client, "volunteer")
    r2 = await client.patch(f"/api/v1/reports/{rep['id']}/verify", json={"status": "verified", "note": "dicek"}, headers=v)
    assert r2.json()["verification_status"] == "terverifikasi_relawan"
    tl = (await client.get(f"/api/v1/reports/{rep['id']}/timeline", headers=a)).json()["items"]
    assert [e["to_status"] for e in tl] == ["menunggu", "terverifikasi_relawan"]


async def test_report_satellite_badge(client):
    d, h = await _demo(client, "bekasi")
    layer = (await client.get("/api/v1/layers/flood")).json()
    f = next(x for x in layer["features"] if x["id"] == d["polygon_id"])
    lon, lat = f["geometry"]["coordinates"][0][0][0]
    rep = (await client.post("/api/v1/reports", json={"type": "banjir", "lat": lat, "lon": lon, "description": "Air sepinggang"}, headers=h)).json()
    assert rep["verification_status"] == "terkonfirmasi_satelit" and rep["status_label"] == "Terkonfirmasi Satelit"


async def test_non_image_rejected_and_rate_limit(client):
    a = await login(client, "citizen", "Spammer")
    bad = await client.post("/api/v1/reports", json={"type": "banjir", "lat": -3.8, "lon": 102.27, "photo_urls": ["https://x.test/evil.svg"]}, headers=a)
    assert bad.status_code == 422
    codes = []
    for i in range(12):
        r = await client.post("/api/v1/reports", json={"type": "lainnya", "lat": -3.8, "lon": 102.27, "description": f"tes {i}"}, headers=a)
        codes.append(r.status_code)
    assert codes.count(201) == 10 and codes[-1] == 429
    assert r.json()["detail"] == "Terlalu banyak percobaan. Tunggu sebentar."


async def test_living_status(client):
    s = (await client.get("/api/v1/living/status")).json()
    for k in ("heartbeat_at", "uptime_s", "sources", "ai", "active_alerts_total", "verified_reports_24h", "flood_polygons_72h", "dlq_size"):
        assert k in s, k
    keys = {x["key"]: x for x in s["sources"]}
    assert set(keys) == {"bmkg", "sentinel", "ai"} and keys["ai"]["mode"] in ("deterministic_fallback", "gateway_live")
    assert keys["sentinel"]["last_sync"]  # STAC scenes stored by the demo flow
    d = (await client.get("/api/v1/ai/insight/daily")).json()
    assert d["label"] == "Rekomendasi AI" and d["focus"]
