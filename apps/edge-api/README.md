# MitiGaze edge API (Cloudflare Worker, free tier)

Permanent HTTPS staging API: **https://mitigaze-api.snishop.workers.dev**. Free plan only, no DNS changes.

It implements the same `/api/v1/*`, `/health` and `/health/deep` contract as `apps/api` (FastAPI + PostGIS). That FastAPI stack stays the reference backend for a VPS deploy with `docker compose up`.

| Area | Edge implementation |
|---|---|
| BMKG | Live TEWS quake feeds and the prakiraan-cuaca weather feed (redirects followed), with a circuit breaker and stale-while-revalidate cache |
| Sentinel-1 | Live Copernicus CDSE STAC search. Flood polygons come from a deterministic generator: simulated sigma0 tied to the real scene ID, labelled honestly |
| Geofence | Haversine plus point-in-polygon with a 150 m tolerance. Reports inside the polygon are verified silently by satellite |
| Risk | Plan 21: 0.35 rain + 0.30 SAR + 0.20 reports + 0.15 history. Thresholds 30 / 60 / 80 |
| AI | SNI Jaga OpenAI-compatible adapter when `LLM_ENABLED=1` + `LLM_API_URL` / `LLM_API_KEY` are set. Otherwise the deterministic "Mode Resilien" fallback |
| Living system | `/living/status`. The loop runs on requests (at most every 15 min) and is pinged by `scripts/healthcheck_and_recover.sh` |
| Alerts | Progressive levels 0–3, auto-alert at siaga/bahaya, de-escalation by officials, family opt-in |
| Demo | `POST /api/v1/satellite/trigger-demo-scene` runs the full EKRAF scenario |

Storage is a SQLite-backed Durable Object (`MitiStore`, free plan) running the exact SQL in `schema.sql`. The account's free D1 quota of 10 databases is fully used by other projects. The account has also hit the free limit of 5 cron triggers, so there is no cron.

Known limits: Web Push, WhatsApp and email are not sent from the edge; deliveries are reported as `queued` / `provider_not_configured`. Demo-login is capped at the `official` role, and an admin request is downgraded.

```bash
npx wrangler deploy                      # from apps/edge-api
openssl rand -hex 32 | npx wrangler secret put JWT_SECRET
```
