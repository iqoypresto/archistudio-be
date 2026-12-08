# 07 — Status pekerjaan, gate dan tindak lanjut

Status kode: kedua repo pada `develop` saat audit 8 Desember 2026. Implementasi arsitektur dan pembersihan sudah di-merge. Dokumen sinkronisasi ini baru tersedia bagi tim setelah commit masing-masing repo di-push. Hindari menganggap status dokumen lama “rencana” sebagai pekerjaan yang belum dimulai atau seluruh AC lama sebagai sudah selesai.

| Area | Status | Langkah berikutnya |
| --- | --- | --- |
| Cookie auth, CSRF, revoke, route role | Implementasi dan tes otomatis ada | Browser HTTPS, refresh antar-tab, disable lintas perangkat dan rollback cutover. |
| Laporan SPV tertua/WIB, weekly/urgent SM | Implementasi dan tes otomatis ada | Uji E2E dengan akun/DB/Drive nyata termasuk submit terlambat dan upload. |
| Revisi laporan SPV `US-37` historis | Dibatalkan oleh keputusan tim | Jangan dibangun atau dihitung sebagai gap. Tandai spesifikasi lama sebagai arsip. |
| Revisi expense yang disebut spesifikasi lama | Tidak ada alur aktif; status keputusan belum dipastikan di sini | Hanya jika tim masih menginginkan fitur ini, tetapkan kebutuhan baru secara eksplisit. |
| Ekspor expense | CSV ada | Jika `.xlsx` benar-benar diperlukan, tetapkan requirement dan implementasi baru. |
| Migrasi UTC 41 kolom | SQL disiapkan, belum diterapkan | Backup, validasi timestamp historis, staging, pemeriksaan epoch/default/index. |
| Security production | Cookie/CSRF dan guard ada, CSP masih Report-Only | Audit XSS/CSP, secret, script development, CORS/proxy/HTTPS, sesi browser nyata. |
| Kasus bisnis penugasan lama | Dua keputusan masih terbuka | Tentukan akses SM sesudah penugasan berakhir dan backlog SPV sesudah pindah. |

## Pemeriksaan sebelum merge/rilis

1. BE: `npm test`, `npm run typecheck`, `npm run typecheck:scripts`, `npm run lint`, `npm run audit:boundaries`, `npm run build`.
2. FE: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
3. Uji HTTP/browser dengan origin HTTPS, akun tiap role, sesi, CSRF, upload, file privat, serta data historis. Jalankan DB staging sebelum migrasi production.
4. Update kedua `docs/` pada commit masing-masing repo. Periksa `git status` agar dokumen yang sebelumnya untracked benar-benar dilacak; push hanya setelah commit.

Tes pada audit ini: BE 146/146 dan FE 76/76 lulus. Ini tidak mencakup PostgreSQL nyata, Google Drive nyata atau browser production.

## Arti tiga tingkat verifikasi

| Tingkat | Yang telah/perlu dijalankan | Apa yang dapat disimpulkan |
| --- | --- | --- |
| Pemeriksaan source dan tes otomatis | 146 test BE, 76 test FE; typecheck, lint, boundary, build | Fungsi yang diuji dan kompilasi bekerja dalam lingkungan test. Beberapa DB/Drive/transaksi diganti mock. |
| Uji E2E pada staging | Browser membuka FE melalui HTTPS, memakai BE staging, PostgreSQL dan Google Drive yang dikonfigurasi | Alur pengguna nyata melewati cookie, CSRF, upload, DB dan file; kesalahan integrasi yang tidak terlihat pada mock dapat ditemukan. **Belum dilakukan dalam audit ini.** |
| Pengamatan production | Rilis terkendali, log/error/performa, backup dan rollback siap | Perilaku setelah deployment dan data nyata diketahui. **Belum dilakukan.** |

Contoh sederhana: tes otomatis dapat menunjukkan fungsi `isPastCutoff` mengembalikan benar untuk 17:00 WIB. Itu belum membuktikan browser SPV berhasil login, mengunggah foto ke Drive, menekan Kirim, lalu laporan terlambat benar-benar tersimpan di PostgreSQL dan terlihat oleh Owner. Skenario penuh itulah yang dimaksud “belum diuji E2E nyata”.

## Matriks uji manual staging yang perlu dicatat tim

