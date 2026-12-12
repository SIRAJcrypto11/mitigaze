"""JWT auth with role claim, PII encryption + masking (plans 07, 22)."""
import base64
import hashlib
import hmac
import time
import uuid
import jwt
from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException, Request
from .config import get_settings

ROLES = ["public", "citizen", "volunteer", "official", "admin"]
RANK = {r: i for i, r in enumerate(ROLES)}


def _fernet() -> Fernet:
    s = get_settings()
    key = s.pii_key or base64.urlsafe_b64encode(hashlib.sha256(("pii:" + s.jwt_secret).encode()).digest()).decode()
    return Fernet(key.encode())


def encrypt(v: str | None) -> str | None:
    return _fernet().encrypt(v.encode()).decode() if v else None


def decrypt(v: str | None) -> str | None:
    return _fernet().decrypt(v.encode()).decode() if v else None


def pii_hash(v: str) -> str:
    return hmac.new(get_settings().jwt_secret.encode(), v.strip().lower().encode(), hashlib.sha256).hexdigest()


def mask_email(e: str | None) -> str | None:
    if not e or "@" not in e:
        return None
    u, d = e.split("@", 1)
    return (u[0] + "***@" + d) if u else "***@" + d


def mask_phone(p: str | None) -> str | None:
    if not p:
        return None
    return p[:4] + "****" + p[-3:] if len(p) > 7 else "****"


def issue_token(user_id: str, role: str) -> str:
    s = get_settings()
    now = int(time.time())
    return jwt.encode({"sub": str(user_id), "role": role, "iat": now, "exp": now + s.jwt_ttl_minutes * 60,
                       "jti": uuid.uuid4().hex}, s.jwt_secret, algorithm="HS256")


class Principal:
    def __init__(self, user_id: str | None, role: str):
        self.user_id, self.role = user_id, role

    def at_least(self, role: str) -> bool:
        return RANK[self.role] >= RANK[role]


def current_principal(request: Request) -> Principal:
    h = request.headers.get("authorization", "")
    if not h.lower().startswith("bearer "):
        return Principal(None, "public")
    try:
        p = jwt.decode(h[7:], get_settings().jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Token tidak valid atau kedaluwarsa")
    role = p.get("role", "citizen")
    if role not in RANK:
        raise HTTPException(401, "Role tidak dikenal")
    request.state.user_id = p["sub"]
    return Principal(p["sub"], role)


def require(role: str):
    def dep(p: Principal = Depends(current_principal)) -> Principal:
        if p.user_id is None:
            raise HTTPException(401, "Login diperlukan")
        if not p.at_least(role):
            raise HTTPException(403, f"Butuh role {role} atau lebih tinggi")
        return p
    return dep
