# MitiGaze API (FastAPI + PostGIS)

Backend for MitiGaze: live BMKG data, Copernicus CDSE STAC search, SAR flood pipeline, risk engine (0.35 rain + 0.30 SAR + 0.20 reports + 0.15 history), silent report verification and progressive geofenced alerting.

## Local run
```bash
sudo pg_ctlcluster 17 main start && sudo service redis-server start
cd apps/api
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env   # DATABASE_URL, REDIS_URL, JWT_SECRET, VAPID paths
.venv/bin/python -m mitigaze_api.migrate && .venv/bin/python seed/seed.py
.venv/bin/uvicorn mitigaze_api.main:app --host 127.0.0.1 --port 8000
```
Tests: .venv/bin/pytest -q (uses the mitigaze_test database).

## Endpoints (/api/v1)
auth (magic-link, verify, demo-login, me) · locations · bmkg (earthquakes, weather, nowcast) · satellite (scenes, trigger-demo-scene) · risk/{adm4} · reports · alerts (+subscribe, push, family) · layers (flood, earthquakes, reports, evacuation, risk-zones) · official/* · admin/users · /health, /health/deep.

## Honest labelling
- Sigma0 backscatter is simulated but tied to a real CDSE STAC scene ID; kelurahan boundaries are ~1 km approximations.
- Email/WhatsApp report provider_not_configured until providers are set; Web Push uses VAPID (private key never committed; secrets/ is git-ignored).

## Production
Root docker-compose.yml (PostGIS, Redis, API) and apps/api/Dockerfile.
