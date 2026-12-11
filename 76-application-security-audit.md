# 76 — Application Security Audit

## Scope
Frontend (Next.js), Backend (FastAPI), Database (PostGIS), Edge (Cloudflare), Integrasi eksternal (BMKG, CDSE, AI Gateway, WhatsApp).

## Temuan & Rekomendasi

### 1. Authentication & Authorization
- **Risiko**: Akses tidak sah ke data user atau admin.
- **Rekomendasi**:
  - JWT atau session dengan expiry pendek.
  - Role-based access (user, moderator, admin).
  - Refresh token rotation.
  - Rate limit login.

### 2. API Security
- **Risiko**: Injection, mass assignment, IDOR.
- **Rekomendasi**:
  - Validasi input ketat (Pydantic).
  - Jangan percaya ID dari client untuk data milik user lain.
  - Rate limiting per IP dan per user.
  - CORS ketat.

### 3. Data at Rest & in Transit
- **Risiko**: Data kontak dan lokasi bocor.
- **Rekomendasi**:
  - HTTPS everywhere (Cloudflare).
  - Enkripsi field sensitif di database (nomor WhatsApp, email).
  - Backup terenkripsi.

### 4. File Upload (Foto Laporan)
- **Risiko**: Malware, XSS via SVG, storage abuse.
- **Rekomendasi**:
  - Hanya izinkan image (jpg, png, webp).
  - Validasi magic bytes.
  - Strip EXIF.
  - Simpan di bucket terpisah, serve via CDN dengan header aman.
  - Limit ukuran (misal 5MB).

### 5. Dependency & Supply Chain
- **Risiko**: Library rentan.
- **Rekomendasi**:
  - Dependabot / Renovate.
  - Audit rutin (`npm audit`, `pip-audit`).
  - Pin version.

### 6. Infrastructure
- **Risiko**: Origin terbuka, secret bocor.
- **Rekomendasi**:
  - Origin hanya terima traffic dari Cloudflare.
  - Secret di environment variable / Cloudflare Secrets, bukan di kode.
  - Least privilege untuk service account.

### 7. AI Gateway
- **Risiko**: Prompt injection atau data bocor ke model.
- **Rekomendasi**:
  - Tidak kirim PII.
  - Sanitasi output AI sebelum ditampilkan.
  - Rate limit call AI.

### 8. Logging
- **Risiko**: Log berisi data sensitif.
- **Rekomendasi**:
  - Jangan log nomor, email, lokasi presisi, atau token.
  - Structured log + correlation ID.

## Prioritas Perbaikan (untuk Showcase)
1. HTTPS + Cloudflare protection
2. Input validation
3. Auth + role dasar
4. File upload aman
5. Tidak ada secret di repo

## Checklist Cepat
- [ ] Tidak ada credential di GitHub
- [ ] Rate limit aktif
- [ ] CORS tidak `*`
- [ ] File upload tervalidasi
- [ ] Error message tidak bocorkan stack trace ke user
- [ ] Admin endpoint terlindungi

Keamanan dasar yang solid sudah cukup untuk showcase. Hardening lebih lanjut bisa dilakukan setelah MVP stabil.
