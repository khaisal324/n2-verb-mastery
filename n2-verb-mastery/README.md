# 動詞マスター N2 — JLPT N2 Active Verb Mastery

Aplikasi web statis untuk menguasai secara **aktif** **360 kata kerja inti JLPT N2 (Pack 1–4)** tanpa *burnout*, menggunakan sistem **SRS 4 Tier** (*Kenal Pasif → Cloze Konteks → Kalimat Aktif + Jeda Uji ≥ 7 Hari → Siap Pakai*).

## Fitur Utama
- **360 Kata Kerja Inti JLPT N2 (Pack 1–4):**
  - **Pack 1 (80 kata):** Fondasi Inti N2 + 8 pasangan transitif–intransitif.
  - **Pack 2 (100 kata):** Kata kerja majemuk (`〜切る/〜抜く/〜合う`), Wago, Suru bisnis + 12 pasangan.
  - **Pack 3 (100 kata):** Berita, manajemen proyek, komunikasi & emosi + 8 pasangan.
  - **Pack 4 (80 kata):** Homofon jebakan ujian (`追求/追及`, `納める/収める/治める`, `測る/図る`, `務める/努める`) & Choubun + 8 pasangan.
- **Mode Energi Adaptif (Low / Normal / Peak):** Cukup tuntaskan Mode Low (5 baru + maks. 15 review) untuk lulus harian tanpa penalti.
- **Anti-Penumpukan (Review Cap 40–50/hari):** Kelebihan review tertunda otomatis digeser bertahap ke hari berikutnya.
- **Cadangan Anti-Korupsi (JSON + Checksum + Rollback 1-Klik):** Ekspor/impor file maupun Salin/Tempel Teks JSON dengan pratinjau 2-langkah dan proteksi rollback otomatis.
- **Ramah HP (PWA):** Bisa langsung *Add to Home Screen* di Android maupun iPhone.

## Jalankan Secara Lokal
```bash
npm install
npm run dev
```

## Build & Uji Audit
```bash
npm run typecheck
npm run test
npm run build
```

## Deploy Otomatis ke GitHub Pages
Proyek ini sudah dilengkapi `base: './'` dan `.github/workflows/deploy.yml`:
1. Push seluruh isi folder ini ke branch `main` repositori GitHub Anda (setel **Public** untuk GitHub Pages gratis).
2. Buka **Settings → Pages → Build and deployment → Source**, lalu pilih **GitHub Actions**.
3. Tunggu workflow di tab **Actions** selesai (~1 menit), lalu buka `https://<USERNAME>.github.io/<NAMA-REPO>/`.

*(Alternatif repo **Private**: hubungkan repositori GitHub ini ke **Vercel** atau **Cloudflare Pages** dengan pengaturan Vite bawaan.)*
