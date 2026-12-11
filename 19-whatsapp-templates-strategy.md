# 19 — WhatsApp Alert Templates & Delivery Strategy

## Kategori
Gunakan **Utility** (bukan Marketing) karena ini notifikasi layanan yang user opt-in.

## Contoh Template (harus disetujui Meta dulu)

### Template 1: Waspada
```
Halo {{1}},

MitiGaze: Risiko banjir naik di {{2}}.

Cuaca BMKG menunjukkan hujan deras. Pantau peta di {{3}}.

Unsubscribe: {{4}}
```

### Template 2: Siaga
```
Halo {{1}},

MitiGaze SIAGA: Air terdeteksi satelit di sekitar {{2}}.

Evakuasi ke {{3}} jika air naik. Update berikutnya ~30 menit.

Lihat peta: {{4}}
```

### Template 3: Bahaya
```
Halo {{1}},

MitiGaze BAHAYA: Evakuasi sekarang di {{2}}.

Titik evakuasi terdekat: {{3}}.

Peta: {{4}}
```

## Strategi Approval
- Ajukan 5–7 template sebelum go-live.
- Beri contoh nilai realistis saat submit.
- Bahasa Indonesia sederhana, jelas, tidak promosi.
- Sertakan link unsubscribe / opt-out.

## Delivery Rules
- Hanya ke user yang opt-in WhatsApp.
- Rate limit internal agar tidak spam.
- Progressive: pesan pertama singkat, berikutnya lebih detail.
- Jika template ditolak → fallback Push + Email.

## BSP Options
AiSensy, Api.co.id, atau Meta Cloud API langsung (via BSP resmi).
