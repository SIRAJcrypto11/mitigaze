# 77 — OWASP Top 10 Audit (MitiGaze)

## A01: Broken Access Control
- **Risiko**: User bisa akses data user lain atau endpoint admin.
- **Mitigasi**:
  - Cek kepemilikan resource di setiap endpoint.
  - Role-based access (user / moderator / admin).
  - Jangan andalkan ID dari client saja.

## A02: Cryptographic Failures
- **Risiko**: Data kontak atau token bocor.
- **Mitigasi**:
  - HTTPS everywhere.
  - Enkripsi field sensitif di database.
  - Jangan simpan password plain (gunakan hashing kuat).
  - Secret tidak di kode.

## A03: Injection
- **Risiko**: SQL injection, command injection.
- **Mitigasi**:
  - Gunakan ORM / query parameterized (SQLAlchemy).
  - Validasi input ketat.
  - Hindari raw query dengan input user.

## A04: Insecure Design
- **Risiko**: Fitur yang secara desain lemah (misal laporan tanpa batasan).
- **Mitigasi**:
  - Rate limit laporan.
  - Verifikasi AI + moderator.
  - Privacy by design (plan 75).

## A05: Security Misconfiguration
- **Risiko**: Debug mode aktif, CORS `*`, header kurang.
- **Mitigasi**:
  - Production mode.
  - Security headers (CSP, HSTS, X-Frame-Options).
  - Cloudflare WAF dasar.
  - Error generic ke user.

## A06: Vulnerable and Outdated Components
- **Risiko**: Library dengan CVE.
- **Mitigasi**:
  - Dependabot / Renovate.
  - Audit rutin.
  - Update berkala.

## A07: Identification and Authentication Failures
- **Risiko**: Brute force, session lemah.
- **Mitigasi**:
  - Rate limit login.
  - Session/JWT expiry pendek.
  - Opsional MFA untuk admin.

## A08: Software and Data Integrity Failures
- **Risiko**: Dependency atau update tidak terpercaya.
- **Mitigasi**:
  - Lock file (package-lock / poetry.lock).
  - CI yang memverifikasi build.
  - Tidak jalankan kode dari sumber tidak dikenal.

## A09: Security Logging and Monitoring Failures
- **Risiko**: Serangan tidak terdeteksi.
- **Mitigasi**:
  - Structured log.
  - Alert pada error rate tinggi atau login gagal berulang.
  - Jangan log data sensitif.

## A10: Server-Side Request Forgery (SSRF)
- **Risiko**: Backend dipaksa request ke internal.
- **Mitigasi**:
  - Whitelist domain eksternal (BMKG, CDSE).
  - Jangan biarkan user mengontrol URL yang di-request server.

## Prioritas untuk Showcase
1. A01 Access Control
2. A03 Injection
3. A05 Misconfiguration
4. A02 Cryptographic (HTTPS + secret)
5. A07 Authentication dasar

Dengan mitigasi di atas, MitiGaze sudah berada di tingkat keamanan yang baik untuk MVP dan showcase.
