# Implementasi Site Manager E2E — 10 Desember 2026

Status: **kode BE/FE diimplementasikan pada branch lokal `feat/site-manager-e2e` di kedua repository**. Belum commit, push, atau deploy. Migrasi baru diuji pada PostgreSQL dummy lokal, **belum diterapkan ke database aplikasi**.

Acuan: [rancangan SM](RANCANGAN-PERBAIKAN-SM-2026-12-10.md), keputusan pengguna terbaru, dan [model Excel sementara](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx). File HTML menjadi acuan tampilan; kode demo dan instruksi di dalamnya tidak menjadi aturan bisnis.

## 1. Cakupan hasil

| Area | Perilaku yang ada pada kode |
| --- | --- |
| Beranda | Ringkasan area/project aktif dan jumlah laporan belum terkirim; enam pintasan; preview project dikelompokkan, maksimal tiga; data dari backend. |
| Navigasi | Empat tab: Beranda, Laporan, Laporan SPV, Keuangan. Riwayat berada dalam Laporan; Project dari Beranda. Tab bawah disembunyikan pada form/detail/subhalaman. |
| Laporan rutin | Filter project, pagination backend, status kirim dipisahkan dari ketepatan waktu. Susulan tetap tersedia sesudah penugasan/project berakhir, selama Sabtu target berada dalam tanggung jawab dan kalender project. Kalender berhenti pada endDate/completedAt/archivedAt yang relevan. |
| Laporan mendesak | Tanggal kejadian wajib, default hari ini WIB; tidak masa depan; tanggal berada dalam penugasan yang masih aktif saat kirim. Boleh lebih dari satu/hari dan tidak menutup weekly. |
| Form | React Hook Form + Zod; Keterangan → Foto → Konfirmasi; dialog kirim final; teks/foto/caption sesuai batas SM. Dua worker unggahan, progress/error per foto, retry dan pembatalan. |
| Isian sementara | sessionStorage terpisah per akun/konteks; ID laporan stabil; metadata foto dipulihkan dan dicek terhadap sesi server. Berkas lokal yang hilang harus dipilih ulang. Logout/pergantian akun membersihkan prefix SM/SPV dan membatalkan pekerjaan lama. |
| Hasil kirim tidak pasti | Status sesi ditanyakan berdasarkan ID stabil; kirim ulang identik mengembalikan laporan yang sama; isi berbeda dengan ID sama ditolak. Weekly yang sudah ada ditolak sejak inisialisasi sesi/form context. |
| Riwayat/detail SM | Filter sebelum pagination; respons list berupa cuplikan dan photoCount; detail lengkap, penulis, periode/tanggal, ketepatan waktu, metadata foto dan viewer. Legacy urgent tanpa eventDate tetap berlabel Tanggal kirim. |
| Laporan SPV | Area aktif yang berizin, filter, pagination, cuplikan 200 karakter, photoCount, detail termasuk isi/cuaca/pekerja dan viewer. Tidak menambah approval, revisi, klasifikasi kendala, atau status dibaca. |
| Keuangan | Konteks area/project berizin termasuk history expense; filter project/area/minggu/kategori konsisten pada daftar, agregasi dan XLSX. Donut dan rekap area memakai agregasi backend, bukan satu halaman transaksi. |
| Project | Satu kartu/project; area/Supervisor dan jumlah area tanpa Supervisor hanya dari penugasan SM. Detail memuat tanggal penugasan serta akses Drawing aktif dan Comms. Count area pada endpoint project lama juga dibatasi. |
| Drawing/Comms | Baca dokumen project sesuai policy existing. Drawing aktif; Comms In/Out, pencarian, attachment-only pada UI; PDF/Word/Excel, tanpa fitur gambar baru. |
| Akun/Bantuan | Identitas akun sebenarnya, logout melalui API dan cache cleanup, bantuan tanpa nomor/email dummy. |

## 2. Tampilan dan penempatan komponen

