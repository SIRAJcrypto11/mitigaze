"""alert-service: opt-in, geofenced, progressive multi-channel alerting (plans 04, 10, 19, 45)."""
import hashlib
import time
from datetime import datetime, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from .. import db, cache
from ..config import get_settings
from ..geo import LEVEL_RANK, DISCLAIMER, feature_collection
from ..security import Principal, current_principal, require, encrypt, pii_hash, mask_phone, decrypt
from . import notification_worker as nw

router = APIRouter(prefix="/api/v1/alerts", tags=["alerts"])
CHANNELS_BY_LEVEL = {"waspada": ["feed", "push"], "siaga": ["feed", "push", "email", "whatsapp"], "bahaya": ["feed", "push", "email", "whatsapp"]}
WIB = ZoneInfo("Asia/Jakarta")


class SubscribeIn(BaseModel):
    channels: dict[str, bool] = Field(default_factory=lambda: {"push": True, "whatsapp": False, "email": False})
    min_level: Literal["waspada", "siaga", "bahaya"] = "waspada"
    quiet_start: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    quiet_end: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    phone: str | None = Field(default=None, pattern=r"^\+?62\d{8,13}$")
    email: str | None = None


def _t(s):
    return datetime.strptime(s, "%H:%M").time() if s else None


@router.post("/subscribe")
async def subscribe(body: SubscribeIn, p: Principal = Depends(require("citizen"))):
    if not any(body.channels.get(c) for c in ("push", "whatsapp", "email")):
        raise HTTPException(422, "Pilih minimal satu channel")
    if body.phone:
        await db.execute("UPDATE users SET phone_enc=$2, phone_hash=$3 WHERE id=$1", p.user_id, encrypt(body.phone), pii_hash(body.phone))
    if body.email:
        await db.execute("UPDATE users SET email_enc=$2 WHERE id=$1 AND email_enc IS NULL", p.user_id, encrypt(body.email))
    await db.execute("""INSERT INTO alert_preferences(user_id, channels, min_level, quiet_start, quiet_end) VALUES ($1,$2,$3,$4,$5)
                        ON CONFLICT (user_id) DO UPDATE SET channels=$2, min_level=$3, quiet_start=$4, quiet_end=$5, updated_at=now()""",
                     p.user_id, {k: bool(v) for k, v in body.channels.items() if k in ("push", "whatsapp", "email")},
                     body.min_level, _t(body.quiet_start), _t(body.quiet_end))
    locs = await db.fetchval("SELECT count(*) FROM user_locations WHERE user_id=$1", p.user_id)
    return {"subscribed": True, "locations": locs, "hint": None if locs else "Tambahkan lokasi agar peringatan bisa dikirim (POST /api/v1/locations)."}


@router.delete("/subscribe")
async def unsubscribe(p: Principal = Depends(require("citizen"))):
    await db.execute("DELETE FROM alert_preferences WHERE user_id=$1", p.user_id)
    await db.execute("DELETE FROM push_subscriptions WHERE user_id=$1", p.user_id)
    return {"subscribed": False, "message": "Anda tidak akan menerima peringatan lagi."}


@router.get("/subscribe")
async def my_subscription(p: Principal = Depends(require("citizen"))):
    r = await db.fetchrow("SELECT channels, min_level, quiet_start, quiet_end FROM alert_preferences WHERE user_id=$1", p.user_id)
    fam = await db.fetch("SELECT id, name, phone_enc, opted_in FROM family_contacts WHERE user_id=$1", p.user_id)
    push = await db.fetchval("SELECT count(*) FROM push_subscriptions WHERE user_id=$1", p.user_id)
    return {"subscribed": bool(r), **(dict(r) if r else {}), "push_devices": push,
            "family": [{"id": str(x["id"]), "name": x["name"], "phone": mask_phone(decrypt(x["phone_enc"])), "opted_in": x["opted_in"]} for x in fam]}


class PushSubIn(BaseModel):
    endpoint: str = Field(pattern=r"^https://")
    keys: dict[str, str]


