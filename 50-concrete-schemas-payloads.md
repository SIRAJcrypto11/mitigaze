# 50 — Concrete Example Schemas & Payload

## Flood Polygon (GeoJSON)
```json
{
  "type": "Feature",
  "properties": {
    "id": "flood_jakarta_20261211_001",
    "scene_id": "S1A_IW_GRDH_1SDV_20261211T...",
    "confidence": 0.87,
    "area_km2": 12.4,
    "detected_at": "2026-12-11T11:30:00Z",
    "source": "sentinel-1"
  },
  "geometry": { "type": "Polygon", "coordinates": [...] }
}
```

## Alert Payload (internal)
```json
{
  "alert_id": "alt_001",
  "level": "warning",
  "hazard": "flood",
  "kelurahan": "3201012001",
  "message_short": "Peringatan banjir di wilayah Anda",
  "message_long": "Deteksi satelit menunjukkan area banjir seluas 12 km². Confidence 87%.",
  "channels": ["push", "whatsapp"],
  "expires_at": "2026-12-11T18:00:00Z"
}
```

## WhatsApp Template Example
```
Halo {{1}},

Peringatan {{2}} di wilayah {{3}}.

{{4}}

Cek detail di aplikasi MitiGaze.
```

## BMKG Earthquake Normalized
```json
{
  "event_id": "20261211113000",
  "magnitude": 5.2,
  "depth_km": 10,
  "lat": -6.2,
  "lon": 106.8,
  "location": "Jakarta",
  "felt": true
}
```

Semua payload harus versioned dan didokumentasikan di OpenAPI.