| ID | Persiapan dan tindakan | Bukti lulus yang harus disimpan |
| --- | --- | --- |
| E2E-01 | Login Owner, Admin, SPV dan SM pada origin HTTPS yang sama | Cookie `__Host-*` bersifat HttpOnly/Secure, role masuk shell yang benar, tidak ada token auth di localStorage. |
| E2E-02 | Login akun di dua browser/perangkat, Owner disable akun | Request baru di kedua perangkat ditolak sesudah disable; halaman privat tidak terus menampilkan data cache sesi lama. |
| E2E-03 | Biarkan access token habis, lalu lakukan beberapa request/tab bersamaan | Refresh berhasil tanpa loop, satu sesi tetap sah; logout mencabut akses berikutnya. |
| E2E-04 | SPV punya tanggal wajib Senin dan Selasa; coba Selasa lebih dahulu, lalu kirim Senin terlambat dengan foto | Selasa ditolak 409; Senin diterima terlambat; foto bisa dibaca role berizin. |
| E2E-05 | SM membuat urgent dan weekly untuk area yang sama, lalu mengirim weekly Sabtu setelah hari berlalu | Urgent tidak menutup weekly; weekly masuk minggu sebelumnya dan terlambat; duplikat ditolak. |
| E2E-06 | Ganti SM aktif pada area yang punya laporan SPV lebih lama | SM baru bisa baca laporan/foto lama; SM tanpa assignment aktif ditolak. |
| E2E-07 | SPV mencatat expense dengan bukti; SM/Office membaca dan mengekspor; SPV mencoba ekspor langsung | Scope sesuai role, ringkasan minggu benar, file ekspor bernama `.csv` ber-Content-Type CSV, SPV ditolak. |
| E2E-08 | Pengguna tanpa izin meminta file privat memakai `If-None-Match` | Tetap ditolak; 304 hanya untuk peminta yang lolos auth/otorisasi. |
| E2E-09 | Dua permintaan assignment/submit kritis terjadi bersamaan pada DB nyata | Tidak ada dua SPV aktif overlap, weekly ganda atau laporan melompati urutan karena race. |
| E2E-10 | Cek tampilan mobile untuk form foto, daftar, error, empty dan keyboard/screen reader | Screenshot dan catatan viewport/aksesibilitas; tidak ada tombol kritis terpotong atau teks tidak terbaca. |

Jalankan dengan data uji terisolasi. Simpan waktu WIB, role, area, request/response yang sudah disunting dari token, dan hasil pada laporan retest. Jangan memasukkan credential/cookie mentah dalam dokumen atau issue.

## Gate deployment dan migrasi

1. **Dokumen dan kode:** PRD, API, UI, schema, tes dan README di kedua repo konsisten. Revisi laporan SPV ditandai dibatalkan, bukan backlog.
2. **Database:** nilai historis UTC diverifikasi, backup dan rollback siap, migrasi 41 kolom diuji di staging dan disetujui sebelum `npm run prisma:migrate` terhadap target rilis.
3. **Security:** HTTPS/satu origin/CORS/CSRF/cookie diuji di browser, secret production berbeda dan tidak default, script development serta akses audit diperiksa; CSP Report-Only dievaluasi sebelum enforcement.
4. **Integrasi:** E2E-01 sampai E2E-10 dicatat; temuan kritis diperbaiki dan diuji ulang. Google Drive, cache file dan cleanup scheduler memakai konfigurasi produksi yang tervalidasi.
5. **Rilis:** deploy FE–BE terkoordinasi karena Bearer lama tidak cocok dengan cookie baru; pengguna lama perlu login ulang. Pantau error/auth/upload, dan gunakan rollback yang disiapkan bila terjadi kegagalan.

## Status keputusan produk terbuka

- Akses SM setelah penugasan berakhir dan backlog SPV setelah pindah area belum memiliki keputusan. Jangan mengubah service berdasarkan asumsi.
- Revisi expense tidak berada dalam kode aktif. Status kebutuhannya tidak disimpulkan dari pembatalan revisi **laporan**; butuh keputusan terpisah hanya jika akan dikerjakan.
- Permintaan `.xlsx` juga belum ada; kode sengaja mengirim `.csv`. Mengganti format berarti perubahan kontrak BE, UI FE, tes dan dokumen.