@router.post("/push-subscription", status_code=201)
async def push_subscription(body: PushSubIn, p: Principal = Depends(require("citizen"))):
    if "p256dh" not in body.keys or "auth" not in body.keys:
        raise HTTPException(422, "keys.p256dh dan keys.auth wajib")
    await db.execute("""INSERT INTO push_subscriptions(user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
                        ON CONFLICT (endpoint) DO UPDATE SET user_id=$1, p256dh=$3, auth=$4""",
                     p.user_id, body.endpoint, body.keys["p256dh"], body.keys["auth"])
    return {"ok": True}


@router.get("/vapid-public-key")
async def vapid_public_key():
    return {"publicKey": get_settings().vapid_public_key}


class FamilyIn(BaseModel):
    name: str = Field(max_length=80)
    phone: str = Field(pattern=r"^\+?62\d{8,13}$")


@router.post("/family", status_code=201)
async def add_family(body: FamilyIn, p: Principal = Depends(require("citizen"))):
    n = await db.fetchval("SELECT count(*) FROM family_contacts WHERE user_id=$1", p.user_id)
    if n >= 3:
        raise HTTPException(409, "Maksimal 3 kontak keluarga")
    token = hashlib.sha256(f"{p.user_id}{body.phone}{time.time()}".encode()).hexdigest()[:24]
    row = await db.fetchrow("""INSERT INTO family_contacts(user_id, name, phone_enc, phone_hash, opt_in_token) VALUES ($1,$2,$3,$4,$5)
                               ON CONFLICT (user_id, phone_hash) DO NOTHING RETURNING id""",
                            p.user_id, body.name, encrypt(body.phone), pii_hash(body.phone), token)
    if not row:
        raise HTTPException(409, "Kontak sudah terdaftar")
    return {"id": str(row["id"]), "opted_in": False, "opt_in_url": f"{get_settings().public_base_url}/keluarga/konfirmasi/{token}",
            "message": "Kontak keluarga harus mengonfirmasi opt-in sendiri sebelum menerima peringatan."}


@router.post("/family/confirm/{token}")
async def confirm_family(token: str):
    r = await db.fetchrow("UPDATE family_contacts SET opted_in=true, opt_in_token=NULL WHERE opt_in_token=$1 RETURNING id", token)
    if not r:
        raise HTTPException(404, "Token tidak valid")
    return {"opted_in": True}


@router.delete("/family/{fid}")
async def del_family(fid: str, p: Principal = Depends(require("citizen"))):
    await db.execute("DELETE FROM family_contacts WHERE id=$1 AND user_id=$2", fid, p.user_id)
    return {"deleted": True}


@router.get("")
async def list_alerts(bbox: str | None = None, kelurahan: str | None = None, lat: float | None = None, lon: float | None = None,
                      active: bool = True, limit: int = 50):
    from ..geo import parse_bbox
    b = parse_bbox(bbox)
    rows = await db.fetch(
        """SELECT a.id, a.level, a.hazard, a.title, a.body, a.message_short, a.message_long, a.kelurahan_codes, a.starts_at, a.ends_at,
                  a.source, a.sequence, a.metadata, ST_AsGeoJSON(a.geom)::json geometry,
                  CASE WHEN $6::float IS NULL THEN NULL ELSE ST_Distance(a.geom::geography, ST_SetSRID(ST_MakePoint($6,$5),4326)::geography) END distance_m,
                  e.name evac_name, ST_Y(e.geom) evac_lat, ST_X(e.geom) evac_lon
           FROM alerts a LEFT JOIN evacuation_points e ON e.id=a.evacuation_point_id
           WHERE (NOT $7 OR a.ends_at IS NULL OR a.ends_at > now())
             AND ($1::float IS NULL OR a.geom && ST_MakeEnvelope($1,$2,$3,$4,4326))
             AND ($8::text IS NULL OR $8 = ANY(a.kelurahan_codes))
           ORDER BY CASE a.level WHEN 'bahaya' THEN 0 WHEN 'siaga' THEN 1 ELSE 2 END, distance_m NULLS LAST, a.created_at DESC LIMIT $9""",
        *(b or (None,) * 4), lat, lon, active, kelurahan, min(limit, 200))
    items = []
    for r in rows:
        d = dict(r)
        if d.pop("evac_name"):
            d["evacuation_point"] = {"name": r["evac_name"], "lat": d.pop("evac_lat"), "lon": d.pop("evac_lon")}
        else:
            d.pop("evac_lat"); d.pop("evac_lon")
        items.append(d)
    lv = {"waspada": 1, "siaga": 2, "bahaya": 3}
    for d in items:
        d["level_num"] = lv.get(d["level"], 0)
    compact = [{"id": str(d["id"]), "level": d["level"], "level_num": d["level_num"], "title": d["title"],
                "area_km2": (d.get("metadata") or {}).get("area_km2"), "confidence": (d.get("metadata") or {}).get("confidence"),
                "kelurahan": (d.get("metadata") or {}).get("kelurahan"), "detected_at": d["starts_at"],
                "source": "sentinel-1" if (d.get("metadata") or {}).get("polygon_id") else ("bmkg" if d["hazard"] == "earthquake" else d["source"])} for d in items]
    return {"alerts": compact, "items": items, "count": len(items), "disclaimer": DISCLAIMER,
            "empty_message": None if items else "Tidak ada peringatan aktif"}


