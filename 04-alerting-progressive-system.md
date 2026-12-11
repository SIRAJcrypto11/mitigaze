# 04 — Sistem Peringatan Bertingkat (Gebrakan)

## Prinsip
Tidak ada blast ke seluruh Indonesia. Hanya **opt-in + geofencing + eskalasi bertahap**.

## Channel
1. **Web Push (PWA)** — gratis, prioritas tinggi, tidak butuh nomor.
2. **WhatsApp** — via WhatsApp Cloud API resmi (Meta) atau BSP (AiSensy, Api.co.id, dll.). Pakai template utility/alert.
3. **Email** — Resend atau SMTP.
4. **(Opsional nanti)** SMS atau Telegram.

## Level & Eskalasi

| Level | Trigger Contoh | Channel | Frekuensi |
|-------|----------------|---------|-----------|
| Waspada | Curah hujan tinggi BMKG atau risk score naik | Push + muncul di feed | 1x |
| Siaga | SAR menunjukkan air + hujan + laporan warga | WhatsApp + Email + Push | 1–2x |
| Bahaya / Imminent | Air naik cepat atau gempa kuat di radius | WhatsApp berulang + Push kuat + (SMS jika ada) | Setiap 15–30 menit sampai aman |

## Alur User
1. User daftar → pilih kelurahan atau izinkan GPS.
2. Pilih channel yang diinginkan (minimal Push).
3. Sistem simpan `user_locations` + `alert_preferences`.
4. Ketika event terjadi, backend query user dalam radius / kelurahan yang sama.
5. Kirim sesuai level dan preferensi.
6. User bisa unsubscribe kapan saja.

## Ide Terobosan
- **Progressive detail**: pesan pertama singkat, pesan berikutnya lebih spesifik (lokasi evakuasi, update satelit).
- **Predictive**: gabungan historis SAR + cuaca BMKG + elevasi → skor risiko yang naik sebelum air benar-benar terlihat di SAR.
- **Community confirmation**: laporan warga terverifikasi bisa menaikkan level lebih cepat.
- **Silent hours optional**: user bisa set jam diam kecuali level Bahaya.
- **Family/group**: satu akun bisa menambahkan nomor keluarga (opt-in).

## Implementasi Teknis
- Tabel `alerts` + `alert_deliveries` (status terkirim/gagal).
- Cloudflare Workers untuk Web Push delivery (cepat).
- Backend FastAPI untuk logic eskalasi + WhatsApp.
- Template WhatsApp sudah disetujui Meta sebelumnya.

## Acceptance Criteria
- User opt-in di kelurahan tertentu menerima Push dalam <30 detik setelah alert dibuat.
- WhatsApp terkirim untuk level Siaga ke atas.
- Tidak ada pesan terkirim ke user di luar radius/kelurahan.
