# 56 — AI Gateway Integration Plan

## Langkah
1. Konfirmasi ketersediaan AI Gateway internal (sama seperti SNI Jaga).
2. Dapatkan endpoint, auth method, dan model yang tersedia.
3. Buat service `ai-service` yang menjadi single point of call.
4. Implementasi retry, circuit breaker, dan fallback.
5. Log semua call (tanpa data sensitif).

## Structured Output
AI harus mengembalikan JSON yang konsisten, contoh:
```json
{
  "risk_level": "high",
  "confidence": 0.82,
  "forecast_hours": 3,
  "recommendation": "Siapkan evakuasi di area rendah",
  "reasoning_summary": "..."
}
```

## Fallback
- Jika gateway down: gunakan rule-based sederhana + cache hasil sebelumnya.
- Jangan block pipeline utama.

## Monitoring
- Latency AI call
- Success rate
- Cost / token usage (jika relevan)
