# 55 — AI Use Cases & Workflows

## Use Case 1: Flood Risk Escalation
- Input: flood polygon baru + rainfall BMKG + HAND.
- AI menilai: “Risiko tinggi dalam 2 jam di kelurahan X.”
- Output: trigger alert level up + rekomendasi tindakan.

## Use Case 2: Pre-event Forecasting
- AI memantau pola cuaca + elevasi + historis.
- Menghasilkan early warning 30–120 menit sebelum deteksi satelit penuh.

## Use Case 3: Community Report Triage
- User upload foto banjir.
- AI menilai keaslian + relevansi + lokasi.
- Membantu moderator memprioritaskan.

## Use Case 4: Daily Insight for Admin
- Ringkasan: area berisiko tinggi, tren, rekomendasi fokus monitoring.

## Use Case 5: Personalized User Alert
- Berdasarkan lokasi user, AI menyesuaikan pesan dan tingkat urgensi.

## Workflow Teknis
1. Event terjadi (flood detected / report created).
2. risk-engine memanggil AI Agent via gateway.
3. AI mengembalikan structured output (JSON).
4. Sistem memutuskan apakah escalate alert atau tidak.
5. Hasil ditampilkan di UI dan disimpan untuk audit.
