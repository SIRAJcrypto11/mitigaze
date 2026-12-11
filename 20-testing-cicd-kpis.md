# 20 — Testing, CI/CD, KPIs & Competition Readiness

## Testing Strategy
- Unit: risk score calculation, threshold logic, geofencing.
- Integration: BMKG mock, satellite mock pipeline, alert delivery.
- E2E: user opt-in → terima Push/WhatsApp simulasi.
- Load: 1000 concurrent users, 5000 alert deliveries.
- Chaos: matikan dependency satu per satu.

## CI/CD
- GitHub Actions: lint, test, build Docker.
- Deploy frontend → Cloudflare Pages on push main.
- Deploy backend → Hostinger via SSH atau Docker pull (manual awal, otomatis nanti).

## KPIs untuk Showcase EKRAF
- Waktu dari flood polygon siap → alert terkirim < 60 detik.
- False positive flood < 15% (dibanding ground truth / laporan).
- User bisa opt-in dan terima alert pertama dalam < 2 menit.
- PWA installable & usable offline partial.
- Attribution data 100% tampil.
- Mobile-first, semua states UI ada.

## Demo Scenario untuk Presentasi
1. Tampilkan peta dengan flood polygon nyata dari Sentinel-1.
2. Simulasikan user opt-in di kelurahan tersebut.
3. Trigger alert Siaga → WhatsApp + Push masuk.
4. Tampilkan risk score naik sebelum air terlihat.
5. Laporan warga auto-verified karena overlap SAR.

## Acceptance Criteria Global
Semua fase di roadmap 09 + acceptance di file 03, 04, 13 harus lulus sebelum dianggap siap showcase.
