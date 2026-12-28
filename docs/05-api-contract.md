# 05 — Kontrak API yang dimount

## Provisioning storage bertahap serverless (tanpa worker daemon) — 28 Desember 2026

- `GET /api/v1/office/projects/:id/storage-status` (OWNER/ADMIN): tetap **read-only DB**, tanpa operasi Drive atau requeue. Response menambah field aman `jobStatus`, `attemptCount`, `nextRetryAt`, `problem` (`FOLDER_UNAVAILABLE`, `DRIVE_AUTH`, `DRIVE_ACCESS`, `DRIVE_TEMPORARY`, `STORAGE_CHECK_REQUIRED`, atau `null`).
- `POST /api/v1/office/projects/:id/storage-ensure` (OWNER/ADMIN, CSRF, rate limit `180/jam` per aktor): memajukan **satu langkah pendek** (soft budget `5,5` detik, hard timeout `8` detik, lease `30` detik — aman untuk Vercel Hobby 10 detik) bagi `GLOBAL_SYNC` (bila belum `DONE`) atau `PROJECT_SYNC` milik project tersebut. Mengembalikan snapshot status yang sama ditambah `progressed: boolean`. Tidak menerima `folderId`/`parentId`/`rootId` dari client dan tidak pernah mengembalikan `lock_token`, ID Drive, token OAuth, atau error provider mentah.
- Daemon `src/storage-worker.ts` telah dihapus; `ProjectStorageGate` di FE memanggil `POST storage-ensure` berurutan saat `PENDING`/`RETRY_WAIT` jatuh tempo.

## Kesiapan storage Owner/Admin — 18 Desember 2026

GET `/api/v1/office/projects/:id/storage-status`, authentication existing, role OWNER/ADMIN. Read-only DB, tanpa Drive request atau requeue. Project tidak ditemukan: 404; role ditolak: 403. Respons sukses memakai envelope existing, data:

```json
{"state":"PREPARING","readyCount":3,"totalCount":7,"startedAt":"2026-12-18T12:00:00.000Z","retrying":false,"takingLonger":false,"projectName":"Villa Ubud"}
```

`state`: PREPARING selama antrean/loop/retry; READY hanya jika ketujuh scope persis READY dan tidak ada job BLOCKED; ATTENTION bila ada folder/job BLOCKED, job hilang dengan folder belum lengkap, atau job DONE tetapi folder belum lengkap. `startedAt` nullable jika job tidak ada. `takingLonger` berarti umur job lebih dari 60 detik, bukan pembatalan. Tidak mengekspos ID Drive atau error operasional. Create response tetap existing; FE menunggu kesiapan setelah POST commit. [Pengukuran dan alur FE](UJI-WAKTU-DAN-FE-TUNGGU-FOLDER-2026-12-18.md).

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

Catatan implementasi: [hasil kode, verifikasi dan human gate](IMPLEMENTASI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md).

## Delta perilaku storage yang dirancang — 18 Desember 2026

**Kode lokal tersedia; generate/migrate dan aktivasi belum dilakukan.** [Rancangan folder dan penamaan file](RANCANGAN-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md) mempertahankan DTO create project/upload dan auth cookie+CSRF. Create project akan mengembalikan sukses sesudah commit project+job tanpa menunggu Drive. Upload baru hanya memakai registry siap; belum siap mendapat `409 CONFLICT` dengan pesan penyimpanan sedang disiapkan, masalah folder terkonfirmasi memakai `STORAGE_UNAVAILABLE` sesuai katalog existing. Tidak ada folder ID/token Drive dikirim ke FE, endpoint polling baru, atau fallback root. Receipt `fileName` memakai label manusiawi; retry sesi mengembalikan nama/folder tersimpan. Completion READY non-gambar menjadi idempoten tanpa mengubah otorisasi/expiry. Worker adalah proses server-side terpisah. [Developer backup](RANCANGAN-ROLE-DEVELOPER-BACKUP-2026-12-18.md) belum menambah role, endpoint atau hak akses.

## Revisi akun dan daftar SPV — 15 Desember 2026

Acuan terbaru: [drawer profil, Laporan Harian dan Riwayat](REVISI-AKUN-LAPORAN-RIWAYAT-SPV-2026-12-15.md). Drawer akun bawah membuka Profil/Bantuan khusus SPV; navbar tetap existing. Laporan Tertunda memakai total respons server, kartu aktif Perlu Segera Dibuat dan antrean terkunci. DTO kewajiban menambah `requiredReportDate` dari server. Riwayat memakai kartu bertanggal/status/waktu kirim/Detail dengan pagination. Query detail SPV memaksa pemilik pada kondisi repository; daftar/penugasan tetap dari aktor sesi. Tidak ada endpoint atau schema baru.

## Delta kewajiban SPV — 15 Desember 2026

`GET /api/v1/fields/supervisor/reports/my-obligations` hanya mengembalikan tanggal wajib yang belum dibuat: `reportId: null`, `action: CREATE_REPORT`, status MISSING/READY. SUBMITTED dikecualikan sebelum count/pagination, termasuk laporan terkirim terlambat. `status=ALL` berarti seluruh kewajiban belum dibuat; parameter legacy LATE tetap diterima tetapi hasilnya kosong. Riwayat tetap `GET /api/v1/fields/supervisor/reports?scope=own`; tidak mengubah endpoint submit, tanggal tertua, cutoff atau otorisasi.

Bukti HTTP/PostgreSQL/browser dan batas: [laporan perubahan](PENYELARASAN-DESAIN-DAN-KEWAJIBAN-SPV-2026-12-15.md).

## Kontrak pengiriman foto SM dan finalisasi SM/SPV - 14 Desember 2026

### Sesi unggah foto SM

`POST /api/v1/uploads/sessions`, cookie auth dan CSRF existing, menerima payload berikut untuk purpose SM:

```json
{
  "purpose": "site-manager-report-photo",
  "areaId": "<UUID area>",
  "reportId": "<UUID laporan/sesi SM>",
  "photoOrder": 3,
  "file": { "fileName": "IMG_1234.png", "contentType": "image/png", "fileSizeBytes": 250000 }
}
```

`file.requestId` UUID tetap opsional. `photoOrder` integer 1-20, opsional untuk kompatibilitas klien lama; omitted memakai 1. FE baru selalu mengirim posisi 1-based, termasuk retry foto. Field ini khusus purpose SM, tidak mengubah limit/protokol purpose lainnya.

Receipt fileName mengikuti `RPT-{PROJECT}-{AREA}-{YYYYMMDD}-P{NN}-{6HEX}.{ext}`. Contoh `RPT-RUK26-A-20261214-P03-A1B2C3.png`; hasil completion normalisasi JPEG menjadi nama dengan .jpg. Kode proyek/area dan tanggal tidak diterima dari klien: diambil dari area serta sesi yang telah lolos otorisasi. WEEKLY memakai weekStart; URGENT memakai eventDate. Suffix baru membedakan upload pengganti; file READY yang dipakai ulang tidak diganti nama.