- Tampilan mengikuti HTML prototipe: latar slate terang, header Beranda gradasi indigo–ungu, avatar inisial akun, kartu ringkasan mengambang, menu 3×2 berikon, kartu membulat, tab pil dan badge jumlah laporan.
- Shadcn tetap menjadi primitive untuk Button, Card, Badge, Select, Tabs, Input, Textarea, Progress dan Dialog. `site-manager-ui.css` membatasi warna/font/radius pada `.site-manager-shell` dan `.site-manager-portal`.
- Dialog/dropdown portal memakai wrapper khusus SM agar tidak mewarisi tema gelap Office. Viewer file bersama tetap gelap. Tidak mengubah tema global Office/SPV.
- Komponen fitur berada di `src/workspaces/fields/site-manager`; wrapper tampilan/navigasi berada pada `shell`. Shared dipakai untuk primitive shadcn, auth/HTTP, uploader, file viewer, dan policy sesi yang memang dibutuhkan lintas upload/file/report.
- Form tetap mengikuti model pengisian SPV, dengan isi dan kuota SM sendiri. Tidak menyalin WORK/NO_WORK, cuaca, atau jumlah pekerja ke form SM.
- Back/modal/viewer memiliki penanganan history khusus SM; navigasi sesudah pembatalan menunggu penutupan overlay. Recheck browser setelah perbaikan terakhir tidak dilanjutkan sesuai instruksi pengguna.
- Sentuhan minimal 44 px, safe area dan font Inter mengikuti acuan yang sudah tersedia. Tidak memasukkan CDN/script prototipe ke aplikasi.

## 3. Matriks akses yang ditegakkan

| Data/operasi | Batas server |
| --- | --- |
| Home/Project | Penugasan aktif; target tidak soft-deleted; project belum selesai/diarsipkan. Area/project count dari cakupan SM. |
| SPV dan fotonya | Assignment area aktif sekarang; isi sebelum mulai penugasan boleh dibaca. Tidak membuka seluruh history SPV sesudah tugas berakhir. |
| Weekly | Assignment mencakup Sabtu target; minggu Senin yang tidak masa depan; kalender project valid. Pengecualian arsip hanya untuk weekly yang sah. |
| Urgent | Assignment aktif hari kirim dan mencakup eventDate; project menerima laporan; bukan akses urgent ke semua area lama. |
| Laporan SM dan fotonya | Assignment pada Sabtu target weekly atau tanggal kirim WIB urgent. Author tidak menjadi bypass otomatis pada file guard. |
| Expense/list/agregasi/ekspor/file | Assignment mencakup expenseDate. Satu area yang berizin tidak membuka area lain dalam project yang sama. |
| File pending SM | Hanya uploader pemilik sesi OPEN yang masih valid, dengan target area/report cocok dan policy form yang masih sah. |

Cookie HttpOnly, CSRF, revoke sesi dan namespace role tetap dipertahankan. Otorisasi file berjalan sebelum conditional `304`, thumbnail, atau permintaan bytes Drive. Tidak ada token publik pada URL file. DTO tidak mengekspor driveFileId, URI unggahan terenkripsi, password atau kredensial.

## 4. Schema, transaksi dan cleanup

Perubahan additive ada pada `prisma/migrations/20261210120000_site_manager_e2e/migration.sql`:

1. `SiteManagerReport.eventDate DATE NULL`; data urgent lama tetap NULL, tanpa backfill tanggal yang dikarang.
2. `SiteManagerReportSubmission`: ID/reportId stabil, author/area/type/period, OPEN/FINALIZING/SUBMITTED/CANCELLED/EXPIRED, expiry 24 jam, submittedReportId unik, hash payload SHA-256 dan timestamp.
3. FK/unique/index dan CHECK konteks tanggal. Trigger perubahan assignment SM memakai guard area yang sudah tersedia pada migrasi unggah sebelumnya.

Urutan lock: scope actor/project/area → sesi SM → file yang telah diperiksa target/owner. Reservasi kuota diserialkan, maksimal 20 file hidup/sesi. Submit, kaitan foto dan status SUBMITTED berada dalam satu transaksi; perubahan assignment dicek ulang. Tidak ada I/O Drive di dalam transaksi submit.

Kirim ulang memeriksa konteks dan hash sebelum mengembalikan hasil. Kuota tidak bercampur dengan SPV (tetap 15). Pembatalan tidak menghapus file attached; cleaner menolak file report/finalizing/live session. Sesi OPEN expired dipensiunkan saat file diklaim cleaner. FINALIZING berada di transaksi; kegagalan transaksi rollback ke keadaan sebelumnya.

## 5. Kontrak HTTP aktif pada branch

Prefix `/api/v1/fields/site-manager`, role SITE_MANAGER; envelope ResponseHelper dan cookie/CSRF existing.