def _in_quiet(start, end) -> bool:
    if not start or not end:
        return False
    now = datetime.now(WIB).time()
    return start <= now < end if start < end else (now >= start or now < end)


async def nearest_evac(geom_json: str | None, codes: list[str]):
    return await db.fetchrow(
        """SELECT e.id, e.name, ST_Y(e.geom) lat, ST_X(e.geom) lon FROM evacuation_points e WHERE e.active
           ORDER BY e.geom <-> COALESCE(ST_Centroid(ST_SetSRID(ST_GeomFromGeoJSON($1),4326)),
             (SELECT centroid FROM administrative_boundaries WHERE adm4 = ANY($2) LIMIT 1)) LIMIT 1""", geom_json, codes)


async def create_and_dispatch(*, level: str, hazard: str, title: str, message_short: str, message_long: str,
                              geom_json: str | None, kelurahan_codes: list[str], source: str = "system",
                              created_by=None, metadata=None, hours: int = 6, fast_retry: bool = False):
    if not geom_json and not kelurahan_codes:
        raise HTTPException(422, "Alert wajib punya geofence (geom atau kelurahan_codes). Tidak ada blast massal.")
    t0 = time.perf_counter()
    evac = await nearest_evac(geom_json, kelurahan_codes) if LEVEL_RANK[level] >= LEVEL_RANK["siaga"] else None
    prev = await db.fetchrow("""SELECT id, sequence FROM alerts WHERE hazard=$1 AND kelurahan_codes && $2::text[] AND (ends_at IS NULL OR ends_at > now())
                                ORDER BY created_at DESC LIMIT 1""", hazard, kelurahan_codes or ["-"])
    seq = (prev["sequence"] + 1) if prev else 1
    if evac:
        message_long += f" Titik evakuasi terdekat: {evac['name']}."
    alert = await db.fetchrow(
        """INSERT INTO alerts(level, hazard, title, body, message_short, message_long, geom, kelurahan_codes, ends_at, source,
                              created_by, sequence, parent_alert_id, evacuation_point_id, metadata)
           VALUES ($1,$2,$3,$5,$4,$5, CASE WHEN $6::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($6),4326) END,
                   $7, now() + make_interval(hours => $8), $9, $10, $11, $12, $13, $14) RETURNING id, created_at""",
        level, hazard, title, message_short, message_long + " " + "Informasi tambahan. Ikuti arahan resmi setempat.",
        geom_json, kelurahan_codes, hours, source, created_by, seq, prev["id"] if prev else None, evac["id"] if evac else None, metadata or {})
    stats = await dispatch(str(alert["id"]), fast_retry=fast_retry)
    stats["dispatch_ms"] = round((time.perf_counter() - t0) * 1000)
    return {"alert_id": str(alert["id"]), "level": level, "sequence": seq, "evacuation_point": evac["name"] if evac else None, "delivery": stats}


async def recipients(alert_id: str):
    """Geofence-only: users whose saved location is within their radius of the alert geometry, or in listed kelurahan."""
    return await db.fetch(
        """SELECT DISTINCT ON (u.id) u.id user_id, u.email_enc, u.phone_enc, u.display_name, p.channels, p.min_level, p.quiet_start, p.quiet_end,
                  ul.kelurahan_code, ab.kelurahan
           FROM alerts a JOIN user_locations ul ON (
                (a.geom IS NOT NULL AND ST_DWithin(ul.geom::geography, a.geom::geography, ul.radius_m))
                OR (ul.kelurahan_code = ANY(a.kelurahan_codes)))
           JOIN users u ON u.id = ul.user_id JOIN alert_preferences p ON p.user_id = u.id
           LEFT JOIN administrative_boundaries ab ON ab.adm4 = ul.kelurahan_code
           WHERE a.id = $1""", alert_id)


