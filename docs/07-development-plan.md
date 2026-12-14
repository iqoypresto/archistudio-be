# 07 — Status pekerjaan, gate dan tindak lanjut

## Status paket pengiriman/finalisasi SM-SPV - 14 Desember 2026

| Pekerjaan | Status dan bukti |
| --- | --- |
| SM: ringkasan -> transfer -> sukses | Selesai; komponen sukses khusus SM, tema terang, Lottie lokal, reduced motion/fallback, batal aman dan replace/history cleanup. |
| Nama foto SM | Selesai; field photoOrder 1-20 opsional, tanggal/kode dari server, pola RPT shared, pengganti unik dan kompatibilitas klien lama. |
| Finalisasi SM/SPV | Selesai; aturan eligibility shared, batch ID SM, query sesi SPV lebih ramping, detail respons sesudah commit, lock/idempotensi/batas foto dipertahankan. Tidak ada migrasi atau perubahan timeout global. |
| Pesan validasi/pemulihan | Selesai; error lokal pulih setelah pilihan valid; error server dipertahankan; retry OPEN tidak mengunggah ulang foto READY. |
| Tes otomatis | 281 BE dengan maxWorkers=4, 159 FE; typecheck aplikasi/scripts dan lint terkait lulus. Uji awal BE tanpa batas worker mendapat satu timeout render PDF; rerun seluruh suite dengan worker terbatas lulus tanpa melonggarkan tes. |
| Browser fixture | Delapan skenario: upload, cancel/Back, gagal upload, hasil unknown, urgent, fallback Lottie, validasi pulih, retry OPEN. Uji sukses/Back/dua laporan Rutin berurutan juga lulus; viewport 360/390/1440. Tidak membuat laporan nyata. |
| Database nyata | Probe SELECT/lock tanpa perubahan data: 1 foto 1079->544 ms; 15 foto 5726->555 ms untuk fase validasi. Pemilik/target/area salah, status bukan READY dan referensi domain tidak eligible. |
| Batas verifikasi | Sampel DB nyata 15 foto; 20 foto diuji fixture. Write/commit lengkap diuji transaksi mock. Smoke final 15-20 foto dengan pasangan FE/BE terbaru serta build production paket ini belum dijalankan. |

Checklist tim: ambil develop BE/FE sebagai pasangan; tidak perlu migrasi/seed/package baru untuk paket ini. Ulangi smoke pada [panduan unggah existing](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md). Jangan melakukan seed/reset untuk memulihkan draft atau mengulang unggah yang sudah READY. Catatan verifikasi paket lama di bawah merupakan snapshot, bukan hitungan tes terbaru.

## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

Baseline audit sebelum paket SPV terbaru: perbaikan unggah/laporan pada branch `fix/upload-report-hardening` di kedua repo, 9 Desember 2026. Implementasi arsitektur dan pembersihan sudah di-merge. Dokumen sinkronisasi ini baru tersedia bagi tim setelah commit masing-masing repo di-push. Hindari menganggap status dokumen lama “rencana” sebagai pekerjaan yang belum dimulai atau seluruh AC lama sebagai sudah selesai.

| Area | Status | Langkah berikutnya |
| --- | --- | --- |
| Cookie auth, CSRF, revoke, route role | Implementasi dan tes otomatis ada | Browser HTTPS, refresh antar-tab, disable lintas perangkat dan rollback cutover. |
| Laporan SPV tertua/WIB, weekly/urgent SM | Implementasi dan tes otomatis ada | Uji E2E dengan akun/DB/Drive nyata termasuk submit terlambat dan upload. |
| Revisi laporan SPV `US-37` historis | Dibatalkan oleh keputusan tim | Jangan dibangun atau dihitung sebagai gap. Tandai spesifikasi lama sebagai arsip. |
| Revisi expense yang disebut spesifikasi lama | Tidak ada alur aktif; status keputusan belum dipastikan di sini | Hanya jika tim masih menginginkan fitur ini, tetapkan kebutuhan baru secara eksplisit. |
| Ekspor expense | CSV Office dan XLSX SM tersedia di branch | Terapkan schema/BE/FE sesuai gate paket SM; template pengguna dua sheet. |
| Migrasi UTC 41 kolom | SQL disiapkan, belum diterapkan | Backup, validasi timestamp historis, staging, pemeriksaan epoch/default/index. |
| Security production | Cookie/CSRF dan guard ada, CSP masih Report-Only | Audit XSS/CSP, secret, script development, CORS/proxy/HTTPS, sesi browser nyata. |
| Kasus bisnis penugasan lama | Susulan weekly SM telah diputuskan/diimplementasikan | Scope SPV tetap policy existing; periksa matriks akses dan gate staging paket SM. |

## Pemeriksaan sebelum merge/rilis

1. BE: `npm test`, `npm run typecheck`, `npm run typecheck:scripts`, `npm run lint`, `npm run audit:boundaries`, `npm run build`.
2. FE: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
3. Uji HTTP/browser dengan origin HTTPS, akun tiap role, sesi, CSRF, upload, file privat, serta data historis. Jalankan DB staging sebelum migrasi production.
4. Update kedua `docs/` pada commit masing-masing repo. Periksa `git status` agar dokumen yang sebelumnya untracked benar-benar dilacak; push hanya setelah commit.

Tes baseline audit: BE 164/164 (38 file) dan FE 78/78 (20 suite) lulus; typecheck/lint/build kedua aplikasi dan typecheck scripts BE lulus. Tes konkurensi PostgreSQL lokal juga lulus, tetapi Google Drive/staging/browser production belum diuji.

## Arti tiga tingkat verifikasi

