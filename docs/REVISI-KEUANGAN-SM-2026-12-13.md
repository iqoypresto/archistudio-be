# Revisi Keuangan SM — 13 Desember 2026

## Hasil implementasi

Referensi gambar/teks pengguna diadaptasi ke standar SM bagian 17 pada `fe/DESIGN-SITE-MANAGER.md`: header charcoal, aksen cokelat, kartu putih, kanvas hangat dan Inter. Tidak ada angka, nama atau area contoh yang di-hardcode ke produk.

Alur aktif: Ringkasan proyek → Transaksi atau Detail Area → Viewer Bukti. State URL dan browser Back tetap digunakan. Detail menyembunyikan navigasi bawah dan kembali ke Ringkasan dengan pemulihan scroll selama komponen tetap terpasang. Penutupan dialog menunggu history overlay selesai untuk mencegah race navigasi.

Ringkasan proyek tidak terpengaruh filter transaksi. Diagram mendukung pilih kategori; legenda menurun menurut nominal. Rekap area termasuk Rp 0, kontribusi dan beberapa nama SPV berdasarkan pencatat transaksi. Transaksi mendukung thumbnail, area/kategori, serta sort terbaru/terlama/nominal terbesar di DB sebelum pagination. Viewer mendukung panah/swipe foto, zoom/scroll, dan perpindahan transaksi **dalam halaman aktif**, bukan seluruh hasil lintas pagination.

Context/summary/ekspor mengikuti minggu yang dipilih. Context mencakup penugasan overlap minggu atau transaksi historis berizin, tetapi tiap transaksi tetap diperiksa sesuai assignment pada expenseDate. Area nol tidak dianggap belum melapor. Ekspor mengikuti konteks layar dan mempertahankan workbook existing serta batas 5.000 transaksi; bukti asli dilihat di aplikasi.

Tidak menambah status dicek/klarifikasi/approval, package, schema, migrasi, atau mutasi Git. Form SPV dipertahankan. Satu import ekstensi `.ts` pada tes SPV diselaraskan dengan konfigurasi TypeScript existing; assertion tes tidak diubah.

## Verifikasi

- Seluruh suite: **258 tes backend** dan **123 tes frontend** lulus.
- Typecheck FE/BE, typecheck scripts BE, lint source keuangan dan tes baru lulus; production build FE lulus. Build awal terhalang pengambilan Google Fonts dalam sandbox; pengulangan dengan akses jaringan berhasil tanpa perubahan font produk.
- Tes HTTP nyata pada **PostgreSQL localhost sementara** lulus: overlap mingguan, riwayat, area nol, beberapa SPV, agregasi/foto, sort sebelum pagination, detail ditolak di luar tanggal penugasan, filter kategori dan isi XLSX tanpa transaksi di luar izin. Database acak dibuang dan proses PostgreSQL uji dihentikan.
- Browser Chrome headless dengan **API fixture terisolasi**: 12 pemeriksaan pada 360/390/448/1440 px, ringkasan, transaksi, detail area, foto/zoom, reset periode, empty/error; tanpa overflow horizontal atau uncaught page error. Screenshot di `output/sm-finance-revision/` dan hasil di `results.json` pada workspace.

Batas: uji HTTP menginjeksi aktor uji pada harness untuk menguji route/controller/service/repository, bukan login nyata. Browser memakai respons uji dan bukti SVG fixture; byte foto asli Google Drive dan browser yang tersambung ke backend nyata tidak diuji dalam sesi ini. Tidak menyentuh data produksi. Pemeriksaan lint difokuskan pada source/tes yang disentuh, bukan klaim seluruh repository bersih.

## File utama

- FE: `src/workspaces/fields/site-manager/features/finance/`, `finance.css`, `DESIGN-SITE-MANAGER.md`.
- BE: `src/shared/finance/expense.{validation,service,repository}.ts`, modul `src/workspaces/fields/site-manager/finance/`, tes `site-manager-finance-{summary,repository}.test.ts`.
- Harness HTTP terisolasi: `be/scripts/verify-finance-revision.ts`; membutuhkan `SM_TEST_DATABASE_URL` localhost dengan nama database `sm_audit_*`. Membuat database acak tersendiri lalu membuangnya.
- Dokumen kontrak dan UI: addendum `05-api-contract.md`/`06-ui-design.md` di docs root serta FE/BE.