def _ikey(alert_id, target, channel) -> str:
    bucket = int(time.time() // 3600)
    return hashlib.sha256(f"{alert_id}|{target}|{channel}|{bucket}".encode()).hexdigest()


async def _new_delivery(alert_id, user_id, channel, family_id=None):
    key = _ikey(alert_id, family_id or user_id, channel)
    if not await cache.setnx(f"idem:{key}", 86400):
        return None
    return await db.fetchval("""INSERT INTO alert_deliveries(alert_id, user_id, family_contact_id, channel, idempotency_key)
                                VALUES ($1,$2,$3,$4,$5) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id""",
                             alert_id, user_id, family_id, channel, key)


async def dispatch(alert_id: str, fast_retry: bool = False) -> dict:
    a = await db.fetchrow("SELECT id, level, title, message_short, message_long, kelurahan_codes FROM alerts WHERE id=$1", alert_id)
    base = get_settings().public_base_url
    stats = {"recipients": 0, "by_channel": {}, "skipped_quiet_hours": 0, "fallbacks": 0, "duplicates_prevented": 0}

    def bump(ch, status):
        stats["by_channel"].setdefault(ch, {}).setdefault(status, 0)
        stats["by_channel"][ch][status] += 1

    for r in await recipients(alert_id):
        if LEVEL_RANK[a["level"]] < LEVEL_RANK[r["min_level"]]:
            continue
        if a["level"] != "bahaya" and _in_quiet(r["quiet_start"], r["quiet_end"]):
            stats["skipped_quiet_hours"] += 1
            continue
        stats["recipients"] += 1
        wanted = [c for c in CHANNELS_BY_LEVEL[a["level"]] if c == "feed" or r["channels"].get(c)]
        payload = {"title": a["title"], "body": a["message_short"], "level": a["level"], "url": f"{base}/alerts/{alert_id}", "alert_id": alert_id}
        area = r["kelurahan"] or "wilayah Anda"
        need_fallback = False
        for ch in wanted:
            did = await _new_delivery(alert_id, r["user_id"], ch)
            if did is None:
                stats["duplicates_prevented"] += 1
                continue
            if ch == "feed":
                await db.execute("UPDATE alert_deliveries SET status='sent', sent_at=now(), attempts=1 WHERE id=$1", did)
                status = "sent"
            elif ch == "push":
                status = await nw.deliver(did, lambda uid=r["user_id"]: nw.send_push(uid, payload), fast=fast_retry)
            elif ch == "email":
                email = nw.email_of(r["email_enc"])
                if not email:
                    await db.execute("UPDATE alert_deliveries SET status='failed', error='no_email' WHERE id=$1", did); status = "failed"
                else:
                    status = await nw.deliver(did, lambda e=email: nw.send_email(e, f"[MitiGaze {a['level'].upper()}] {a['title']}",
                                              f"{a['message_long']}\n\nPeta: {payload['url']}\n\n{DISCLAIMER}"), fast=fast_retry)
            else:
                phone = decrypt(r["phone_enc"]) if r["phone_enc"] else None
                if not phone:
                    await db.execute("UPDATE alert_deliveries SET status='failed', error='no_phone' WHERE id=$1", did); status = "failed"
                else:
                    status = await nw.deliver(did, lambda ph=phone: nw.send_whatsapp(ph, a["level"], [r["display_name"] or "Warga", area, a["message_short"], payload["url"]]), fast=fast_retry)
                if status != "sent":
                    need_fallback = True
            bump(ch, status)
        if need_fallback:  # WhatsApp failed -> ensure push + email attempted (plan 44)
            stats["fallbacks"] += 1
            for ch in ("push", "email"):
                if ch not in wanted:
                    did = await _new_delivery(alert_id, r["user_id"], ch)
                    if did:
                        st = await (nw.deliver(did, lambda uid=r["user_id"]: nw.send_push(uid, payload), fast=fast_retry) if ch == "push" else
                                    nw.deliver(did, lambda e=nw.email_of(r["email_enc"]) or "": nw.send_email(e, a["title"], a["message_long"]) if e else nw.send_email("", "", ""), fast=fast_retry))
                        bump(ch + "_fallback", st)
        if LEVEL_RANK[a["level"]] >= LEVEL_RANK["siaga"]:
            for fam in await db.fetch("SELECT id, phone_enc FROM family_contacts WHERE user_id=$1 AND opted_in", r["user_id"]):
                did = await _new_delivery(alert_id, r["user_id"], "whatsapp", fam["id"])
                if did:
                    st = await nw.deliver(did, lambda ph=decrypt(fam["phone_enc"]): nw.send_whatsapp(ph, a["level"], ["Keluarga", area, a["message_short"], payload["url"]]), fast=fast_retry)
                    bump("whatsapp_family", st)
    return stats


async def auto_alert_from_risk(adm4: str, risk: dict, polygon_id: str | None = None):
    """Progressive alert (plan 71) with concise copy (plans 65/69) and embedded AI brief (plans 54-55)."""
    k = await db.fetchrow("SELECT kelurahan, ST_AsGeoJSON(geom) g FROM administrative_boundaries WHERE adm4=$1", adm4)
    level = risk["level"]
    poly = await db.fetchrow("SELECT ST_AsGeoJSON(geom) g, area_km2, confidence FROM flood_polygons WHERE id=$1", polygon_id) if polygon_id else None
    geom = poly["g"] if poly else k["g"]
    ai = risk.get("ai") or {}
    name = k["kelurahan"]
    if level == "waspada":
        short, title = f"Waspada · {name}: hujan meningkat.", f"Waspada — {name}"
    elif level == "siaga":
        short, title = f"Siaga · {name}: genangan terdeteksi satelit.", f"Genangan terdeteksi — {name}"
    else:
        short, title = f"Bahaya · {name}: evakuasi sekarang.", f"Bahaya — {name}"
    parts = []
    if poly:
        parts.append(f"{round(float(poly['area_km2']), 1)} km² · Confidence {round(100 * float(poly['confidence']))}% · Sentinel-1.")
    if ai.get("headline"):
        parts.append(ai["headline"] + ".")
    parts.append((ai.get("recommendation") or ("Evakuasi ke titik terdekat" if level == "bahaya" else "Siapkan dokumen penting")) + ".")
    long_ = " ".join(parts)
    return await create_and_dispatch(level=level, hazard="flood", title=title,
                                     message_short=short, message_long=long_, geom_json=geom, kelurahan_codes=[adm4],
                                     metadata={"risk_score": risk["score"], "polygon_id": polygon_id, "trigger": "flood.polygon.created", "kelurahan": name,
                                               "area_km2": round(float(poly["area_km2"]), 2) if poly else None,
                                               "confidence": round(float(poly["confidence"]), 2) if poly else None,
                                               "level_num": {"waspada": 1, "siaga": 2, "bahaya": 3}.get(level, 0),
                                               "ai": {x: ai.get(x) for x in ("headline", "recommendation", "actions", "forecast_hours", "trend", "mode", "generated_at")} if ai else None})


async def auto_alert_from_quake(q: dict):
    m = q["magnitude"]
    level = "bahaya" if m >= 6.5 else "siaga"
    radius_km = 150 if m < 6 else 250
    geom = await db.fetchval("SELECT ST_AsGeoJSON(ST_Buffer(ST_SetSRID(ST_MakePoint($1,$2),4326)::geography, $3)::geometry)", q["lon"], q["lat"], radius_km * 1000)
    return await create_and_dispatch(level=level, hazard="earthquake", title=f"Gempa M{m} — {q.get('location') or ''}"[:120],
                                     message_short=f"Gempa M{m} terasa di sekitar Anda. {q.get('tsunami_potential') or ''}"[:200],
                                     message_long=f"BMKG: Gempa M{m}, kedalaman {q['depth_km']} km, {q.get('location')}. Jauhi bangunan rapuh.",
                                     geom_json=geom, kelurahan_codes=[], metadata={"bmkg_event_id": q["event_id"], "trigger": "bmkg.earthquake.detected"}, hours=3)
