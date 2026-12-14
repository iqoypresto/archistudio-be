# Perbaikan loading filter SM dan SPV — 14 Desember 2026

## Perilaku yang diterapkan

Header, navigasi, tab, input pencarian dan kontrol filter tetap terpasang saat hasil query diperbarui. `AsyncStateView` existing tetap menjadi dasar empat state, dibungkus adapter visual masing-masing role. Loading mengikuti bagian data yang berubah.

- **Keuangan SM:** menghapus guard skeleton seluruh halaman. Memisahkan context controls, summary, metadata hasil transaksi dan daftar. Tab/filter berada di luar batas loading summary/list. Perubahan page/sort mempertahankan daftar sebelumnya; summary project dan angka hasil filter tidak membuat request tambahan. Pergantian area/category menggunakan loading lokal untuk hasil yang berubah. Pergantian project/minggu tidak menampilkan angka scope lama. Ekspor dinonaktifkan saat summary masih diperbarui.
- **Keuangan SPV:** menghapus key area/minggu dari komponen yang memiliki kontrol periode. Summary dan list tetap memiliki loading sendiri. Pagination hanya memperbarui list dan mempertahankan summary. Viewer bukti direset melalui key pada isi history sesuai area/minggu, tanpa mereset kontrol periode.
- **Laporan/riwayat SM, laporan Supervisor yang dilihat SM, dan riwayat SPV:** mempertahankan hasil pagination/pencarian/jenis/tanggal dalam scope yang diizinkan, termasuk header/tab/filter. Menghapus guard whole-page loading dari daftar laporan Supervisor SM.
- **Kewajiban laporan:** pagination mempertahankan daftar; toolbar, tab dan kontrol project tetap tampil. Pergantian project memakai skeleton daftar lokal jika belum ada cache project itu.
- **Project:** daftar SM dan SPV mempertahankan data saat pagination dengan scope tetap. Detail project tidak memakai data dari record project sebelumnya.
- **Drawing/Comms:** input pencarian dan tab tetap terpasang; hasil pencarian sebelumnya dipertahankan dalam project/arah/jenis file yang sama. Pergantian arah Comms/project menggunakan hasil scope baru atau skeleton lokal.
- **Beranda dan form:** tidak diberi placeholder lintas scope. Loading awal dan draft tetap mengikuti batas khusus yang sudah ada.

## Batas data sebelumnya

`scopedPlaceholder` di shared hanya mengabaikan perubahan key yang disebut eksplisit oleh hook, seperti page, sort atau search. Surface, project, area, minggu, kategori transaksi, archive state dan arah dokumen tetap menjadi batas sesuai domain hook. Tidak mengaktifkan `keepPreviousData` global, tidak mengganti query key, endpoint, staleTime atau aturan izin backend. Surface Office tidak menerima kebijakan placeholder Field yang baru.

Hasil sementara diberi status “Memperbarui hasil. Hasil sebelumnya masih ditampilkan…”. Area hasil memakai `inert` selama placeholder agar aksi record lama tidak memakai pilihan terbaru. Filter di luar hasil tetap interaktif. Pagination eksternal dinonaktifkan saat request berjalan dan menampilkan metadata halaman respons yang sedang terlihat. Empty baru ditetapkan setelah hasil terbaru diterima; placeholder kosong tidak mengumumkan empty untuk filter baru. Error/403/404 mengikuti state query; placeholder tidak dipertahankan setelah penolakan. Tes observer memverifikasi respons filter lama yang terlambat tidak menimpa hasil pilihan terbaru.

Fallback context project SM hanya menyimpan opsi tampilan selama context periode baru dimuat. Selector dinonaktifkan sampai context aktual tersedia; validasi query dan submit tidak menggunakan fallback tampilan tersebut.

## Verifikasi

- 144 tes frontend lulus, termasuk lima tes scope/observer baru: batas project/area/minggu/category/surface, arah file, page size/history, respons filter cepat yang tiba terbalik, dan penolakan 403.
- Typecheck, ESLint shared + workspace SM/SPV, production build 51 route, dan `git diff --check` lulus.
- Pemeriksaan browser hasil build dengan API fixture tertunda: filter/sort/page/project/minggu/area keuangan kedua role, riwayat SPV, pagination project kedua role, pagination laporan SM, pencarian Drawing dan Comms kedua role, serta kewajiban SPV. Memeriksa identitas DOM kontrol, fokus input, skeleton lokal, status hasil sebelumnya, metadata/pagination, jumlah request summary dan tidak adanya overflow.
- Regresi keuangan SM: 12 skenario ringkasan, detail area, viewer bukti, transaksi, kosong/error, dan viewport 360/390/448/1440px lulus.

Harness berada di `tmp/filter-continuity-check.cjs` dan `tmp/filter-finance-regression.cjs`; hasil/screenshot di `output/filter-continuity/` dan `output/filter-finance-regression/`. Browser memakai API fixture, bukan pengujian backend produksi atau pengukuran perangkat fisik. Tidak memasang package, menjalankan migrasi atau melakukan mutasi Git.
