# 30 — Anti-Slop Checklist & Quality Gates (UI)

## Forbidden
- Kartu generik berulang untuk setiap item.
- Hero gradient atau ilustrasi stock.
- Chip status berwarna penuh.
- Inter/Roboto/Poppins sebagai brand font.
- Magic hex di komponen.
- Shadow berat.
- Emoji sebagai ikon utama.
- Lorem ipsum.
- Scroll horizontal di mobile untuk tugas utama.
- Action bar ketutup bottom nav.
- Input <16px di mobile (iOS zoom).

## Quality Gates Sebelum Merge
- Semua token dipakai, tidak ada magic value.
- Setiap layar punya empty + loading + error + offline.
- Target sentuh ≥44px di mobile.
- Safe-area dihormati.
- Kontras AA minimum.
- Focus visible.
- Attribution data tampil.
- Nama produk “MitiGaze” konsisten.

## Review Checklist
- [ ] Mobile 360px tidak ada overflow horizontal.
- [ ] Bottom nav + action bar tidak saling tutup.
- [ ] Status = titik + kata.
- [ ] Type hierarchy jelas.
- [ ] Copy actionable.