### Submit dan pemulihan

Endpoint weekly/urgent, payload bodyBlocks/photos/sessionId/reportId, status endpoint sesi, dan kontrak sukses tetap existing. SM menolak himpunan foto tidak eligible melalui SITE_MANAGER_REPORT_PHOTO_INVALID; submit identik mengembalikan laporan yang sama dan payload berbeda SM_SUBMISSION_CONFLICT. SPV mempertahankan status sesi/token finalisasi, batas 15 dan error existing. Foto belum READY, salah pemilik/target atau sudah terkait domain tidak dapat dikaitkan.

Client tidak boleh menyimpulkan sukses dari semua byte terkirim. Status OPEN berarti belum committed dan boleh mencoba kembali memakai ID/sesi yang sama; FINALIZING atau gangguan koneksi memerlukan pemeriksaan hasil terlebih dahulu; SUBMITTED berarti sukses. Sesi/chunk/complete tetap dapat mengakses DB seperti sebelumnya, tetapi event progres di browser tidak memanggil endpoint baru atau polling DB. Error database/5xx tidak boleh diubah menjadi sukses palsu.

## Perubahan schema dan seed — 13 Desember 2026

Lihat [PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md](PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md) untuk keputusan terbaru. Lokasi per laporan harian dan ReportUnlock dikeluarkan dari source/schema target; lokasi proyek tetap ada. Seed baru melakukan reset tabel aplikasi secara eksplisit dan memakai username role. Generate, migrasi, seed, dan validasi constraint baru belum dijalankan serta menunggu persetujuan pengguna. Catatan lama di bawah bersifat historis bila bertentangan dengan perubahan ini.


## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

Base `/api/v1`; respons JSON umumnya `ResponseHelper` dengan `success`, `message`, `data` dan `meta` bila paginasi. Endpoint file, CSV dan PDF mengirim konten biner/teks. Detail payload, validasi, status dan error harus dibaca dari `*.validation.ts`, controller dan `core/errors/errors.ts`; tabel ini memetakan **route aktif**, bukan seluruh DTO lama.

| Namespace | Endpoint aktif utama | Akses |
| --- | --- | --- |
| `/health` | GET | publik |
| `/auth` | GET `csrf`, POST `login`, POST `refresh`, POST `logout`, GET `me` | `me` butuh sesi |
| `/files` | GET `/:storedFileId/content` | sesi dan izin target file |
| `/uploads` | POST `sessions`, GET `sessions/:id`, PUT `sessions/:id/chunks`, POST `sessions/:id/complete`, DELETE `sessions/:id` | sesi dan izin target |
| `/uploads` | POST `cleanup` | secret server-to-server legacy; pengecualian CSRF browser, bukan pemicu UI |
| `/uploads` | POST `maintenance/cleanup` | Owner saja; cookie + CSRF, dipicu terpisah sesudah Dashboard tampil |
| `/office/projects` | GET daftar/detail/archive; POST buat/complete/archive/restore; PATCH detail | Office, mutasi sesuai role |
| `/office/projects/:projectId/areas`, `/office/areas` | GET area/riwayat; POST area/penugasan SPV/SM; PATCH area | baca Office; mutasi Owner/Admin |
| `/office/projects/:projectId/{drawings,documents,comms}` | GET/POST dan aksi detail sesuai router; alias `/office/{drawings,documents,comms}` | role/scope per aksi |
| `/office/reports` | GET daftar, `archive`, `/:id`, `/:id/pdf` | Office |
| `/office/site-manager/reports` | GET daftar/detail | Office |
| `/office/dashboard` | GET `summary`, `supervisor-lateness` | Office |
| `/office/expenses` | GET daftar, weekly-summary, export, detail | Office; export CSV |
| `/office/exports` | GET `daily-report-pdf`, `monthly-report-pdf`, `monthly-report-summary`, `daily-report-range-pdf` | Office sesuai guard |
| `/office/payments`, `/office/hr/agents`, `/office/users` | pembayaran Freelance, kontrak/cicilan Agent, akun | role sesuai route; Agent Owner saja |
| `/fields/supervisor` | GET `home`, `projects` dan subresource, `expenses` dan `reports` | SPV |
| `/fields/supervisor/reports` | GET `my-obligations`, `my-areas-status`, daftar/detail; POST `upload-sessions`, `submit`; DELETE upload-session | SPV; submit tanggal tertua |
| `/fields/site-manager` | GET `home`, `projects` dan subresource, `expenses`, `supervisor-reports` | SM |
| `/fields/site-manager/reports` | GET `obligations`, daftar/detail; POST `weekly`, `urgent` | SM |

Auth memakai cookie, tanpa Bearer fallback. `GET /auth/csrf` memberikan token CSRF JSON; login/refresh memberikan cookie dan profil/status, bukan token mentah JSON. Semua mutasi browser memerlukan `Origin` yang diizinkan dan `X-CSRF-Token`, kecuali cleanup internal. Route lama `/field/*`, `/projects`, `/reports`, `/reports/*/unlock`, dan `/reports/*/revision*` tidak dimount di base API dan harus diperlakukan 404. FE memakai route baru di atas; jangan menebak hanya dari nama metode API client.

Kesalahan penting: `401` untuk sesi tak sah/expired, `403 CSRF_INVALID` atau larangan role/scope, `409 PREVIOUS_REPORT_REQUIRED` bila melompati tanggal laporan tertua. Kode error rinci tetap ditentukan katalog BE. Endpoint revisi laporan **sengaja tidak ada karena fitur dibatalkan**. Ekspor expense bukan file Excel `.xlsx`.

## Amplop respons dan transport

```json
{"success":true,"message":"...","data":{}}
```

Daftar berpaginasi menambah `meta: {page,pageSize,totalItems,totalPages,hasNextPage,hasPreviousPage}`; beberapa endpoint menambah ringkasan seperti `tabCounts` atau `summary`. Error JSON berbentuk `{"success":false,"error":{"code":"...","message":"..."}}`, dapat menambah `fields` untuk validasi. PDF, file privat dan CSV memakai content type masing-masing dan tidak dibungkus JSON.

Auth cookie: `GET /auth/csrf` mengembalikan `data.csrfToken`; `POST /auth/login` menerima `{identifier,password}` dan mengembalikan `{user,csrfToken}` sambil menyetel cookie. `POST /auth/refresh` memakai refresh cookie dan mengembalikan `{refreshed:true,csrfToken}`; `POST /auth/logout` mencabut sesi; `GET /auth/me` mengembalikan profil. Token access/refresh tidak dikirim sebagai field JSON dan Bearer tidak didukung. Untuk mutasi browser, kirim `Origin` yang terdaftar dan `X-CSRF-Token`; FE memakai `withCredentials:true`.

