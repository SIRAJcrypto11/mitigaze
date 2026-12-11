# 48 — Optimasi Latensi Edge Geospasial

## Target Latensi
- Peta load pertama: < 2 detik (mobile)
- Alert list (edge-cached): < 200ms
- Fly-to peta: < 500ms
- Push delivery: sedekat mungkin ke user

## Strategi Optimasi

### 1. Edge Cache Alert Aktif
- Cache daftar alert per kelurahan di Cloudflare KV.
- Worker return hanya yang relevan dengan user location.
- TTL 1–5 menit.

### 2. Map Tiles & Vector
- Gunakan MapLibre dengan tiles yang di-cache di Cloudflare.
- Flood polygons sebagai GeoJSON kecil (hanya area aktif).
- Cluster reports di client.

### 3. PWA Offline + Service Worker
- Cache alert terakhir + tiles penting.
- Fallback instan saat offline.

### 4. Geo-routing
- Worker di edge deteksi lokasi → prioritaskan data AOI terdekat.
- Hindari round-trip ke origin untuk data yang bisa di-cache.

### 5. Processing Tetap di Origin
- Sentinel processing tetap di Hostinger (berat).
- Hanya hasil (polygon) yang di-push ke edge cache.

### 6. Compression & Minimal Payload
- GeoJSON simplified.
- Gzip/Brotli otomatis Cloudflare.
- Hanya kirim field yang dibutuhkan.

## Monitoring Latensi
- Cloudflare Analytics + custom timing di frontend.
- Target: p95 alert response < 300ms.
