# 40 — Edge Computing Strategy (Cloudflare Workers + PWA)

## Mengapa Edge
- Latency rendah untuk user di seluruh Indonesia.
- Offline-first + cache di edge.
- Geo-routing berdasarkan lokasi user (request.cf).
- Push notification delivery lebih dekat ke user.
- Mengurangi beban origin (Hostinger VPS).

## Use Cases di MitiGaze

### 1. Alert Cache & Geofence Pre-filter (Workers)
- Cache daftar alert aktif per kelurahan di Cloudflare KV atau R2.
- Worker di edge cek lokasi user (atau kelurahan) → return hanya alert relevan.
- Response < 50ms global.

### 2. Push Notification Fan-out
- Worker menerima event dari backend → fan-out ke Web Push subscriptions yang relevan.
- Bisa dikombinasikan dengan Durable Objects untuk state ringan.

### 3. PWA Offline Cache
- Service Worker di client cache alert terakhir + peta tiles penting.
- Fallback ke cache saat offline.

### 4. Geo-based Routing
- User di Jakarta → prioritaskan data AOI Jakarta.
- Bisa route ke regional cache.

### 5. Rate Limit & Protection
- Worker di depan API melindungi origin dari abuse.
- Cache BMKG response di edge (TTL pendek).

## Implementasi Bertahap
- Fase 1 (MVP): Cloudflare Pages + Service Worker offline + cache sederhana.
- Fase 2: Workers untuk alert cache + geo filter.
- Fase 3: Workers untuk push fan-out + Durable Objects.

## Keterbatasan
- Workers tidak cocok untuk heavy geospatial processing (tetap di VPS).
- Data besar (Sentinel scenes) tetap di R2 + origin processing.