## Route Office yang terpasang

Prefix semua baris berikut `/api/v1/office`. Parent router hanya mengizinkan `OWNER` atau `ADMIN`; route tertentu lebih sempit.

| Modul | Method dan path lokal | Catatan akses/fungsi |
| --- | --- | --- |
| Project | GET `/projects`, `/projects/archive`, `/projects/:id`; POST `/projects`; PATCH `/projects/:id` | Baca/list Office; buat/ubah Owner/Admin. Filter/arsip ditentukan BE. |
| Lifecycle project | POST `/projects/:id/complete`, `/projects/:id/archive`, `/projects/:id/restore` | Owner saja. |
| Area | GET `/projects/:projectId/areas`; POST pada path sama; PATCH `/areas/:areaId`; GET `/areas/:areaId/assignments`; POST `/areas/:areaId/assignments`, `/areas/:areaId/site-manager-assignments` | Baca sesuai scope Office; mutasi Owner/Admin. |
| Drawing | GET/POST `/projects/:projectId/drawings`; POST `/drawings/:id/archive` | Baca Owner/Admin; buat/arsip Owner. Ada alias router `/drawings`. |
| Dokumen keluar | GET/POST `/projects/:projectId/documents`; DELETE `/documents/:id` | Owner saja. Ada alias router `/documents`. |
| Comms | GET/POST `/projects/:projectId/comms`; PATCH `/comms/:id` | Office dapat baca; mutasi sesuai guard Owner/Admin. Ada alias `/comms`. |
| Laporan SPV | GET `/reports`, `/reports/archive`, `/reports/:id`, `/reports/:id/pdf` | Owner/Admin; tidak ada edit/revisi aktif. |
| Laporan SM | GET `/site-manager/reports`, `/site-manager/reports/:reportId` | Owner/Admin. |
| Dashboard | GET `/dashboard/summary`, `/dashboard/supervisor-lateness` | BE menghitung filter, KPI dan ringkasan. |
| Expense | GET `/expenses`, `/expenses/weekly-summary`, `/expenses/export`, `/expenses/:expenseId` | Owner/Admin membaca/ekspor; POST tidak efektif untuk role Office karena route khusus SPV ditutup parent Office. |
| Export laporan | GET `/exports/daily-report-pdf`, `/exports/monthly-report-pdf`, `/exports/monthly-report-summary`, `/exports/daily-report-range-pdf` | Owner/Admin; route PDF memakai rate limit. |
| Freelance payment | GET/POST `/payments/people`, GET/POST `/payments/people/:personId/records`, PATCH `/payments/records/:id` | Owner saja. |
| Agent payment | GET/POST `/hr/agents`, GET/PATCH `/hr/agents/:agentId`, GET/POST `/hr/agents/:agentId/payments`, POST `/hr/agents/:agentId/payments/:paymentId/void`, GET/POST `/hr/agents/:agentId/notes`, PATCH/DELETE `/hr/agents/:agentId/notes/:noteId` | Owner saja. |
| Akun | GET/POST `/users`, PATCH `/users/:id`, `/users/:id/reset-password`, `/users/:id/status` | Owner/Admin parent; service memeriksa hak mutasi akun. |

## Route Field yang terpasang

Prefix `/api/v1/fields/supervisor` memerlukan role `SUPERVISOR`; prefix `/api/v1/fields/site-manager` memerlukan `SITE_MANAGER`. Guard service masih memeriksa penugasan dan target spesifik.

| Role | Method dan path lokal | Kontrak penting |
| --- | --- | --- |
| SPV | GET `/home`, `/projects`, `/projects/:projectId/areas`, `/projects/:projectId/drawings`, `/projects/:projectId/comms`, `/projects/:id` | Baca data yang ada dalam scope SPV. |
| SPV | GET `/reports/my-obligations`, `/reports/my-areas-status`, `/reports`, `/reports/:id` | Kewajiban, `nextAllowedReportDate`, `wouldBeLate`, `canCreate`, `blockedReason` berasal dari BE. Daftar dapat berpaginasi. |
| SPV | POST `/reports/upload-sessions`, DELETE `/reports/upload-sessions/:sessionId`, POST `/reports/submit` | `submit` memerlukan `sessionId`, `areaId`, `reportDate`, `reportType` dan 1–15 foto; BE mengecek urutan tertua lagi. |
| SPV | GET `/expenses`, `/expenses/weekly-summary`, `/expenses/:expenseId`; POST `/expenses` | Create memerlukan UUID expense, project/area, tanggal, kategori, nominal positif, keterangan dan `proofStoredFileId`. Tidak ada export. |
| SM | GET `/home`, `/projects`, subresource area/drawing/comms, detail | Baca beberapa area yang ditugaskan. |
| SM | GET `/reports/obligations`, `/reports`, `/reports/:reportId`; POST `/reports/weekly`, `/reports/urgent` | Weekly menerima `weekStart` hari Senin, untuk minggu sekarang/lampau, dan memeriksa assignment pada Sabtu. Urgent tidak mengisi weekly. Body memiliki blok teks dan foto privat. |
| SM | GET `/supervisor-reports`, `/supervisor-reports/:id` | Baca laporan SPV dari area aktif, termasuk sebelum assignment dimulai. |
| SM | GET `/expenses`, `/expenses/weekly-summary`, `/expenses/export`, `/expenses/:expenseId` | Baca scope expense sesuai tanggal assignment; export CSV. |

## Upload, file, dan ekspor CSV

`POST /api/v1/uploads/sessions` membuat sesi file dengan target yang divalidasi; `GET /sessions/:uploadSessionId` membaca status; `PUT /sessions/:uploadSessionId/chunks` menerima `application/octet-stream` dengan batas 4 MiB per request; `POST /complete` finalisasi; `DELETE /sessions/:uploadSessionId` membatalkan. `GET /api/v1/files/:storedFileId/content` memeriksa auth dan scope sebelum menyajikan isi. `POST /api/v1/uploads/cleanup` tetap tersedia untuk caller server-to-server dengan `UPLOAD_CLEANUP_TOKEN`, bukan endpoint UI. Browser memakai POST `/api/v1/uploads/maintenance/cleanup` khusus Owner dengan CSRF; tidak dibuat cron baru.

Expense export tersedia pada `GET /api/v1/office/expenses/export` dan `GET /api/v1/fields/site-manager/expenses/export`, dengan query `projectId` UUID dan `weekStart` tanggal Senin `YYYY-MM-DD`. BE menulis `Content-Type: text/csv; charset=utf-8` dan `Content-Disposition: attachment; filename="pengeluaran-<weekStart>.csv"`; FE menyimpan Blob dengan ekstensi `.csv`. Baris dibatasi 5.000 dan sel berawalan formula spreadsheet di-escape untuk mengurangi risiko CSV injection.

## Error yang perlu ditangani caller

