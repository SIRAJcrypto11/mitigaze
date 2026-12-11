# 54 — Agentic AI Layer Architecture (MitiGaze)

## Tujuan
Menambahkan layer AI agentik yang hidup di dalam sistem, bukan sekadar chatbot. AI membantu analisis, prediksi, forecasting, pencegahan, dan pengambilan keputusan berdasarkan data satelit, BMKG, community report, dan data historis.

## Sumber AI
- Gunakan **AI Gateway internal** (sama seperti di SNI Jaga) jika tersedia.
- Fallback ke model open / Cloudflare Workers AI jika gateway tidak accessible.
- Semua call melalui gateway untuk konsistensi, logging, dan cost control.

## Komponen AI
1. **Analysis Agent**
   - Menganalisis flood polygon + BMKG + reports.
   - Menilai confidence, severity, dan kemungkinan eskalasi.

2. **Forecasting Agent**
   - Memprediksi perkembangan banjir 1–6 jam ke depan.
   - Menggunakan data historis + current conditions + terrain.

3. **Prevention Agent**
   - Merekomendasikan tindakan preventif (evakuasi, sandbag, dll.).
   - Menyesuaikan dengan tingkat risiko dan lokasi.

4. **Report Verification Agent**
   - Membantu verifikasi laporan komunitas (foto + deskripsi + lokasi).
   - Menurunkan false positive.

5. **Insight Agent**
   - Menghasilkan ringkasan harian / peringatan untuk admin dan user.
   - Bahasa sederhana, actionable.

## Integrasi
- Dipanggil dari risk-engine dan alert-service.
- Hasil AI disimpan di DB dan ditampilkan di UI (bukan hanya chat).
- Bisa berjalan scheduled atau event-driven.

## Privacy & Safety
- Tidak mengirim data pribadi user ke model.
- Output AI selalu ditandai sebagai “rekomendasi AI”.
- Human override tersedia untuk admin.
