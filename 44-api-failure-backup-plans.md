# 44 — Backup Plan & Resilience untuk Setiap Risiko API

## 1. CDSE / Sentinel-1 Down atau Rate Limited
| Risiko | Deteksi | Backup |
|--------|---------|--------|
| Rate limit 429 | Response 429 | Exponential backoff + jitter, queue job |
| Token expired | 401 | Auto refresh token |
| Download gagal | Timeout / 5xx | Retry 3x, fallback ke scene sebelumnya |
| CDSE total down | Health check fail | Pakai cache scene terakhir + tampilkan badge “data satelit tertunda” |
| Quota bulanan habis | Bandwidth turun | Kurangi frekuensi download, prioritaskan AOI kritis |

## 2. BMKG API Down atau Rate Limited
| Risiko | Deteksi | Backup |
|--------|---------|--------|
| Rate limit | 429 atau error rate | Cache Redis, kurangi polling |
| Endpoint down | Timeout / 5xx | Pakai data cache terakhir + badge “data BMKG tertunda” |
| Data tidak lengkap | Missing fields | Skip feature tersebut, lanjutkan dengan yang ada |

## 3. WhatsApp / Push Delivery Gagal
| Risiko | Deteksi | Backup |
|--------|---------|--------|
| Template rejected | Delivery status | Fallback ke Push + Email |
| Rate limit BSP | Error response | Queue + throttle |
| User offline | No ack | Retry nanti + simpan di inbox PWA |

## 4. Postgres / Redis Down
- Postgres: failover ke backup R2 + read-only mode sementara.
- Redis: queue di memory sementara + persist ke disk jika perlu.

## 5. Cloudflare Edge Down
- Fallback langsung ke origin (Hostinger).
- PWA tetap usable offline dengan cache terakhir.

## Circuit Breaker Global
- Jika dependency gagal 3x berturut-turut → buka circuit 5–15 menit.
- Selama circuit terbuka: gunakan cache + degradasi graceful.