| Kode | Situasi | Tindakan FE |
| --- | --- | --- |
| `AUTHENTICATION_REQUIRED`, `ACCESS_TOKEN_EXPIRED` | Sesi hilang/access habis | Coba refresh sesuai HTTP client; jika gagal terminal, kembali login. |
| `REFRESH_TOKEN_INVALID`, `ACCOUNT_INACTIVE` | Refresh tak sah atau akun dinonaktifkan | Bersihkan sesi/cache privat; jangan ulang tanpa login. |
| `CSRF_INVALID` | Token/Origin tidak cocok | HTTP client memperoleh CSRF baru dan mencoba sekali lagi. |
| `FORBIDDEN`, `AREA_SCOPE_FORBIDDEN` | Role/area tidak diizinkan | Tampilkan penolakan; jangan mengganti keputusan BE dengan UI. |
| `PREVIOUS_REPORT_REQUIRED` | SPV melompati tanggal wajib tertua | Tampilkan tanggal yang diminta BE, muat ulang obligation. |
| `SITE_MANAGER_WEEKLY_REPORT_EXISTS` | Weekly area/minggu sudah ada | Muat ulang daftar agar tidak membuat duplikat. |
| `EXPENSE_EXPORT_TOO_LARGE` | Ekspor lebih dari 5.000 baris | Minta rentang/minggu lebih sempit sesuai pesan API. |

Nama/status seluruh error berada di `src/core/errors/{common,domain}-errors.ts`; tabel ini hanya memilih error yang memengaruhi alur FE utama.

## Perubahan kontrak upload/PDF — 9 Desember 2026

### Init dan submit SPV

`POST /api/v1/uploads/sessions` untuk foto SPV menerima bentuk berikut (placeholder UUID harus diganti):

```json
{
  "reportSessionId": "<UUID sesi laporan>",
  "areaId": "<UUID area>",
  "reportDate": "2026-12-09",
  "photoOrder": 1,
  "file": {
    "requestId": "<UUID stabil untuk pengulangan init aktif>",
    "fileName": "foto.heic",
    "contentType": "image/heic",
    "fileSizeBytes": 1000000
  }
}
```

`file.requestId` opsional, UUID; hanya dapat digunakan ulang untuk reservasi milik akun/target/purpose/ukuran/MIME yang sama dan masih aktif. Bukan jaminan pengulangan init setelah READY/expiry. `reportDate` harus tanggal kalender ISO, `photoOrder` 1–15 (default 1). Sumber SPV menerima `image/jpeg`, `image/png`, `image/heic`, `image/heif` maksimal 5 MiB. Metadata/ekstensi bukan bukti isi: decoder memverifikasi gambar sebelum READY. Completion berada di `POST /api/v1/uploads/sessions/:uploadSessionId/complete` dan dapat membutuhkan normalisasi; FE timeout 60 detik, retry terbatas untuk error sementara.

`POST /api/v1/fields/supervisor/reports/submit` memerlukan 1–15 foto unik dengan sortOrder integer 0–14, tanpa ID/order duplikat. Referensi file harus dimiliki peminta, READY, purpose/target/sesi sesuai dan belum digunakan. WORK/NO_WORK dan aturan tanggal/isi sebelumnya tetap berlaku. Tidak ada endpoint revisi/pembatalan laporan terkirim.

### Maintenance Owner

`POST /api/v1/uploads/maintenance/cleanup`: body tidak berisi ID file/folder untuk dihapus; backend memilih registry. Respons sukses dalam amplop standar:

```json
{"success":true,"message":"Pemeliharaan penyimpanan selesai.","data":{"skipped":false,"filesDeleted":0,"failures":0}}
```

Selama cooldown/lease global 15 menit, respons dapat `skipped:true`. Angka filesDeleted untuk upload yang dihapus, bukan jumlah PDF cache; failures merangkum kegagalan yang ditunda, bukan daftar identifier privat. Satu pemicu maksimal lima upload/dua PDF, budget I/O 20 detik. Error maintenance tidak boleh menggagalkan UI dashboard. Admin/SPV/SM mendapat FORBIDDEN; cookie dan CSRF diwajibkan. Route legacy secret tidak dikirim ke browser.

### Error dan kapasitas

| Kode | Arti dan penanganan |
| --- | --- |
| `INVALID_PHOTO_COUNT` | Lebih dari kuota 15/kuota penuh; jangan terus membuat sesi baru. |
| `INVALID_FILE_REFERENCE` | Kepemilikan/target/status/metadata tidak sesuai atau guard DB menolak file yang terikat; jangan retry dengan identitas file lain secara otomatis. |
| `UNSUPPORTED_FILE_TYPE`, `FILE_TOO_LARGE` | Format/isi/resolusi/ukuran tidak memenuhi batas; pilih gambar valid. |
| `RATE_LIMITED`, `CONFLICT` | Kapasitas/lease sedang terpakai; retry terbatas dengan jeda. Bukan alasan menjalankan upload paralel tanpa batas. |
| `UPLOAD_SESSION_EXPIRED`, `UPLOAD_SESSION_FINALIZING`, `UPLOAD_OFFSET_CONFLICT` | Rekonsiliasi state/offset; jangan membatalkan paksa file yang sudah terikat. |
| `PDF_EXPORT_TOO_LARGE` | Sumber/hasil ekspor melebihi batas; perkecil rentang. |
| `PDF_PHOTO_UNAVAILABLE` | Foto/render belum dapat diproses; ekspor tidak dinyatakan lengkap. |

PDF tetap biner `application/pdf`; otorisasi/query sumber mendahului cache privat tujuh hari. Maksimal 128 sumber, 5 MiB per sumber, hasil 25 MiB; budget 60 detik sesudah query sumber, timeout FE 75 detik. Cache hit mengunduh PDF jadi, bukan menjalankan ulang renderer. Format/kuota modul SM/Drawing/Comms tidak disamakan dengan foto SPV. Lihat [batas aktual](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md).

## Delta SPV — 9 Desember 2026

Semua path berikut di bawah `/api/v1/fields/supervisor`, autentikasi/role SPV tetap wajib.

| Endpoint | Kontrak aktif |
| --- | --- |
| GET `/home` | Mengganti `weeklySummary` dengan `assignmentSummary: {onTime:number,late:number,missing:number}`. Seluruh penugasan area/project aktif, sampai hari ini WIB; hari libur/tanggal mendatang dikecualikan. `reportTasks` tetap tersedia. |
| GET `/expenses/context` | `{active:null atau {project:{id,code,name},area:{id,code,name},startsOn,endsOn},history:[{project,area}]}`. History hanya pasangan yang punya expense milik actor; active tidak diulang di history. Ganda -> 409 CONFLICT. |
| GET `/expenses` | Filter existing `projectId`, `areaId`, `dateFrom`, `dateTo`, `page`, `pageSize`; pemilik SPV selalu sesi. FE mengirim Senin–Minggu yang sama dengan summary. |
| GET `/expenses/weekly-summary` | `projectId` dan `weekStart` wajib; `areaId` opsional ditambahkan. Pemilik SPV dari sesi, agregasi sebelum respons. |
| POST `/expenses` | `expenseId`, category, expenseDate, amount, description, proofStoredFileId. `projectId`/`areaId` kini opsional sebagai assertion kompatibilitas; server menentukan konteks aktif dan menolak mismatch. |

