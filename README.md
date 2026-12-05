# CascadeHub — Dashboard Cascade Anotasi ABSA

Prototipe UI/UX (React + Vite) pendamping paper JBCS:

> **Human–AI Collaborative Confidence Cascade for Cost-Effective Aspect-Based Sentiment Analysis on Indonesian Ride-Hailing Reviews**
> Pratmanto, Rousyati, Fandhilah — Universitas Bina Sarana Informatika (revisi Round 1)

**Live demo:** https://cascade-dashboard.dany-dto.workers.dev

## Fitur

- **Ringkasan** — KPI paper (macro-F1 cascade 0.724 vs BERT 0.635 / LLM 0.657, routing 11.55%, ECE 0.013, κ 0.836), playground threshold τ (0.6–0.9, data Tabel 4), dan grafik per-aspek lengkap 8 aspek (Tabel 5).
- **Antrean Anotasi** — antrean review dengan routing student → LLM → manusia, filter, pencarian, dan drawer adjudikasi (override label per aspek, terima / eskalasi / adjudikasi).
- **Analisis Komentar** — input komentar pengguna + rating, dikategorikan lokal ke 8 aspek ABSA (positif / negatif / netral / not mentioned) dengan confidence per aspek, deteksi fitur linguistik (negasi, slang, code-switch, mismatch sarkasme), dan keputusan routing cascade (gate τ=0.8). 12 contoh terkurasi tersedia.
- **Diagnostik Linguistik** — odds ratio error (negasi OR 2.30/2.45) dan tabel validasi detektor (audit manual n=100).
- **Biaya & Latensi** — biaya USD per 1.000 review per mode panggilan dan latensi student vs LLM.

Angka performa adalah angka asli paper; data antrean dan klasifikasi Analisis Komentar adalah simulasi heuristik di sisi browser (bukan model IndoBERT asli).

## Menjalankan lokal

```bash
npm install
npm run dev      # pengembangan
npm run build    # build produksi (single-file, vite-plugin-singlefile)
```

## Deploy

Build single-file (`dist/index.html`) di-embed (gzip + base64) ke dalam Cloudflare Worker `cascade-dashboard` dan disajikan di workers.dev.
