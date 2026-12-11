"""notification-worker: Web Push (pywebpush/VAPID), Email (Resend/SMTP), WhatsApp Cloud API (plans 04, 19, 45).
Retry w/ exponential backoff+jitter, DLQ after max attempts, WhatsApp -> Push+Email fallback."""
import asyncio
import json
import logging
import os
import random
import smtplib
from email.message import EmailMessage
import httpx
from .. import db
from ..config import get_settings
from ..security import decrypt

log = logging.getLogger("mitigaze.notify")
RETRY_DELAYS = [2, 4, 8, 16]


class NotConfigured(Exception):
    pass


class PermanentFailure(Exception):
    pass


async def send_push(user_id, payload: dict):
    from pywebpush import webpush, WebPushException
    s = get_settings()
    subs = await db.fetch("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id=$1", user_id)
    if not subs:
        raise PermanentFailure("no_push_subscription")
    if not os.path.exists(s.vapid_private_key_path):
        raise NotConfigured("vapid_key_missing")
    sent = 0
    for sub in subs:
        try:
            await asyncio.to_thread(webpush, subscription_info={"endpoint": sub["endpoint"], "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]}},
                                    data=json.dumps(payload), vapid_private_key=s.vapid_private_key_path,
                                    vapid_claims={"sub": s.vapid_subject}, ttl=3600, timeout=10)
            sent += 1
        except WebPushException as e:
            code = getattr(e.response, "status_code", None)
            if code in (404, 410):
                await db.execute("DELETE FROM push_subscriptions WHERE id=$1", sub["id"])
            else:
                raise
    if not sent:
        raise PermanentFailure("all_subscriptions_expired")
    return f"push:{sent}"


async def send_email(to: str, subject: str, text: str):
    s = get_settings()
    if s.resend_api_key:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post("https://api.resend.com/emails", headers={"Authorization": f"Bearer {s.resend_api_key}"},
                             json={"from": s.smtp_from, "to": [to], "subject": subject, "text": text})
            r.raise_for_status()
            return r.json().get("id")
    if s.smtp_host:
        def _send():
            m = EmailMessage()
            m["From"], m["To"], m["Subject"] = s.smtp_from, to, subject
            m.set_content(text)
            with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15) as smtp:
                smtp.starttls()
                if s.smtp_user:
                    smtp.login(s.smtp_user, s.smtp_password)
                smtp.send_message(m)
        await asyncio.to_thread(_send)
        return "smtp"
    raise NotConfigured("email_provider_missing")


TEMPLATES = {"waspada": "mitigaze_waspada", "siaga": "mitigaze_siaga", "bahaya": "mitigaze_bahaya"}


async def send_whatsapp(phone: str, level: str, params: list[str]):
    s = get_settings()
    if not (s.whatsapp_token and s.whatsapp_phone_number_id):
        raise NotConfigured("whatsapp_not_configured")
    url = f"https://graph.facebook.com/{s.whatsapp_api_version}/{s.whatsapp_phone_number_id}/messages"
    body = {"messaging_product": "whatsapp", "to": phone.lstrip("+"), "type": "template",
            "template": {"name": TEMPLATES[level], "language": {"code": "id"},
                         "components": [{"type": "body", "parameters": [{"type": "text", "text": p[:200]} for p in params]}]}}
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(url, headers={"Authorization": f"Bearer {s.whatsapp_token}"}, json=body)
    if r.status_code in (400, 403, 404):
        raise PermanentFailure(f"whatsapp_rejected_{r.status_code}")
    r.raise_for_status()
    return r.json().get("messages", [{}])[0].get("id")


async def _attempt(fn, max_attempts: int, fast: bool):
    last = None
    for i in range(max_attempts):
        try:
            return await fn(), i + 1
        except (NotConfigured, PermanentFailure):
            raise
        except Exception as e:
            last = e
            if i < max_attempts - 1:
                await asyncio.sleep((0.05 if fast else RETRY_DELAYS[i]) + random.random() * (0.05 if fast else 0.5))
    raise last


async def deliver(delivery_id: str, fn, *, max_attempts: int = 4, fast: bool = False):
    """Run a channel send with retries; record outcome; DLQ transient failures that exhaust retries."""
    try:
        ref, attempts = await _attempt(fn, max_attempts, fast)
        await db.execute("UPDATE alert_deliveries SET status='sent', attempts=$2, provider_ref=$3, sent_at=now() WHERE id=$1",
                         delivery_id, attempts, str(ref)[:200] if ref else None)
        return "sent"
    except NotConfigured as e:
        await db.execute("UPDATE alert_deliveries SET status='provider_not_configured', error=$2, attempts=1 WHERE id=$1", delivery_id, str(e))
        return "provider_not_configured"
    except PermanentFailure as e:
        await db.execute("UPDATE alert_deliveries SET status='failed', error=$2, attempts=1 WHERE id=$1", delivery_id, str(e))
        return "failed"
    except Exception as e:
        await db.execute("UPDATE alert_deliveries SET status='dead_lettered', error=$2, attempts=$3 WHERE id=$1",
                         delivery_id, repr(e)[:300], max_attempts)
        await db.execute("INSERT INTO dead_letter_queue(job_type, payload, error, attempts) VALUES ('alert_delivery',$1,$2,$3)",
                         {"delivery_id": str(delivery_id)}, repr(e)[:300], max_attempts)
        return "dead_lettered"


def email_of(enc):
    return decrypt(enc) if enc else None
