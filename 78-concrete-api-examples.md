# 78 — Concrete API Examples

## GET /alerts
```json
{
  "alerts": [
    {
      "id": "alt_001",
      "level": "warning",
      "title": "Genangan terdeteksi",
      "area_km2": 12.4,
      "confidence": 0.87,
      "kelurahan": "Menteng",
      "detected_at": "2026-12-12T02:30:00Z",
      "source": "sentinel-1"
    }
  ]
}
```

## POST /reports
```json
{
  "type": "flood",
  "lat": -6.2088,
  "lon": 106.8456,
  "description": "Air setinggi lutut di jalan utama",
  "photo_urls": []
}
```

Response:
```json
{
  "id": "rpt_123",
  "status": "pending",
  "message": "Laporan diterima"
}
```

## GET /status
```json
{
  "area": "Menteng",
  "level": "normal",
  "message": "Tidak ada peringatan aktif",
  "last_updated": "2026-12-12T03:00:00Z"
}
```

Semua response harus menyertakan `X-Correlation-ID`.