Upload `expense-proof` tetap memakai areaId/projectId/expenseId/expenseDate agar metadata file terikat target. BE memeriksa konteks aktif dengan resolver yang sama. Create memeriksa kembali scope dalam transaksi, file READY/purpose/target/uploader, dan ID payload identik untuk retry. Tanggal sebelum assignment aktif ditolak 403 AREA_SCOPE_FORBIDDEN; tanggal mendatang memakai REPORT_DATE_IN_FUTURE; assignment ganda/payload ID berbeda isi -> 409 CONFLICT. Detail/file privat tetap melalui guard pemilik/role. Endpoint Office/SM dan format ekspor CSV tidak diganti. FE dan BE harus dirilis sebagai pasangan karena perubahan respons Home.

## Validasi tanggal pengeluaran SPV

Create expense dan sesi unggah `expense-proof` menolak tanggal mendatang dengan HTTP 422 VALIDATION_ERROR, berdasarkan tanggal kalender Asia/Jakarta pada setiap request. Service dan guard transaksi tetap memeriksa REPORT_DATE_IN_FUTURE. Tanggal sebelumnya tetap mengikuti batas penugasan. Lihat [REVISI-MODAL-DAN-TANGGAL-SPV-2026-12-09.md](REVISI-MODAL-DAN-TANGGAL-SPV-2026-12-09.md).

## Bukti pengeluaran 1–10

Create expense menerima `proofStoredFileIds` opsional berisi 1–10 UUID unik dan terurut. `proofStoredFileId` tetap wajib sebagai bukti utama dan harus sama dengan ID pertama. Payload lama tanpa array tetap berarti satu bukti. Semua file wajib READY dengan pemilik, target expense dan area yang sesuai. Respons memuat `proofPhotos: [{ storedFileId, sortOrder, contentPath }]`; field bukti utama lama tetap tersedia. Retry expense ID/payload identik idempotent; perubahan daftar/order dengan ID sama menghasilkan CONFLICT. Lihat [IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md](IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md).

## Delta kontrak SM aktif pada branch

Prefix `/api/v1/fields/site-manager`: home menambah summary/project preview; `projects/managed` dan `projects/:id/managed-summary`; `reports/form-context`, POST/GET-status/DELETE `reports/upload-sessions`; weekly/urgent menambah sessionId dan urgent eventDate. Obligations kini `{items,summary,projects,meta}`; list SM memakai preview/photoCount. Expense menambah context/category/areaBreakdown dan `export.xlsx`. Rincian method, payload dan error aktual tercantum dalam laporan implementasi. Client baru memerlukan BE/schema yang sesuai, bukan kontrak baseline sebelum paket ini.


## Delta aktif SM — 12 Desember 2026

Editor string dibatalkan. POST weekly/urgent kembali memakai bodyBlocks (1–50 blok, 5.000 karakter/blok, total 50.000). Caption foto opsional: omitted/null/kosong menjadi string kosong; maksimum 500 karakter jika diisi. Foto tetap wajib 1–20. Detail memakai bodyBlocks dan tetap membaca record scalar percobaan tanpa kehilangan teks.

DELETE sesi SM mencoba cleanup storage scoped setelah pembatalan DB; respons memuat cancelled, photosDeleted, cleanupPending. Protokol file/resume/complete/cleanup dipakai bersama SPV. GET PDF SM/Office tetap tersedia. Lihat [hasil penyelarasan](PENYELARASAN-UPLOAD-SM-SPV-2026-12-12.md). Belum deploy; tidak ada migrasi schema.


### Delta Home SM — pembersihan counter

GET `/api/v1/fields/site-manager/home`: summary berisi projectCount, areaCount, hasPendingReports (boolean). currentWeekMissing/overdueMissing tidak lagi dikirim oleh Home; kontrak kewajiban pada menu Laporan tetap berlaku. hasPendingReports mencakup current week maupun backlog yang sah. Lihat [revisi Home dan kartu informasi](REVISI-HOME-INFORMASI-SM-2026-12-12.md).


## Addendum — Keuangan SM, 13 Desember 2026

Acuan: FE `DESIGN-SITE-MANAGER.md` bagian 10/17 dan revisi pengguna 13 Desember. Endpoint aktif workspace SM berikut mengesampingkan uraian navigasi/filter lama untuk revisi ini; tidak menambah workflow persetujuan, klarifikasi, atau pemeriksaan.

- `GET /api/v1/fields/site-manager/expenses/context?weekStart=YYYY-MM-DD`: minggu opsional untuk kompatibilitas, harus Senin bila dikirim. Response `{projects:[{id,code,name}],areas:[{id,code,name,projectId}]}`. Dengan minggu: penugasan SM overlap Senin–Minggu atau transaksi berizin dalam periode itu. Tanpa minggu: context aktif/riwayat lama.
- `GET /api/v1/fields/site-manager/expenses`: filter existing project/area/category/dateFrom/dateTo/page/pageSize; tambahan `sortBy=newest|oldest|highest` (default newest). Sort di DB sebelum offset/limit, ID sebagai tie-break. Izin per transaksi mengikuti expenseDate. Area tanpa hasil mengembalikan list kosong.
- `GET /api/v1/fields/site-manager/expenses/weekly-summary?projectId=&weekStart=&areaId=&category=`: mempertahankan field existing; `areaBreakdown` mencakup area nol berizin, `percentage` kontribusi dalam scope query, dan `supervisors:[{id,name}]` berdasarkan pembuat transaksi. Persentase total nol = 0. Context mengikuti minggu query; proyek/area di luar context → `AREA_SCOPE_FORBIDDEN`.
- `GET /api/v1/fields/site-manager/expenses/export.xlsx`: project/minggu/area/kategori sama dengan summary, seluruh hasil lintas halaman. Batas 5.000 transaksi; lebih → `EXPENSE_EXPORT_TOO_LARGE`. Workbook existing dipertahankan, jumlah foto tanpa bytes foto.
- Detail dan endpoint foto privat existing tetap memeriksa assignment pada tanggal transaksi. Area dapat valid dalam context minggu dan menghasilkan summary/ekspor kosong, sementara transaksi sebelum penugasan SM tetap ditolak.

Tidak mengubah schema, dependency atau izin role. Verifikasi dan batasnya: `docs/REVISI-KEUANGAN-SM-2026-12-13.md`.