| Tingkat | Yang telah/perlu dijalankan | Apa yang dapat disimpulkan |
| --- | --- | --- |
| Pemeriksaan source dan tes otomatis | 164 test BE, 78 test FE; typecheck, lint, build; boundary BE diperiksa terpisah | Fungsi yang diuji dan kompilasi bekerja dalam lingkungan test. Beberapa DB/Drive/transaksi diganti mock. |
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
4. **Integrasi:** E2E-01 sampai E2E-10 dicatat; temuan kritis diperbaiki dan diuji ulang. Google Drive, cache privat dan pemicu maintenance Owner memakai konfigurasi target yang tervalidasi; inventaris cron eksternal lama sebelum cutover.
5. **Rilis:** deploy FE–BE terkoordinasi karena Bearer lama tidak cocok dengan cookie baru; pengguna lama perlu login ulang. Pantau error/auth/upload, dan gunakan rollback yang disiapkan bila terjadi kegagalan.

## Status keputusan produk terbuka

- Akses SM setelah penugasan berakhir dan backlog SPV setelah pindah area belum memiliki keputusan. Jangan mengubah service berdasarkan asumsi.
- Revisi expense tidak berada dalam kode aktif. Status kebutuhannya tidak disimpulkan dari pembatalan revisi **laporan**; butuh keputusan terpisah hanya jika akan dikerjakan.
- Permintaan `.xlsx` juga belum ada; kode sengaja mengirim `.csv`. Mengganti format berarti perubahan kontrak BE, UI FE, tes dan dokumen.

## Checkpoint unggah/laporan — 9 Desember 2026

| Pekerjaan | Status dan tindak lanjut |
| --- | --- |
| Sembilan kelompok perbaikan | Kode BE/FE selesai: pembatalan aman, format+normalisasi sebelum READY, 15 foto atomik, logout privat, lock/retry, PDF cache/worker, query SQL, maintenance Owner. Rincian di [implementasi](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md). |
| Pengujian otomatis | 164 BE + 78 FE, typecheck/lint/build lulus. PostgreSQL lokal: 16 reservasi → 15 sukses/1 ditolak, submit/cancel dan cross-module attachment/delete aman, perubahan scope menunggu lock, query kewajiban diuji dengan 999 histori. Database uji dihentikan/dihapus. |
| Git | Perubahan dibawa ke branch `fix/upload-report-hardening` masing-masing repo. Tidak merge otomatis ke develop; BE/FE harus direview sebagai pasangan. |
| Migrasi upload/bukti | Database terhubung telah diverifikasi tanpa migrasi pending, termasuk integritas upload dan `20261209150000_expense_multiple_proofs`. Backfill bukti lama lengkap. Pada lingkungan lain, tinjau seluruh migrasi pending sebelum deployment. |
| Uji manual | Pengguna memilih menguji nanti; semua UM-01–UM-15 pada [rencana uji](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md) masih belum dijalankan. Ini gate rilis, bukan gate penyimpanan commit. |
| Operasional | Smoke test Supabase pooler, binary worker/sharp host, cache cold/hit, Drive dan backlog cleanup belum diukur di staging. Tidak membuat cron baru; role Developer belum dibuat. |
| Dependency | Empat advisory HIGH pada rantai tooling Prisma sudah ada sebelum dependency gambar baru; evaluasi upgrade terpisah tanpa audit fix mayor otomatis. |

Lanjutkan pekerjaan dari checklist ini; jangan memakai checkpoint 5/8 Desember untuk menyimpulkan fitur perbaikan masih belum dibuat atau telah diuji production. Tidak ada janji waktu cleanup tanpa pemicu Owner/cancel.

## Paket SPV — 9 Desember 2026 (persetujuan terbaru)

Eksekusi solo E2E pada working tree develop. [Rancangan disetujui](RANCANGAN-PERBAIKAN-SPV-2026-12-09.md), hasil teknis pada [catatan implementasi](IMPLEMENTASI-PERBAIKAN-SPV-2026-12-09.md), dan [uji manual](UJI-MANUAL-SPV-2026-12-09.md). Perbaikan Home, modal foto, viewer/portal, finance/new, scope dan async states telah diimplementasikan. Tidak ada commit/push/deploy atau migrasi baru oleh agen. Pengguna akan menjalankan uji manual SPV/SM sendiri; jangan menandai gate browser/Drive sebagai lulus berdasarkan unit test.

## Lanjutan SPV

Implementasi tanggal/back/viewport dan batch bukti selesai di kode. Migrasi expense_proofs dan backfill database terhubung telah diverifikasi lewat SELECT: 10/10 catatan memiliki bukti utama, tanpa migrasi pending. Pengujian transaksi baru/perangkat nyata masih mengikuti checklist manual. Lihat [IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md](IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md).

## Status task paket SM

| Task | Status akhir |
| --- | --- |
| SM-00 | Renderer template native chart/cache dinamis, tanpa dependency produksi baru; tes dan parser independen lulus. Native Excel/Sheets tetap pending. |
| SM-01/02 | Policy/DTO/error, schema dan SQL additive selesai; SQL hanya diuji lokal. |
| SM-03/04/05 | Kewajiban/history/context, sesi/kuota/idempotensi/cleanup, form/draft selesai; race dan scope diuji PostgreSQL/HTTP nyata. |
| SM-06/07/08/09 | Shell/Home/Project, riwayat/detail/viewer SM dan SPV reader selesai. |
| SM-10/11/12 | Finance/filter/summary/XLSX, Drawing/Comms dan Akun/Bantuan selesai. |
| SM-13 | BE 212 tes, FE 103 tes; typecheck/lint/build dan boundary lulus. Browser dihentikan pengguna; staging HTTPS/Drive/Android/native Excel pending. |
| SM-14 | Dokumen hasil/kontrak/gate penerapan tersinkron. Commit/push/deploy belum dilakukan. |
