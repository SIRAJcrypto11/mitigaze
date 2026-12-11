"""user-service: magic link + demo quick-login, JWT role claim, account deletion (plans 07, 17, 22)."""
import hashlib
import secrets
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from .. import db
from ..config import get_settings
from ..security import Principal, require, issue_token, encrypt, decrypt, pii_hash, mask_email, mask_phone
from . import notification_worker as nw

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class MagicIn(BaseModel):
    email: EmailStr


@router.post("/magic-link")
async def magic_link(body: MagicIn):
    s = get_settings()
    token = secrets.token_urlsafe(32)
    await db.execute("INSERT INTO magic_links(token_hash, email_hash, email_enc, expires_at) VALUES ($1,$2,$3, now() + interval '15 minutes')",
                     hashlib.sha256(token.encode()).hexdigest(), pii_hash(body.email), encrypt(body.email))
    link = f"{s.public_base_url}/masuk?token={token}"
    try:
        await nw.send_email(body.email, "Masuk ke MitiGaze", f"Klik untuk masuk (berlaku 15 menit): {link}")
        return {"sent": True, "to": mask_email(body.email)}
    except nw.NotConfigured:
        if s.demo_mode:
            return {"sent": False, "demo": True, "token": token, "to": mask_email(body.email), "notice": "Mode demo: penyedia email belum dikonfigurasi."}
        raise HTTPException(503, "Email belum dikonfigurasi")


class VerifyIn(BaseModel):
    token: str


@router.post("/verify")
async def verify(body: VerifyIn):
    row = await db.fetchrow("""UPDATE magic_links SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now()
                               RETURNING email_hash, email_enc""", hashlib.sha256(body.token.encode()).hexdigest())
    if not row:
        raise HTTPException(401, "Link tidak valid atau kedaluwarsa")
    u = await db.fetchrow("""INSERT INTO users(email_enc, email_hash) VALUES ($1,$2)
                             ON CONFLICT (email_hash) DO UPDATE SET email_enc=EXCLUDED.email_enc RETURNING id, role""",
                          row["email_enc"], row["email_hash"])
    return {"access_token": issue_token(str(u["id"]), u["role"]), "token_type": "bearer", "role": u["role"]}


DEMO_USERS = {"citizen": "Warga Demo", "volunteer": "Relawan RT Demo", "official": "Petugas BPBD Demo", "admin": "Admin MitiGaze"}


class DemoIn(BaseModel):
    role: Literal["citizen", "volunteer", "official", "admin"]
    name: str | None = None


@router.post("/demo-login")
async def demo_login(body: DemoIn):
    if not get_settings().demo_mode:
        raise HTTPException(404, "Not found")
    email = f"demo-{body.role}@mitigaze.demo" if not body.name else f"demo-{body.role}-{pii_hash(body.name)[:8]}@mitigaze.demo"
    u = await db.fetchrow("""INSERT INTO users(email_enc, email_hash, role, display_name) VALUES ($1,$2,$3,$4)
                             ON CONFLICT (email_hash) DO UPDATE SET role=EXCLUDED.role RETURNING id, role""",
                          encrypt(email), pii_hash(email), body.role, body.name or DEMO_USERS[body.role])
    return {"access_token": issue_token(str(u["id"]), u["role"]), "token_type": "bearer", "role": u["role"], "user_id": str(u["id"])}


@router.get("/me")
async def me(p: Principal = Depends(require("citizen"))):
    u = await db.fetchrow("SELECT id, email_enc, phone_enc, display_name, role, region_codes, created_at FROM users WHERE id=$1", p.user_id)
    if not u:
        raise HTTPException(404, "User tidak ada")
    prefs = await db.fetchrow("SELECT channels, min_level, quiet_start, quiet_end FROM alert_preferences WHERE user_id=$1", p.user_id)
    return {"id": str(u["id"]), "role": u["role"], "display_name": u["display_name"], "email": mask_email(decrypt(u["email_enc"])),
            "phone": mask_phone(decrypt(u["phone_enc"])), "region_codes": u["region_codes"], "preferences": dict(prefs) if prefs else None}


@router.delete("/me")
async def delete_me(p: Principal = Depends(require("citizen"))):
    await db.execute("DELETE FROM users WHERE id=$1", p.user_id)
    return {"deleted": True, "message": "Akun dan seluruh data Anda telah dihapus."}