### Percepatan entry auth — 14 Desember 2026

`GET /api/v1/auth/me` mengembalikan `401 AUTH_SESSION_MISSING` ketika cookie access dan refresh sama-sama tidak ada. Frontend langsung menuju Login tanpa request CSRF/refresh tambahan. Jika refresh cookie masih ada, guard mempertahankan `AUTHENTICATION_REQUIRED` untuk alur pemulihan existing. Access cookie tetap diverifikasi melalui JWT/session/account; format sukses tidak berubah. Lihat `archive/2026-12/PERCEPATAN-SESI-AWAL-2026-12-14.md`.

---

## Addendum `CR-03` & `CR-04` — Office Finance Periode Fleksibel, XLSX, & Hardening Office (14 Desember 2026)

### 1. Laporan Keuangan Office (`/api/v1/office/expenses`) — Role strictly `OWNER` & `ADMIN`
- `GET /api/v1/office/expenses`: menerima `projectId?`, `areaId?`, `category?`, `dateFrom?`, `dateTo?`, `sortBy?` (`newest` | `oldest` | `highest`), `page`, `pageSize`. `ExpenseRepository.findMany` menghormati `sortBy` di DB sebelum offset/limit.
- `GET /api/v1/office/expenses/summary`: menerima `projectId` (UUID wajib), `period` (`daily` | `weekly` [default] | `monthly`), `anchorDate` (`YYYY-MM-DD`, wajib), `areaId?`, `category?`. Mengembalikan `{ projectId, period, anchorDate, dateFrom, dateTo, totalAmount, totalTransactions, categories }`; `categories` berisi kategori dengan `count > 0` diurutkan `amount DESC` (`[]` bila 0 transaksi).
- `GET /api/v1/office/expenses/weekly-summary`: tetap dipertahankan untuk kompatibilitas mundur.
- `GET /api/v1/office/expenses/export`: ekspor CSV sesuai filter `(projectId, period, anchorDate, areaId?, category?)` atau legacy `weekStart`. Batas maksimal 5.000 baris (`EXPENSE_EXPORT_TOO_LARGE`).
- `GET /api/v1/office/expenses/export-xlsx`: ekspor workbook Excel `.xlsx` 2-sheet (`Dashboard & Rekap` + `Data Transaksi` + grafik) memakai shared workbook builder untuk filter `(projectId, period, anchorDate, areaId?, category?)`. Batas maksimal 5.000 baris.
- Dead route `POST /api/v1/office/expenses` dihapus dari router Office (pencatatan pengeluaran hanya melalui surface Supervisor).

### 2. Hardening Endpoint Office (`CR-04`)
- `PATCH /api/v1/office/comms/:id`: hanya `OWNER` atau pembuat asli (`createdById === actor.id`) yang boleh mengubah catatan Comms (`BR-35`).
- `GET /api/v1/office/site-manager/reports`: meneruskan query filter `projectId`, `areaId`, `type` ke service dan mengembalikan ringkasan ringan (`author`, `late`, `eventDate`, `routineWeekStart`, `routineWeekEnd`, `periodLabel`, `submittedAtLabel`, `typeLabel`, `statusLabel`, `statusTone`, `preview`, `photoCount`) untuk daftar.
- `GET /api/v1/office/exports/monthly-report-summary`: dikecualikan dari rate limiter `pdfExport` (30 req/jam) karena merupakan preview JSON ringan, bukan renderer PDF.
- `GET /api/v1/files/:storedFileId/content`: menolak akses stream file `drawing` yang berstatus terarsip (`archivedAt != null`) untuk role selain `OWNER`.
- `GET /api/v1/office/projects/:id`: menyembunyikan `_count.documents` dari role `ADMIN` (`BR-34`).

---

## Addendum `CR-05` — HR Freelance Berbasis Kontrak, Void-Only, & Catatan Pribadi Owner (16 Desember 2026)

- Namespace baru khusus `OWNER`: **`/api/v1/office/hr/freelancers`** (memakai engine kontrak `agent_contracts` / `agent_payments` / `agent_owner_notes` dengan isolasi ketat `external_payees.type = 'FREELANCE'`, 0 migrasi DB):
  - `GET /`, `POST /`, `GET /:agentId`, `PATCH /:agentId`: mengelola profil & nilai kontrak Freelance (`phone` **opsional** dan bernilai `null` bila tidak diisi; `contractAmount` terkunci permanen setelah transaksi pertama).
  - `GET /:agentId/payments`, `POST /:agentId/payments` (wajib `Idempotency-Key` UUID & bukti transfer `proof.storedFileId`), `POST /:agentId/payments/:paymentId/void`: pencatatan cicilan **tanpa endpoint edit** — pembatalan hanya melalui void beralasan.
  - `GET /:agentId/notes`, `POST /:agentId/notes`, `PATCH /:agentId/notes/:noteId`, `DELETE /:agentId/notes/:noteId`: catatan pribadi Owner per Freelance terisolasi per `ownerId`.
- Agregasi pembayaran pada `GET /api/v1/office/dashboard/summary` menggabungkan sisa kontrak Freelance pada `agent_contracts` bersama sisa legacy `payment_records`.
- Endpoint lama `/api/v1/office/payments/*` tetap dipertahankan untuk kompatibilitas mundur.

## Revisi Keuangan SPV - 15 Desember 2026

`GET /api/v1/fields/supervisor/expenses/periods?projectId=&areaId=&month=YYYY-MM&page=1&pageSize=12` mengembalikan `{success,data:[{weekStart,weekEnd,totalAmount}],meta,earliestWeek}`. Project/area wajib UUID; bulan opsional; page 1-10000 dan pageSize 1-12. Kalender memakai minggu Senin-Minggu berdasarkan tanggal bisnis Asia/Jakarta. Filter bulan mengikuti tanggal Senin. Batas awal berasal dari penugasan/transaksi pemilik, hingga minggu kini; minggu tanpa transaksi tetap bernilai nol. Filter pemilik berasal dari sesi dan dipasang sebelum aggregate. Page di luar hasil kosong. Scope asing tidak membocorkan batas tanggal (`earliestWeek: null`). Endpoint ini terdaftar sebelum `/:expenseId`.

Detail `GET /api/v1/fields/supervisor/expenses/:expenseId` membatasi pemilik dalam query untuk role Supervisor; ID asing menghasilkan 404 sebelum hidrasi metadata file. Detail menambah metadata pada `proofPhotos`: `fileName`, `sizeBytes`, `uploadedAt` (nullable). List tetap memakai metadata minimal. Byte file tetap melalui endpoint privat dan pemeriksaan izin existing; tidak ada URL publik/ID Drive pada DTO.