| Method/path | Hasil/parameter penting |
| --- | --- |
| GET `/home` | areas, maksimal tiga preview projects, businessDate, summary projectCount/areaCount/currentWeekMissing/overdueMissing. |
| GET `/projects/managed` | page/pageSize, project summary dan meta server; tidak menggandakan semua area pada list. |
| GET `/projects/:id/managed-summary` | Project berizin, daftar area SM, Supervisor, Drawing/Comms count. |
| GET `/reports/obligations` | projectId/page/pageSize → items, global summary, pilihan project termasuk laporan historis yang berizin, meta. |
| GET `/reports/form-context` | type/areaId/weekStart atau eventDate → area, businessDate, canCreate, blockedReason/reportId jika weekly sudah ada. |
| POST `/reports/upload-sessions` | reportId + konteks → sessionId/reportId/expiresAt/status/context. Pada implementasi ini sessionId sama dengan reportId stabil. |
| GET `/reports/upload-sessions/:sessionId/status` | Status otoritatif milik actor, reportId bila tersimpan, expiry dan ID file READY pada sesi OPEN. |
| DELETE `/reports/upload-sessions/:sessionId` | Batalkan sesi actor yang belum final; file belum attached menjadi DELETE_PENDING. |
| POST `/reports/weekly` | sessionId/reportId/areaId/weekStart/bodyBlocks/photos. |
| POST `/reports/urgent` | sessionId/reportId/areaId/eventDate/bodyBlocks/photos. |
| GET `/reports` | projectId/areaId/type/page/pageSize; cuplikan dan photoCount, tanpa body/foto lengkap. |
| GET `/reports/:reportId` | Detail lengkap dan metadata foto. Office tetap memakai reader bersama dengan DTO lengkap. |
| GET `/supervisor-reports` | Filter existing + pagination, preview dan photoCount. |
| GET `/expenses/context` | Project/area aktif atau history expense yang sah. |
| GET `/expenses` | projectId/areaId/dateFrom/dateTo/category/page/pageSize; filter sebelum pagination/count. |
| GET `/expenses/weekly-summary` | projectId/areaId/weekStart/category; total/count/foto, lima kategori, areaBreakdown. |
| GET `/expenses/export.xlsx` | Filter sama dengan summary; MIME XLSX dan Content-Disposition aman; private/no-store. |
| GET `/projects/:projectId/drawings`, `/comms` | Reader existing; UI Comms meminta attachmentsOnly/direction/search. |

Upload bytes tetap melalui `/api/v1/uploads/sessions/**`; file tetap `/api/v1/files/:id/content`. Endpoint CSV lama dipertahankan untuk kompatibilitas; UI SM memakai XLSX, CSV Office tidak diganti. Batas payload: 1–50 blok/5.000 karakter per blok/50.000 total; 1–20 foto JPG/PNG/WebP ≤5 MB/foto, caption wajib ≤500.

Kode error tambahan: `SM_SESSION_INVALID` (409), `SM_SUBMISSION_CONFLICT` (409), `EXPENSE_EXPORT_PRECISION` (422). Error scope, validasi tanggal, weekly exists, photo count dan export >5.000 memakai katalog existing.

## 6. XLSX sesuai model pilihan pengguna

Renderer khusus berada dalam workspace SM `finance/export`, memakai template berversi dan ZIP/XML adapter Node `zlib`. **Tidak memasang dependency baru.** Binary template dibundel sebagai asset JSON berhash agar tersedia pada build; salinan referensi dan file Downloads tidak ditulis ulang.

- Dua sheet: Dashboard & Rekap dan Data Transaksi; dua native chart, style, table, freeze dan relationship template dipertahankan.
- Rekap area/kategori/matriks/tren, tabel dan referensi chart/dropdown/named range/cetak mengikuti dataset. Print area mencakup grafik, bukan hanya baris sel terakhir.
- Nilai transaksi literal; input berawalan formula tetap teks. Tanggal dan rupiah bertipe benar. Supervisor transaksi berasal dari pembuat expense; tidak lookup ulang ke assignment sekarang.
- Query snapshot berizin dibatasi 5.001 untuk mendeteksi batas ekspor 5.000. Rekap dihitung dari snapshot yang sama. BigInt diperiksa terhadap presisi 15 digit Excel, termasuk total agregat.
- Cache angka/formula/chart tersedia. Subtotal lokal mengikuti filter tabel; Dashboard seluruh snapshot. Tabel kosong tidak mengandung transaksi fiktif atau kelengkapan bukti 100% palsu.
- Tren sampai tanggal aktual ekspor; estimasi tujuh hari diberi label estimasi aritmetika. Ekspor bukan fitur impor/edit database atau sinkronisasi Google Sheets.

Hash referensi v1: `36399864484bd8de5146db8d1b4a5fcfbbcd9abb1fc82f8057bd6e4e333a2709`.

