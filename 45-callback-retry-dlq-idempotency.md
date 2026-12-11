# 45 — Callback, Retry, Dead Letter & Idempotency Strategy

## Retry Policy
- Exponential backoff: 2s, 4s, 8s, 16s (max 4–5 retry).
- Jitter untuk hindari thundering herd.
- Hanya retry untuk transient error (429, 5xx, timeout).

## Dead Letter Queue (DLQ)
- Setiap job yang gagal setelah max retry masuk DLQ.
- Admin bisa review & requeue manual.
- Alert jika DLQ > threshold.

## Idempotency
- Setiap alert delivery punya `idempotency_key` (user_id + alert_id + channel + timestamp_bucket).
- Cegah double-send.
- Simpan key di Redis dengan TTL 24 jam.

## Callback / Webhook (jika ada)
- WhatsApp status callback (delivered, read, failed) → update delivery log.
- Internal event callback antar service (optional, prefer event bus).

## Monitoring Callback
- Setiap failure penting kirim ke monitoring (log + optional Slack/email internal).
- Dashboard menampilkan success rate per channel.

## User-facing
- Jika delivery gagal, user tetap bisa lihat alert di PWA inbox.
- Badge “belum terkirim via WhatsApp, cek aplikasi”.