Nama unggahan baru dari UI SPV: `Bukti-Pengeluaran-YYYY-MM-DD-01.jpg`, tanggal transaksi dan urutan foto (01-10), ekstensi mengikuti MIME. Normalisasi JPEG server menyesuaikan ekstensi akhir. Tidak mengubah kunci/relasi DB: expense dan stored file tetap UUID, nama bukan unique key. Nama sama lintas akun tidak menimpa data. Antrean pengeluaran tetap berurutan melalui upload session/chunk dan retry existing, menyimpan transaksi setelah seluruh bukti selesai. Tidak ada perubahan schema atau kuota 10 bukti.


## Perbaikan timeout commit dan batch bukti SPV - 15 Desember 2026

Create expense tetap menerima payload 1-10 ID bukti READY dan bersifat idempotent berdasarkan expenseId + payload identik. Implementasi write menggabungkan query lock dan bukti, memakai createMany untuk relasi bukti, serta membaca respons setelah commit. Validasi penugasan memakai statement terpisah setelah lock agar snapshot tidak stale. Batas transaksi expense eksplisit maxWait 5 detik/timeout 20 detik; request create FE 45 detik. Semua batas ini lokal pada penyimpanan expense.

Antrean FE Keuangan kini memakai uploadPhotoBatch shared SPV/SM, maksimum dua foto bersamaan, dengan upload session/chunk/complete existing. Tidak memulai transfer baru setelah kegagalan, menunggu worker aktif sebelum membuka retry, mempertahankan foto READY dan ID expense, serta menyimpan setelah semua bukti selesai. Keterangan antrean serial pada snapshot sebelumnya digantikan pembaruan ini. Nama file dan kontrak DB/API tidak berubah; tanpa migrasi.

---

## Addendum `CR-06` — Batal Pembayaran HR, Penamaan Bukti Pembayaran, Filter Tanggal SM, & Penghapusan Archive Project (Disetujui 17 Desember 2026)

Kontrak delta berikut menggantikan bagian terkait pada kontrak sebelumnya untuk namespace Office (`OWNER`/`ADMIN`) dan sesi unggah `payment-proof`, tanpa mengubah kontrak workspace lapangan `/api/v1/fields/*`.

### 1. `CR-06.1` — Batal Pembayaran HR (Agent & Freelance)

Berlaku seragam pada namespace khusus **`OWNER`**:
- `/api/v1/office/hr/agents` (`PayeeType.AGENT`)
- `/api/v1/office/hr/freelancers` (`PayeeType.FREELANCE`)

#### Perubahan Endpoint
- **Dihapus (`404`):**
  - `POST /api/v1/office/hr/agents/:agentId/payments/:paymentId/void`
  - `POST /api/v1/office/hr/freelancers/:agentId/payments/:paymentId/void`
- **Aktif (baru, CSRF wajib):**
  - `POST /api/v1/office/hr/agents/:agentId/payments/:paymentId/cancel`
  - `POST /api/v1/office/hr/freelancers/:agentId/payments/:paymentId/cancel`
  - Request body: `{ "reason": string }` (wajib, `trim`, min 3, max 500 karakter).
  - Respons `200 OK`: `{ success: true, message: "Transaksi pembayaran Agent/Freelance berhasil dibatalkan.", data: { payment: AgentPaymentItem, contract: AgentContractSummaryFields } }`.
- **Daftar Cicilan (`GET .../agents/:agentId/payments` & `GET .../freelancers/:agentId/payments`):**
  - Query param `includeVoided` diganti menjadi **`includeCancelled`** (`"true" | "false"`, default `false`).
  - Query lain tetap: `page` (default `1`), `pageSize` (default `20`, max `100`).

#### Kontrak DTO `AgentPaymentItem` (Bebas Istilah `void`)
```json
{
  "id": "<UUID>",
  "agentId": "<UUID ExternalPayee>",
  "contractId": "<UUID AgentContract>",
  "amount": "5000000",
  "paidAt": "2026-12-17",
  "note": "Termin 1",
  "status": "ACTIVE",
  "cancelReason": null,
  "cancelledAt": null,
  "cancelledById": null,
  "proofStoredFileId": "<UUID>",
  "proofFileName": "BP-AGT-BUDI-SANTOSO-20261217-A1B2C3.jpg",
  "proofMimeType": "image/jpeg",
  "proofSizeBytes": 245120,
  "proofContentPath": "/files/<UUID>/content",
  "createdById": "<UUID>",
  "createdAt": "2026-12-17T05:00:00.000Z",
  "updatedAt": "2026-12-17T05:00:00.000Z"
}
```
- `status` bernilai `"ACTIVE"` atau `"CANCELLED"`.
- `cancelReason`, `cancelledAt` (ISO-8601 UTC), dan `cancelledById` dipetakan dari kolom DB `void_reason`, `voided_at`, dan `voided_by_id`. Field lama `voidReason`, `voidedAt`, `voidedById` tidak lagi dikirim.
- Pembatalan mengurangi `totalPaid` & `activePaymentCount` serta menghitung ulang `remaining` & `contractStatus` (`UNPAID | PARTIALLY_PAID | PAID`), tetapi `totalPaymentCount` tetap tidak berkurang sehingga `isContractLocked` tetap `true`.

#### Pembaruan Katalog `AppErrors` (`CR-06.1`)
| Kode Error | HTTP | Pesan Standar | Keterangan |
| --- | --- | --- | --- |
| `AGENT_PAYMENT_ALREADY_CANCELLED` | `409` | `"Transaksi pembayaran ini sudah dibatalkan sebelumnya."` | Menggantikan `AGENT_PAYMENT_ALREADY_VOIDED`. |

---

### 2. `CR-06.3` — Template Nama File Bukti Pembayaran (`PAYMENT_PROOF`)

Pada `POST /api/v1/uploads/sessions` (Role: `OWNER`, CSRF wajib) dengan payload:

```json
{
  "purpose": "payment-proof",
  "payeeId": "<UUID ExternalPayee>",
  "file": {
    "requestId": "<UUID opsional>",
    "fileName": "transfer.png",
    "contentType": "image/png",
    "fileSizeBytes": 350000
  }
}
```

- Kebijakan MIME & ukuran tetap: `image/jpeg` atau `image/png`, maksimal `2 MiB` (`UNSUPPORTED_FILE_TYPE` / `FILE_TOO_LARGE`).
- Server **mengabaikan** `file.fileName` dari klien dan membentuk nama file secara deterministik dari `ExternalPayee` di DB:
  - Format: **`BP-{TYPE}-{NAMA}-{YYYYMMDD}-{6HEX}.{ext}`**
  - `{TYPE}`: `AGT` bila `ExternalPayee.type === "AGENT"`, `FRL` bila `ExternalPayee.type === "FREELANCE"`.
  - `{NAMA}`: `ExternalPayee.name` dinormalisasi (`NFKD`, hapus diacritics, ganti non-ASCII-alphanumeric dengan `-`, gabung `-` berulang, trim `-`, maksimal **24 karakter**, trim trailing `-`, uppercase; fallback `"PAYEE"` bila kosong).
  - `{YYYYMMDD}`: tanggal saat sesi dibuat dalam zona waktu **`Asia/Jakarta` (WIB)**.
  - `{6HEX}`: 6 karakter heksadesimal acak uppercase.
  - `{ext}`: `png` (`image/png`) atau `jpg` (`image/jpeg`). Setelah `POST /api/v1/uploads/sessions/:uploadSessionId/complete` menyelesaikan normalisasi JPEG (`UploadCompleteService.image`), ekstensi akhir `StoredFile.fileName` tersinkron menjadi `.jpg`.