## 7. Bukti verifikasi

| Pemeriksaan | Hasil |
| --- | --- |
| Baseline sebelum kode | BE 199 tes; FE 98 tes lulus. |
| Suite BE sesudah implementasi | **212 tes, 48 file lulus**. |
| Suite FE sesudah implementasi | **103 tes, 27 suite lulus**. |
| Typecheck/lint/build BE | Lulus; typecheck scripts dan audit boundaries juga lulus. |
| Typecheck/lint/build FE | **Lulus pada hasil final**. Percobaan dalam sandbox sempat gagal mengunduh Google Fonts; build diulang dengan akses jaringan, tanpa mengganti konfigurasi/font atau melemahkan pemeriksaan. |
| PostgreSQL nyata terpisah | Migrasi additive dari layout pra-SM; 21 reservasi paralel menghasilkan tepat 20 slot; submit identik bersamaan satu laporan; perubahan payload conflict; cancel/submit race dan cleaner melindungi file attached. |
| Scope/HTTP nyata | Cookie login, CSRF, role, Home/project, cuplikan/pagination, weekly arsip, urgent area lama ditolak; expense area lain tidak masuk list/agregasi/XLSX. MIME/PK XLSX benar. File attached dan bukti expense area lain tetap 403 saat If-None-Match; pemilik yang sah 304; akun dinonaktifkan 401. |
| Workbook fixture | 24 transaksi = Rp16.830.000, 36 foto; dua chart; 0/1/7 area, data kosong, >24 baris, literal injection dan presisi diuji. |
| Pembaca independen | openpyxl membaca ekspor hasil aplikasi: dua sheet, dua native chart, cache total/count/foto sesuai, TblTransaksi/freeze/print area benar. ZIP CRC dan seluruh XML/relationship lolos parser. |

Script `npm run test:sm-e2e` hanya menerima URL localhost dengan nama awal `sm_audit_...`, membuat database acak terpisah dan menghapusnya setelah selesai. Tidak mengambil URL operasional sebagai default dan tidak mengubah database aplikasi. Sesi browser memakai kredensial/record dummy dan Drive kosong.

Browser GPT sempat memverifikasi login, Home, empat tab, status kewajiban, Riwayat, filter/totals Keuangan, tombol ekspor, pemilihan area form, tanggal default, perpindahan tahap dan validasi foto wajib. Selanjutnya pengguna **meminta berhenti mengecek browser**; permintaan dipatuhi. Penyesuaian tampilan terakhir didasarkan pada HTML dan verifikasi kode, bukan klaim pixel-perfect hasil browser.

## 8. Batas verifikasi dan penerapan

Yang masih memerlukan lingkungan penerapan: upload/download Google Drive nyata, login HTTPS/Secure cookie, Android Back/gesture dan seluruh viewport setelah penyesuaian terakhir, pembukaan/recalculation native Excel tanpa repair, serta impor Google Sheets jika akan dijanjikan. Otomasi pemilih file/penangkapan unduhan browser tidak selesai; tidak dihitung sebagai PASS upload browser.

Pemeriksaan otomatis/HTTP lokal bukan bukti absolut tidak pernah ada kebocoran data pada semua lingkungan. Batas role/assignment/file diuji dengan skenario penolakan nyata; tetap lakukan uji staging sebelum production.

Urutan penerapan:

1. Review diff BE/FE pada branch baru; tidak ada dependency produksi baru.
2. Backup dan tinjau daftar migrasi pending pada database target. `prisma migrate deploy` menerapkan **semua** migrasi pending, termasuk migrasi lama; jangan menjalankannya tanpa memeriksa gate timestamp/SQL yang sudah dicatat sebelumnya.
3. Pastikan migrasi sebelumnya yang menyediakan `app_lock_assignment_area()` sudah terpasang, lalu terapkan migrasi SM melalui prosedur proyek pada staging. Generate Prisma Client pada build target.
4. Uji akun SM aktif/mantan/area lain, Office dan SPV; Drive nyata dan kondisi jaringan gagal; periksa output Excel bersama client.
5. Rilis BE/FE terkoordinasi. Jangan menjalankan FE baru terhadap BE/schema lama. Rollback aplikasi berpasangan; pertahankan kolom/tabel additive dan data sesi sebagai bukti, jangan drop data baru untuk rollback cepat.

Server FE/BE audit pada port 4317/4318 dihentikan sesuai permintaan pengguna; tidak ada server development lain yang dihentikan atau dinyalakan ulang. Commit/push/merge/deploy tidak dilakukan.
