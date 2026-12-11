#!/usr/bin/env bash
# MitiGaze 30-minute healthcheck + safe local recovery. Prints one status line per check; exit 1 if anything is still down.
# Local services (box): Postgres 17 + PostGIS, Redis, FastAPI (127.0.0.1:8000). Edge: Cloudflare Worker API + Pages.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EDGE_API="${EDGE_API:-https://mitigaze-api.snishop.workers.dev}"
PAGES="${PAGES:-https://mitigaze.pages.dev}"
FAIL=0
ok()   { echo "OK   $1"; }
bad()  { echo "FAIL $1"; FAIL=1; }
fix()  { echo "FIX  $1"; }
http() { curl -s -o /dev/null -m "${2:-15}" -w '%{http_code}' "$1" 2>/dev/null || echo 000; }

# Postgres
if pg_isready -q -h 127.0.0.1 -p 5432; then ok postgres; else
  fix "postgres restart"; sudo -n pg_ctlcluster 17 main start 2>/dev/null || sudo -n service postgresql start >/dev/null 2>&1; sleep 3
  pg_isready -q -h 127.0.0.1 -p 5432 && ok "postgres (recovered)" || bad postgres; fi

# Redis
if [ "$(redis-cli -h 127.0.0.1 ping 2>/dev/null)" = PONG ]; then ok redis; else
  fix "redis restart"; sudo -n service redis-server start >/dev/null 2>&1 || (redis-server --daemonize yes >/dev/null 2>&1); sleep 2
  [ "$(redis-cli -h 127.0.0.1 ping 2>/dev/null)" = PONG ] && ok "redis (recovered)" || bad redis; fi

# FastAPI (reference backend)
if [ "$(http http://127.0.0.1:8000/health 5)" = 200 ]; then ok fastapi; else
  fix "fastapi restart"
  if [ -f "$ROOT/api.pid" ] && kill -0 "$(cat "$ROOT/api.pid")" 2>/dev/null; then kill "$(cat "$ROOT/api.pid")" 2>/dev/null; sleep 2; fi
  ( cd "$ROOT/apps/api" && set -a && { [ -f "$ROOT/.env" ] && . "$ROOT/.env"; [ -f .env ] && . ./.env; } ; set +a
    nohup python3 -m uvicorn mitigaze_api.main:app --host 127.0.0.1 --port 8000 >> "$ROOT/api.log" 2>&1 & echo $! > "$ROOT/api.pid" )
  for i in 1 2 3 4 5 6 7 8 9 10; do [ "$(http http://127.0.0.1:8000/health 3)" = 200 ] && break; sleep 2; done
  [ "$(http http://127.0.0.1:8000/health 5)" = 200 ] && ok "fastapi (recovered)" || bad fastapi; fi

# Edge API (Cloudflare Worker). GET /living/status also drives the living loop (free plan has no spare cron slot).
[ "$(http "$EDGE_API/health")" = 200 ] && ok "edge-api $EDGE_API" || bad "edge-api $EDGE_API"
DEEP=$(curl -s -m 25 "$EDGE_API/health/deep" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d["status"], ",".join(c["name"] for c in d["checks"] if not c["ok"]) or "-")' 2>/dev/null || echo "unreachable")
case "$DEEP" in ok*|degraded*) ok "edge-api deep: $DEEP";; *) bad "edge-api deep: $DEEP";; esac
curl -s -o /dev/null -m 20 "$EDGE_API/api/v1/living/status" || true

# Pages
for p in / /alerts/ /lapor/ /manifest.webmanifest; do [ "$(http "$PAGES$p")" = 200 ] && ok "pages $p" || bad "pages $p"; done

exit $FAIL