- Contoh: `BP-AGT-BUDI-SANTOSO-20261217-A1B2C3.jpg`, `BP-FRL-CV-KARYA-MANDIRI-20261217-9F4E2D.jpg`.
- `fileName` hasil server dikembalikan pada receipt `POST /uploads/sessions`, respons `POST /uploads/sessions/:id/complete`, serta `proofFileName` pada daftar pembayaran HR.

---

### 3. `CR-06.6` — Filter Rentang Tanggal Laporan Site Manager

- Endpoint: `GET /api/v1/office/site-manager/reports` (Role: `OWNER`, `ADMIN`).
- Query parameter lengkap:
  - `projectId` (UUID, opsional)
  - `areaId` (UUID, opsional)
  - `type` (`"WEEKLY" | "URGENT"`, opsional)
  - **`dateFrom`** (`YYYY-MM-DD`, opsional — batas bawah inklusif)
  - **`dateTo`** (`YYYY-MM-DD`, opsional — batas atas inklusif)
  - `page` (int ≥ 1, default `1`), `pageSize` (int 1..100, default `20`)
- Validasi: jika `dateFrom` dan `dateTo` keduanya diisi dan `dateFrom > dateTo` → **`HTTP 422 VALIDATION_ERROR`** (`fields: { dateTo: ["Tanggal akhir tidak boleh lebih awal dari tanggal mulai."] }`).
- Semantik penyaringan menggunakan tanggal efektif laporan:
  - `WEEKLY` → `COALESCE(routine_week_start, (submitted_at AT TIME ZONE 'Asia/Jakarta')::date)`
  - `URGENT` → `COALESCE(event_date, (submitted_at AT TIME ZONE 'Asia/Jakarta')::date)`
- Urutan default tetap `submitted_at DESC, id DESC`. Bentuk DTO item daftar dan detail tidak berubah.

---

### 4. `CR-06.9` — Penghapusan Archive Project End-to-End

#### Endpoint yang Dihapus (`404 Not Found`)
- `GET /api/v1/office/projects/archive`
- `POST /api/v1/office/projects/:id/complete`
- `POST /api/v1/office/projects/:id/archive`
- `POST /api/v1/office/projects/:id/restore`
- *(Catatan: Endpoint **Arsip Drawing** `POST /api/v1/office/drawings/:id/archive` dan `POST /api/v1/office/projects/:projectId/drawings/:id/archive` **TETAP AKTIF**.)*

#### `GET /api/v1/office/projects` (`OWNER`, `ADMIN`)
- Query params: `page` (default `1`), `pageSize` (default `10`, max `100`), `search` (opsional), **`status`** (opsional: `"PERSIAPAN" | "BERJALAN" | "SELESAI"`), `sortBy` (`"name" | "code" | "startDate" | "createdAt"`, default `"createdAt"`), `sortOrder` (`"asc" | "desc"`, default `"desc"`).
- Bila `status` tidak dikirim, mengembalikan seluruh proyek (`deletedAt IS NULL`) lintas **ketiga status** (`PERSIAPAN`, `BERJALAN`, `SELESAI`).
- Field ringkasan `statusCounts` (khusus Office):
  ```json
  {
    "all": 12,
    "PERSIAPAN": 3,
    "BERJALAN": 6,
    "SELESAI": 3
  }
  ```
- Field `archivedAt` dihapus dari DTO `ProjectListItem` dan `ProjectDetail`; `completedAt` (`string | null`) dipertahankan.
- Scope lapangan (`GET /api/v1/fields/supervisor/projects` dan `GET /api/v1/fields/site-manager/projects`) tetap menyaring proyek non-`SELESAI` (`status != 'SELESAI'`) sesuai penugasan aktif.

#### `PATCH /api/v1/office/projects/:id` (`OWNER`, `ADMIN`)
- Body (minimal 1 field): `code?`, `name?`, `location?`, `clientName?`, `startDate?`, `endDate?`, `timezone?`, `routineHolidays?`, **`status?: "PERSIAPAN" | "BERJALAN" | "SELESAI"`**.
- Matriks aturan transisi & baca-saja proyek `SELESAI`:

| Status Awal | Aktor | Payload | Perilaku & Respons |
| --- | --- | --- | --- |
| `PERSIAPAN` / `BERJALAN` | `OWNER` | `status: "SELESAI"` (dengan/tanpa field lain) | **200 OK** — set `status = 'SELESAI'` dan `completedAt = now()`. |
| `PERSIAPAN` / `BERJALAN` | `ADMIN` | `status: "SELESAI"` | **403 `FORBIDDEN`** — `"Hanya Owner yang dapat menandai project selesai."` |
| `PERSIAPAN` / `BERJALAN` | `OWNER` / `ADMIN` | Mutasi field / `status` ∈ `{PERSIAPAN, BERJALAN}` | **200 OK** — update normal (`completedAt` tetap `null`). |
| `SELESAI` | `OWNER` | `status` ∈ `{PERSIAPAN, BERJALAN}` tanpa mengubah nilai field lain | **200 OK** — reopen proyek: set `status = dto.status` dan **`completedAt = null`**. |
| `SELESAI` | `OWNER` | Mengubah field selain `status`, atau `status` tidak keluar dari `SELESAI` | **422 `PROJECT_ALREADY_COMPLETED`** — `"Project sudah berstatus selesai dan bersifat baca saja. Ubah status terlebih dahulu untuk mengedit data project."` |
| `SELESAI` | `ADMIN` | `status` ∈ `{PERSIAPAN, BERJALAN}` | **403 `FORBIDDEN`** — `"Hanya Owner yang dapat membuka kembali project yang sudah selesai."` |
| `SELESAI` | `ADMIN` | Mutasi field lain tanpa membuka status | **422 `PROJECT_ALREADY_COMPLETED`** — `"Project sudah berstatus selesai dan bersifat baca saja."` |

- Selama `project.status === 'SELESAI'`, seluruh mutasi sub-resource proyek (Area, Penugasan SPV/SM, Drawing, Document Out, Comms, Upload file proyek `projectAcceptsFiles`, Laporan Harian/SM, dan Expense) tetap ditolak dengan **`422 PROJECT_ALREADY_COMPLETED`** (`"Project sudah berstatus selesai dan bersifat baca saja."`).
