# Hasil pembersihan sisa refactor

Status: pembersihan disetujui pengguna dan selesai diverifikasi secara lokal. Pengguna kemudian mengizinkan commit dan push; riwayat publikasi mengikuti Git.

## Lingkup yang dipertahankan

- Workspace Office, Supervisor dan Site Manager tetap terpisah. Tidak ada penggabungan controller atau kontrak tipe lintas workspace.
- Folder scripts tetap digunakan dan dilacak sebagai alat development. Script manual tidak dijalankan dalam proses pembersihan.
- Konstanta aktif, transaksi, upload/finalization guard, CSRF, otorisasi BE dan pembersihan credential localStorage lama dipertahankan.
- Database, migrasi, seed, akun, data bisnis, dokumen pribadi dan worktree lama tidak diubah.

## Yang dibersihkan

1. Sepuluh folder kosong struktur sumber BE lama beserta subfoldernya dihapus setelah dipastikan tidak berisi file.
2. Output build lama dibersihkan. `npm run build` BE sekarang menjalankan `npm run clean` sebelum kompilasi. Clean dibatasi ke dist repository dan menolak symbolic link.
3. Import `ReportLockRepository` pada smoke DB diperbaiki. Ditambahkan `tsconfig.scripts.json`, perintah `typecheck:scripts`, dan cakupan lint untuk script TS/CJS.
4. Wrapper audit yang mengganti password akun Site Manager dihapus. Script setup, audit dan smoke yang masih berguna dipertahankan dan dijelaskan pada scripts/README.md.
5. Merger hasil audit FE bertanggal tetap dipindah ke scripts/archive dan diberi keterangan historis. Laporan audit yang ada tidak dihapus.
6. Jalur service auth lama logout/getMe dan pendukungnya yang tidak lagi dipanggil dihapus. Router cookie auth tetap memakai jalur aktif.
7. Fixture API BE memakai cookie secara langsung. Konversi otomatis Bearer-ke-cookie dihapus; pengujian Bearer ditolak tetap dipertahankan.
8. Hook mutasi Office yang tersalin dan tidak dipakai di workspace field, API mutasi pendukungnya, serta duplikasi API submit/upload SPV di Office dibersihkan.
9. Parameter surface/payload yang diabaikan pada upload dan pembaca laporan SPV oleh SM dihapus hingga pemanggilnya. Endpoint dan otorisasi target tetap di BE.
10. Helper cutoff dan grouping arsip FE yang sudah tidak dipakai di aplikasi dihapus. Pengujian lama diganti dengan pengujian penerimaan keputusan BE, sehingga coverage perilaku yang relevan tetap ada.
11. Export/type lokal yang tidak memiliki pemakai lintas module dirapikan; deklarasi yang masih dipakai di dalam file dijadikan internal. Kontrak tipe tidak digabungkan antar-workspace.
12. Dua file validasi field yang menjadi tidak terpakai setelah hook mutasi dihapus ikut dibersihkan.
13. Lockfile BE dibersihkan dari 16 entry tidak terjangkau, termasuk supertest/@types/supertest/@types/bcryptjs beserta dependency yatimnya. Tidak ada package baru atau perubahan versi package yang dipertahankan; tidak menjalankan instalasi.
14. Nama pengujian dan README yang masih menyiratkan progressive lock, unlock manual dan multi-area SPV diperbarui. Dokumen implementasi aktif dan snapshot historis dibedakan.

## Konfigurasi audit FE

Knip mengenali test .mts, script audit manual, login-splash-guard.js yang dimuat layout lewat URL, dan dependency CSS. Script merger arsip dikecualikan dari source aktif. Hanya export API primitive UI yang sengaja tersedia sebagai library yang diberi pengecualian terarah; tidak mengecualikan seluruh workspace atau business code. Dependency CSS shadcn dan tw-animate-css tetap digunakan.

## Verifikasi

| Pemeriksaan | Hasil |
| --- | --- |
| BE unit/API regression tests | 32 suite, 146 tes lulus; tidak ada skip. |
| BE typecheck aplikasi/tests | Lulus. |
| BE typecheck scripts | Lulus; skrip tidak dieksekusi. |
| BE ESLint termasuk TS/CJS scripts | Lulus. |
| BE clean production build | Lulus. |
| BE stale artifact probe | File probe di dist/src/features hilang setelah build; dist/src/server.js terbentuk. |
| BE boundary imports | Lulus. |
| BE circular dependencies | Tidak ada siklus. |
| BE Knip | Lulus; terdapat hint non-fatal terkait ekstensi Prisma. |
| FE unit/API client tests | 20 suite, 76 tes lulus; tidak ada skip. |
| FE typecheck | Lulus. |
| FE ESLint | Lulus tanpa warning. |
| FE Knip | Lulus. |
| FE production build | Lulus; 46 halaman berhasil dibangun. |
| Script JS/CJS syntax | Lulus; driver browser Lighthouse dapat di-resolve tanpa menjalankan browser. |
| Git whitespace check | Lulus pada BE dan FE. |
| Git staging saat verifikasi | Kosong sebelum pengguna mengizinkan commit/push. |

Tiga tes upload baru memeriksa penerusan target/callback/progres/signal, pembatalan sesi setelah kegagalan upload, dan signal pada request status. Tes cutoff/grouping FE lama diganti dengan tes kontrak BE; jumlah tes lama tidak dikurangi.

Node test runner FE masih mengeluarkan MODULE_TYPELESS_PACKAGE_JSON dari cara pemuatan TypeScript yang sudah ada. Ini bukan kegagalan test; konfigurasi module seluruh aplikasi tidak diubah dalam pembersihan.

## Batas verifikasi

Tidak menjalankan browser login/refresh lintas tab, Google Drive sungguhan, skrip smoke DB/pembayaran, migrasi, seed atau audit beban ke layanan eksternal. Test auth/data menggunakan fixture dan mock yang terisolasi. Audit keamanan menjelang production tetap diperlukan, termasuk script yang menulis DB, credential/default pengujian dan isi paket deployment. Pembersihan ini tidak menyatakan aplikasi siap production.
