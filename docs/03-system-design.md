# 03 — Desain sistem E2E saat ini

**Revisi terbaru:** FE Owner/Admin menunggu 7/7 folder siap melalui endpoint DB-only `GET /office/projects/:id/storage-status` setiap 2 detik selama PREPARING. POST tetap singkat dan worker tetap terpisah. Tidak ada schema baru. [Hasil pengukuran dan implementasi](UJI-WAKTU-DAN-FE-TUNGGU-FOLDER-2026-12-18.md) menggantikan keputusan lama tanpa polling FE.

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

Catatan implementasi: [hasil kode, verifikasi dan human gate](IMPLEMENTASI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md).

## Rancangan storage disetujui — 18 Desember 2026

**Implementasi lokal tersedia; belum diaktifkan pada DB/Drive:** [folder Drive dan penamaan file](RANCANGAN-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Targetnya transaksi project+job, worker persisten terpisah, parent project lebih dahulu, enam subfolder berurutan, ID folder tetap melalui registry tanpa lease folder. Upload tidak melakukan provisioning. Bootstrap HR/cache dan backfill project existing mendahului cutover; completion READY non-gambar diperkuat sebelum migrasi online. Host worker/scheduler otomatis harus diverifikasi sebelum rilis. Ini menambahkan pekerjaan background provisioning; uraian tanpa cron/worker pada cleaner existing di bawah bukan larangan untuk perubahan yang kini disetujui. Core hanya adapter Drive; orkestrasi lintas project/storage berada di shared. [Developer backup](RANCANGAN-ROLE-DEVELOPER-BACKUP-2026-12-18.md) tetap tahap terpisah.

## Arsitektur pengiriman dan validasi foto SM/SPV - 14 Desember 2026

SM memakai `ManagerReportTransferOverlay`, visual Lottie terpisah, dan `ManagerReportSuccessOverlay` khusus SM. Hook tetap menangani upload/save/reconcile/cancel; form menyimpan error validasi foto lokal terpisah dari error server. Base UI Dialog menjaga fokus; konten form diberi inert saat transfer. Reduced motion tidak memuat Lottie; asset/player gagal memakai ikon statis. Sukses Supervisor dan splash login Fields tidak diganti.

`readyReportPhotoWhere` dan `hasExactReportPhotos` di BE shared uploads dipakai SM/SPV. Status READY dan sembilan relasi domain kosong menjadi predicate WHERE SQL, bukan SELECT relasi per foto. Scope actor/purpose/target/area dikirim alur masing-masing sebagai konjungsi agar tidak menimpa syarat READY. Hasil cukup ID; kecocokan set, jumlah dan duplikasi diperiksa di memori.

SM mempertahankan lock scope/area/sesi dan file terurut, lalu satu batch SELECT ID menggantikan satu count ditambah findUnique per foto. Create report/foto, payload hash dan status SUBMITTED tetap atomik. Transaksi hanya mengembalikan ID; detail respons dimuat setelah commit, juga pada retry identik. SPV sebelumnya sudah batch dan membaca detail sesudah commit; kini sesi hanya memuat metadata yang digunakan dan ID foto PENDING yang lolos filter shared. Tidak menambah query validasi file terpisah pada SPV.

Timeout tidak diubah: SM default 5 detik, SPV timeout 10 detik/maxWait 2 detik. I/O Drive tetap di luar transaksi finalisasi. Helper lock umum untuk cleanup/finance tidak diubah. Probe `scripts/measure-report-photo-validation.ts` hanya SELECT dan lock sementara, tanpa INSERT/UPDATE/DELETE; batas 15 detik pada probe untuk mengukur versi lama bukan timeout aplikasi.

Data nama foto SM memakai hasil pemeriksaan area dan sesi existing; tidak ada query tambahan khusus penamaan. Pembentuk nama RPT existing dipakai bersama SPV. Perhitungan persen/ukuran upload di browser juga tidak menambah request; sesi/chunk/complete dan pemeriksaan pemulihan tetap mengikuti protokol existing.

## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

```mermaid
flowchart LR
  Browser[Next.js FE: UI, form, cache] -->|/api/v1, cookie + CSRF| API[Express BE]
  API --> Auth[Auth: sesi + akun DB]
  API --> Role[Router Office / Supervisor / Site Manager]
  Role --> Policy[Service / policy / guard]
  Policy --> DB[(PostgreSQL via Prisma pg adapter)]
  Policy --> Drive[Google Drive privat]
```

## Batas modul

BE `src/app.ts` memasang Helmet, CORS allowlist, parser JSON, logger, CSRF dan `workspaces/router.ts`. Route memvalidasi/menentukan role, controller memanggil service, service menerapkan business rules dan repository membaca/menulis DB. `core/` tidak bergantung pada workspace; `shared/` dipakai bersama; `workspaces/` memisahkan Office dan dua role lapangan. FE `app/` memetakan route, `core/` mengelola HTTP/auth, `shared/` UI, dan `workspaces/` menyimpan komponen, hook, API serta kontrak per role. FE tidak mengakses DB.

## Auth dan keamanan

Login menghasilkan access JWT dan refresh JWT di cookie HttpOnly. Nama produksi memakai prefix `__Host-`, `Secure`, `SameSite=Lax`, `Path=/`, tanpa Domain. Cookie dev HTTP tanpa prefix/Secure. CSRF signed double-submit dikirim FE dalam `X-CSRF-Token` untuk mutasi, dengan pemeriksaan Origin; `/uploads/cleanup` memakai secret server tersendiri. BE memeriksa session ID JWT terhadap `refresh_tokens.id`, lalu akun aktif/role terbaru dari DB pada tiap request terautentikasi. Refresh mengganti hash pada baris sesi yang sama. Logout/revoke/disable memutus request berikutnya; request yang telanjur berjalan tidak ditarik kembali.

FE menyimpan profil dan CSRF di memori, memakai `withCredentials`, mencoba refresh bersama saat access expired, dan Web Locks antar-tab bila tersedia. Credential lama di `localStorage` dibersihkan; draf formulir bukan credential dan dapat memakai penyimpanan browser. CSP FE sekarang `Content-Security-Policy-Report-Only`, belum enforcement. Cookie HttpOnly tidak mencegah XSS menjalankan aksi dalam sesi aktif. Proteksi file memeriksa auth sebelum respons `304`.

## Data dan aturan

- Semua keputusan deadline memakai `Asia/Jakarta`: SPV harian 17.00, SM weekly Sabtu 18.00. Metadata timezone project tetap dipakai dalam konteks lain seperti foto; tidak menentukan cutoff laporan.
- BE menghitung kewajiban SPV dan menegakkan tanggal tertua lagi saat transaksi submit. Late tidak memblokir. FE memakai status yang dikirim BE.
- Weekly SM disimpan per area/minggu, urgent terpisah. Baca laporan SPV historis untuk SM bergantung pada penugasan aktif pada area itu.
- BE memfilter, mengurutkan dan mengagregasi dashboard, archive, drawing, comms, expense; FE menampilkan DTO.
- Upload bersama memakai sesi/chunk/finalize, validasi target di BE dan file privat berizin; route cleanup internal terpisah.

## Batas verifikasi

Unit/integration test menggunakan mock untuk sebagian auth, assignment dan transaksi. Belum ada bukti browser HTTPS lintas perangkat, cutover FE–BE production, atau upload Google Drive nyata pada audit ini. Lihat [07](07-development-plan.md).

## Alur request dari browser hingga data

1. Browser membuka halaman Next.js. `AuthBootstrap` mencoba `GET /api/v1/auth/me` dan menentukan shell berdasarkan role yang dikembalikan BE.
2. Modul API workspace memanggil `core/api/http-client.ts` (Axios). Browser menyertakan cookie secara otomatis melalui `withCredentials`.
3. Untuk POST/PATCH/PUT/DELETE, FE memperoleh CSRF melalui `GET /auth/csrf` jika perlu dan mengirim `X-CSRF-Token`. BE mengecek `Origin` terhadap `CORS_ORIGIN`, cookie pembanding, tanda tangan dan ikatan CSRF ke refresh cookie.
4. `AuthMiddleware.authenticate` memverifikasi JWT access cookie, membaca sesi aktif beserta akun di DB, dan mengisi `req.user` dari role terbaru. Router menerapkan role; service/repository memeriksa scope area/proyek dan state data.
5. Controller membungkus data lewat `ResponseHelper`, atau error dikirim oleh error middleware. FE mengolah respons untuk UI; FE tidak menjadi sumber izin atau status akhir.

## Detail siklus auth

| Langkah | Browser/FE | BE/DB |
| --- | --- | --- |
| Login | Ambil CSRF, POST identifier dan password; tidak menyimpan token di storage | Cocokkan password, lock/recheck akun, buat sesi hash refresh, kirim cookie access/refresh serta profil dan CSRF JSON. |
| Request biasa | Cookie ikut otomatis; JavaScript tidak membaca access/refresh | Verifikasi signature dan `sid`, periksa sesi belum revoke/expired dan akun masih aktif; role memakai nilai DB. |
| Access kedaluwarsa | HTTP client mencoba refresh bersama; Web Locks mengurangi balapan antar-tab bila tersedia | Refresh cookie diverifikasi dan hash lama dibandingkan; hash dirotasi pada ID sesi yang sama, cookie baru dikirim. |
| Logout | POST dengan CSRF; FE menghapus profil, draft privat, cache/URL lokal, membatalkan upload dan menyiarkan logout antartab | Revoke refresh session dan hapus cookie. |
| Disable/reset/ubah role | Sesi FE akan gagal pada request berikutnya | BE mencabut sesi akun; request baru setelah commit ditolak. |

Hash lama yang sudah dirotasi ditolak. Kode saat ini tidak menyimpan seluruh riwayat keluarga refresh untuk otomatis mencabut semua sesi pada reuse token lama. Kegagalan jaringan FE tidak otomatis berarti akun tidak sah; cleanup sesi lokal terjadi pada kesalahan auth terminal.

## Matriks izin efektif

| Operasi | Owner | Admin | SPV | SM |
| --- | --- | --- | --- | --- |
| Membaca project/area | Lintas scope Office | Lintas scope Office | Penugasan sendiri | Area yang ditugaskan |
| Membuat/mengubah project atau area | Sesuai route Office | Sesuai route Office | Tidak | Tidak |
| Complete/archive/restore project | Ya | Tidak | Tidak | Tidak |
| Menugaskan SPV/SM | Ya | Ya | Tidak | Tidak |
| Mengirim harian SPV | Tidak | Tidak | Ya, area/tanggal sah | Tidak |
| Mengirim weekly/urgent SM | Tidak | Tidak | Tidak | Ya, area sah |
| Membaca laporan SPV | Ya | Ya | Laporan sesuai scope sendiri | Laporan area yang masih aktif termasuk histori sebelum assignment |
| Mencatat expense | Tidak | Tidak | Ya, area sendiri | Tidak |
| Membaca/mengekspor expense | Baca + CSV | Baca + CSV | Baca sendiri, tanpa ekspor | Baca scope, CSV |
| Pembayaran Freelance/Agent dan dokumen keluar | Sesuai route Owner | Tidak | Tidak | Tidak |

Tabel menyederhanakan guard router; keputusan akhir untuk satu record tetap milik service/repository dan guard file. Contohnya, pembacaan expense SM memakai tanggal transaksi dalam rentang assignment, sedangkan pembacaan laporan SPV historis memakai assignment area yang masih aktif. Perbedaan itu mengikuti keputusan produk.

## Alur laporan dan transaksi

Laporan harian tidak memiliki draft database sebagai tahap bisnis. FE dapat menyimpan draf sementara di `sessionStorage`; foto diunggah melalui sesi privat, lalu submit membuat laporan `SUBMITTED`. BE menghitung tanggal kewajiban dari rentang proyek/assignment dan hari libur rutin, mengambil tanggal tertua, menolak tanggal lain dengan `PREVIOUS_REPORT_REQUIRED`, dan mengecek ulang di transaksi submit. `isLate` dan `submittedAt` dicatat saat pengiriman; keterlambatan bukan alasan menutup submit. Tidak ada pengajuan revisi laporan karena fitur itu dibatalkan.

Weekly SM memakai `weekStart` hari Senin dan Sabtu sebagai hari jatuh tempo. Assignment harus mencakup Sabtu yang dilaporkan. Weekly minggu lalu tetap bisa dikirim dan dihitung terlambat bila melewati Sabtu 18 WIB. Urgent memakai route serta jenis tersendiri dan tidak memenuhi weekly. Ringkasan/dashboard, daftar berfilter, status obligation dan urutan ditentukan BE.

## File privat, caching dan integrasi

Upload umum membuat sesi dan metadata `StoredFile`, mengirim chunk sampai selesai, lalu mengaitkan file ke target yang diotorisasi. URI sesi Drive dienkripsi di DB; token OAuth tetap di BE. File disajikan melalui `/api/v1/files/:storedFileId/content` setelah auth dan pemeriksaan target, bukan URL Drive publik. Cache file memakai `private, no-cache, must-revalidate` dan `Vary: Cookie`; 304 baru boleh setelah izin diperiksa. Cleanup dipicu lewat POST maintenance Owner setelah Dashboard tampil, dengan cookie+CSRF. Route secret server-to-server lama tetap ada; tidak dibuat cron baru.

Produksi disarankan satu origin publik dengan rewrite `/api/*` di Next.js ke BE, HTTPS, origin allowlist yang tepat, dan koordinasi cutover karena sesi Bearer lama tidak kompatibel. CSP FE saat ini baru Report-Only; mengubahnya menjadi enforcement memerlukan pengujian aplikasi dan pihak ketiga yang digunakan.

## Protokol integritas unggah dan finalisasi — 9 Desember 2026

Reservasi memakai lock akun `FOR NO KEY UPDATE`, lalu sesi induk: hitung kuota, catat StoredFile/sesi Drive/slot foto **sebelum** I/O Drive. requestId UUID opsional membantu pengulangan init. Completion memakai lease file, verifikasi metadata dan decoder worker; intent checksum/metadata dicatat sebelum PATCH pada Drive ID yang sama. READY diterbitkan dalam transaksi setelah pemeriksaan status induk/file; checksum intent memulihkan PATCH sukses yang acknowledgement DB-nya gagal.

Finalisasi ReadCommitted memakai urutan proyek FOR SHARE → area FOR UPDATE → sesi → file terurut. Attachment, insert laporan, dan COMMITTED atomik; update status/timestamp dan jumlah row harus cocok. Retry maksimal tiga percobaan dengan jitter hanya untuk transaksi aborted P2034/40001/40P01; tidak memasukkan I/O Drive. Transaksi dibatasi maxWait 2 detik/timeout 10 detik. Tidak memakai session-level advisory lock. Trigger assignment membuat writer lain ikut mengunci area; trigger file mencegah attachment berstatus selain READY/terpakai dan perubahan status file terikat menjadi non-READY.

Pembatalan mengklaim state sebelum cleaner berjalan. Cleaner mengambil lease file yang sama dengan completion, lock dan periksa ulang semua referensi, klaim DELETE_PENDING, lalu hapus berdasarkan ID/URI registry. Kegagalan tetap pending. Lease database memakai waktu DB/token dan dapat pulih sesudah expiry tanpa koneksi sesi tetap.

PDF mengotorisasi dan membaca sumber sebelum cache. Key sumber+versi template, registry privat tujuh hari, deadline 60 detik sesudah source query, dua pekerjaan foto global dan satu decoder/renderer per instance. Resource worker JS heap bukan batas absolut alokasi native. Cleanup Owner terpisah, cooldown 15 menit, budget I/O 20 detik, batch maksimal lima upload dan dua PDF; tanpa kunjungan Owner atau cancel, pekerjaan dapat tertunda. Detail kapasitas lengkap ada pada [implementasi](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md).

Tes PostgreSQL lokal membuktikan kuota paralel, scope lock, submit/cancel dan integritas file lintas modul; bukan bukti E2E Drive, Supabase pooler staging atau performa produksi. Tidak ada deployment operasional oleh agen.

## Konteks SPV dan transaksi expense — 9 Desember 2026

Home memakai agregasi SQL kalender assignment aktif; FE membaca `assignmentSummary` tanpa menghitung pending. Expense memiliki endpoint konteks khusus SPV. Service menentukan konteks create dari sesi/assignment; repository memeriksa kembali assignment di transaksi dengan advisory lock supervisor, lock project/area dan file bukti. Payload create identik dengan ID existing menghasilkan record existing; isi berbeda konflik. List/count/summary memakai scope actor. List tidak mengambil riwayat penugasan Site Manager. Portal SPV memiliki tema lokal agar tidak bergantung pada ancestor shell.

## Audit query SPV lanjutan

Prisma Client menjadi default. ProjectReadRepository memakai predicate relasi assignment aktif langsung tanpa SELECT ID pendahulu. UploadImageResult findUnique/upsert, RuntimeLease release deleteMany, dan cleanup RateLimitBucket deleteMany menggantikan SQL sederhana. Kalender laporan, row/advisory locks, atomic counter dan conditional lease claim tetap hybrid SQL berparameter. [Pemetaan E2E dan alasan per query](AUDIT-QUERY-SPV-2026-12-09.md). Tidak ada perubahan schema/dependency.

## Delta arsitektur SM

Workspace SM memiliki home/project/finance reader dan renderer XLSX sendiri. Shared report session/write/submit repository hanya dipakai bersama uploader/file policy dan SM; controller tetap validasi → service → repository. Semua file ID dipagari target/area/actor; transaksi mengikat report/foto/hash/status. Auth cookie/CSRF dan Office CSV dipertahankan.
