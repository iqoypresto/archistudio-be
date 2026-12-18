# 04 — Basis data dan ERD saat ini

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

Catatan implementasi: [hasil kode, verifikasi dan human gate](IMPLEMENTASI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md).

## Delta skema yang dirancang — 18 Desember 2026

**Schema dan SQL additive sudah ditulis; generate/migrate pada database target telah berhasil.** [Rancangan storage](RANCANGAN-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md) menambah `DriveFolder` (unique root+scope, unique drive ID, status PLANNED/READY/BLOCKED) dan `DriveStorageJob` (antrean provisioning/sync, lease token, versi permintaan, retry). Project mendapat relasi ke registry/job; status bisnis tidak diubah menjadi status storage. Create/update nama project dan enqueue berada dalam transaksi pendek tanpa HTTP. Tidak ada tabel jurnal migrasi file; NDJSON dipakai untuk intent/hasil migrasi dan rename historis. Tidak ada enum DEVELOPER pada paket ini. Field, indeks, transisi dan gate migrasi dirinci dalam rancangan tersebut; schema dan ERD baseline di bawah belum mencerminkan implementasi baru.

## Integritas finalisasi laporan - 14 Desember 2026

Paket ini tidak mengubah schema, enum, relasi, indeks, migrasi atau seed. SiteManagerReportSubmission dan sesi SPV tetap menjadi penanda lifecycle/idempotensi; transaksi mengikat laporan, foto dan perubahan status secara atomik. Kegagalan sebelum commit membatalkan seluruh perubahan transaksi, sementara file READY yang selesai diunggah sebelumnya dapat dipakai ulang oleh retry yang sah.

Kelayakan file dinilai setelah lock existing: READY, pemilik/purpose/target sesuai, area sesuai target SM, dan seluruh referensi domain kosong. Predicate mencakup reportPhoto, paymentRecord, drawing, projectDocument, commsEntry, siteManagerReportPhoto, expensePhoto, expenseProof, serta agentPayment. ReportUploadSessionPhoto PENDING milik sesi SPV bukan attachment domain final dan tetap diizinkan sesuai scope sesi.

StoredFile.fileName diisi dengan pola RPT untuk unggahan SM baru. Tanggal berasal dari weekStart/eventDate sesi terotorisasi; metadata nama dari file pengguna tidak menjadi sumber kode proyek/area/tanggal. Normalisasi gambar existing memperbarui ekstensi akhir menjadi .jpg. Tidak dilakukan backfill atau rename pada foto lama.

## Perubahan schema dan seed — 13 Desember 2026

Lihat [PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md](PERBAIKAN-SCHEMA-DAN-SEED-2026-12-13.md) untuk keputusan terbaru. Lokasi per laporan harian dan ReportUnlock dikeluarkan dari source/schema target; lokasi proyek tetap ada. Seed baru melakukan reset tabel aplikasi secara eksplisit dan memakai username role. Generate, migrasi, seed, dan validasi constraint baru belum dijalankan serta menunggu persetujuan pengguna. Catatan lama di bawah bersifat historis bila bertentangan dengan perubahan ini.


## Implementasi SM — 10 Desember 2026

Paket SM telah diimplementasikan pada branch lokal `feat/site-manager-e2e` BE/FE. [IMPLEMENTASI-SM-E2E-2026-12-10.md](IMPLEMENTASI-SM-E2E-2026-12-10.md) adalah sumber status terbaru: kode fitur, DTO/schema, tampilan berbasis prototipe dan bukti tes. Migrasi diuji pada PostgreSQL dummy lokal; belum diterapkan ke database aplikasi. Belum commit/push/deploy. Server FE/BE audit dihentikan atas permintaan pengguna.

[Rancangan awal](RANCANGAN-PERBAIKAN-SM-2026-12-10.md) dan [template XLSX dua sheet](references/site-manager/Laporan_Pengeluaran_SM_ArchiStudio_Efektif.xlsx) tetap tersimpan. Catatan baseline lama tentang XLSX/akses susulan yang belum diputuskan digantikan oleh delta SM ini; fakta dan gate SPV/Office lain tetap berlaku. Shared hanya disentuh untuk kebutuhan lintas modul yang disebutkan pada laporan implementasi.

Sumber implementasi adalah `be/prisma/schema.prisma` dan migrasi SQL. Relasi utama:

```mermaid
erDiagram
  User ||--o{ RefreshToken : sessions
  Project ||--o{ Area : contains
  Area ||--o{ AreaAssignment : supervisor_history
  Area ||--o{ SiteManagerAssignment : manager_history
  Area ||--o{ DailyReport : daily
  DailyReport ||--o{ ReportPhoto : photos
  Area ||--o{ SiteManagerReport : weekly_or_urgent
  SiteManagerReport ||--o{ SiteManagerReportPhoto : photos
  Area ||--o{ Expense : expenses
  Project ||--o{ Drawing : drawings
  Project ||--o{ ProjectDocument : documents
  Project ||--o{ CommsEntry : communications
  StoredFile ||--o| DriveUploadSession : upload_process
  ExternalPayee ||--o{ PaymentRecord : freelance
  ExternalPayee ||--o{ AgentContract : agent
  AgentContract ||--o{ AgentPayment : installments
```

Model lain di schema: `RateLimitBucket`, `ReportUploadSession`, `ReportUploadSessionPhoto`, `PaymentIdempotencyRecord`, `AgentPaymentIdempotencyRecord`, `AgentOwnerNote`. `ReportUnlock` **masih ada sebagai model/tabel historis**, tetapi tidak dipanggil source BE dan tidak mempunyai route aktif. Tidak ada `ReportRevision` aktif karena fitur revisi laporan **dibatalkan**, bukan tertinggal dari implementasi.

Tanggal bisnis (`startDate`, `endDate`, `reportDate`, `routineWeekStart`, `routineWeekEnd`, `expenseDate`) menggunakan `@db.Date`. Timestamp baru/yang sudah dikonversi menggunakan `@db.Timestamptz(3)`. `DailyReport` unik `(areaId, reportDate)`. Riwayat penugasan area disimpan lewat rentang `startDate/endDate`; pembatasan aktif didukung guard transaksi/indeks parsial di migrasi. Unik weekly SM harus dilihat pada migrasi SQL dan service, bukan diasumsikan dari field Prisma saja.

## Gate migrasi UTC

Migrasi `20261208090000_standardize_utc_instants` tersedia di repo, **belum diterapkan pada DB yang diaudit**. Ia menafsirkan 41 kolom `timestamp without time zone` lama sebagai UTC dan mengubahnya menjadi `TIMESTAMPTZ(3)`, tanpa mengubah kolom `DATE` atau 21 kolom `timestamptz` yang sudah ada. Sebelum deploy: backup, buktikan interpretasi data historis, jalankan pada salinan staging, bandingkan epoch/null/default/index, kemudian lakukan cutover terkoordinasi. Lolosnya test dengan mock tidak membuktikan aman untuk data nyata.

## Katalog model aktif

| Kelompok | Model dan data inti | Integritas/relasi yang dipakai |
| --- | --- | --- |
| Identitas | `User` (role, hash password, aktif/deleted), `RefreshToken` (hash token, expiry/revoke), `RateLimitBucket` | Username dan phone unik; refresh hash unik; sesi menunjuk user. |
| Proyek dan penugasan | `Project` (tanggal, status, timezone, hari libur), `Area` (kode per proyek), `AreaAssignment` (SPV), `SiteManagerAssignment` (SM) | Area unik `(projectId, code)`; rentang assignment bertanggal DATE dan histori tidak ditimpa. |
| Harian SPV | `DailyReport`, `ReportPhoto`, `ReportUploadSession`, `ReportUploadSessionPhoto` | Satu `(areaId, reportDate)`; status laporan aktif `SUBMITTED`; foto terkait file privat. |
| Laporan SM | `SiteManagerReport`, `SiteManagerReportPhoto` | `WEEKLY` memiliki `routineWeekStart` dan `routineWeekEnd` (`+6 hari`), `URGENT` tidak; indeks parsial mencegah dua weekly pada area/minggu sama. |
| Keuangan lapangan | `Expense` | Nominal `BIGINT`, kategori enum, tanggal DATE, satu bukti `StoredFile`; idempotency expense memakai ID yang diberikan caller pada create. |
| Penyimpanan | `StoredFile`, `DriveUploadSession` | Metadata file berstatus; satu sesi Drive per StoredFile; file domain menunjuk `storedFileId`. |
| Office | `Drawing`, `ProjectDocument`, `CommsEntry` | Terhubung ke Project dan StoredFile; arah comms `INBOUND/OUTBOUND`, dokumen `QUOTATION/BAST/INVOICE`. |
| Pembayaran | `ExternalPayee`, `PaymentRecord`, `PaymentIdempotencyRecord`, `AgentContract`, `AgentPayment`, `AgentPaymentIdempotencyRecord`, `AgentOwnerNote` | Pembayaran/cicilan mempunyai state dan catatan Owner; idempotency record mencegah duplikasi request tertentu. |

## Enum dan aturan yang memengaruhi API

- Role: `OWNER`, `ADMIN`, `SITE_MANAGER`, `SUPERVISOR`.
- Project: `PERSIAPAN`, `BERJALAN`, `SELESAI`; `archivedAt`/`completedAt` merupakan timestamp.
- Harian: `ReportType` `WORK`/`NO_WORK`; `ReportStatus` hanya `SUBMITTED`; `isLate` tersimpan pada record, deadline ditentukan saat submit dari WIB.
- SM: `SiteManagerReportType` `WEEKLY`/`URGENT`.
- Expense: `MEAL`, `TRANSPORT_FUEL`, `LODGING`, `MATERIAL_SUPPLIES`, `OTHER`.
- Upload/Storage memiliki enum lifecycle teknis sendiri (`UPLOADING`, `READY`, `FAILED`, dan lain-lain); lifecycle upload bukan draft bisnis laporan.

## Constraint di luar Prisma DSL

Migrasi `20261201000001_package_a_field_foundation` membuat indeks parsial `uq_active_supervisor_assignment` pada `area_assignments(supervisor_id) WHERE end_date IS NULL`, `uq_active_area_site_manager_assignment` pada area SM aktif, dan `uq_site_manager_weekly_report_area_week` untuk weekly per area/minggu. Pembatasan aplikasi juga mengecek overlap dan tanggal efektif di repository/transaksi. Indeks parsial tidak tampak lengkap dalam deklarasi model Prisma; tim harus membaca migrasi bersama schema sebelum membuat perubahan assignment.

Migrasi `20261207150000_remove_report_and_expense_revisions` menghapus tabel/kolom revisi laporan dan expense serta enum request revisi. Ini mendukung keputusan membuang revisi laporan. File migrasi lama tetap tercatat agar database yang sudah pernah melewati versi itu dapat bergerak maju; jangan menghidupkan tabel revisi hanya karena ada jejak migrasi lama.

`ReportUnlock` tetap terdefinisi pada schema sebagai residu historis. Karena tidak ada jalur pengguna yang memakainya, penghapusan fisik tabel bukan pekerjaan dokumentasi dan perlu keputusan retensi data serta migrasi baru jika kelak dilakukan.

## Prosedur verifikasi migrasi timestamp

1. Pastikan backup/snapshot dan strategi pemulihan tersedia. Periksa apakah nilai historis `timestamp without time zone` benar-benar merepresentasikan UTC, bukan waktu lokal.
2. Jalankan SQL migrasi pada salinan staging yang memakai schema dan contoh data nyata yang dianonimkan. Bandingkan instan epoch sebelum/sesudah untuk nilai normal, NULL dan nilai pada batas hari.
3. Periksa default, indeks, query rentang, serta hasil serialisasi API. Pastikan kolom `DATE` dan timestamptz lama tidak bergeser.
4. Jalankan cutover FE–BE/migrasi sesuai urutan deployment yang disetujui. Catat hasil dan rollback. Audit source ini **tidak** menjalankan langkah 1–4.

## Model dan migrasi integritas unggah — 9 Desember 2026

```mermaid
erDiagram
  ReportUploadSession ||--o{ ReportUploadSessionPhoto : reserves
  StoredFile ||--o| ReportUploadSessionPhoto : staged_photo
  StoredFile ||--o| UploadImageResult : normalization_intent
```

| Model / tabel | Field dan integritas | Tanggung jawab |
| --- | --- | --- |
| `RuntimeLease` / `runtime_leases` | `key` PK, `token`, `expiresAt` timestamptz(3); indeks expiry | Lease init/file/PDF dan cooldown global. Claim memakai DB now serta conditional upsert; release harus token yang sama. Tidak mempunyai FK ke data bisnis. |
| `UploadImageResult` / `upload_image_results` | `storedFileId` PK/FK cascade ke StoredFile, `contentMd5`, `fileName`, `mimeType`, `sizeBytes > 0` | Intent sebelum media PATCH. MD5 dipakai untuk rekonsiliasi hasil Drive, bukan password atau kredensial. |
| `PdfArtifact` / `pdf_artifacts` | `key` PK, `driveFileId?`, `sessionUriCiphertext?`, `sizeBytes > 0`, `expiresAt` timestamptz(3); indeks expiry | Registry artefak privat. Reserve sebelum upload byte; completion mengisi file ID, mengosongkan URI, expiry tujuh hari. |

Migrasi `202612090001_upload_integrity` membuat tiga tabel/index tersebut dan fungsi/trigger PostgreSQL berikut; tidak menghapus data bisnis:

- `app_file_is_linked` memeriksa delapan referensi: report_photos, site_manager_report_photos, drawings, project_documents, comms_entries, expenses, payment_records, agent_payments.
- `app_guard_file_attachment` mengunci StoredFile sebelum attachment insert/pergantian file ID, mengharuskan READY dan belum terikat, serta memperbarui updated_at untuk koordinasi snapshot. Kolom FK tidak berubah saat update metadata tidak diperiksa sebagai attachment baru.
- `app_guard_linked_file_status` melarang perubahan status file terikat ke non-READY. Service cleaner tetap wajib memeriksa scope/referensi, bukan mengandalkan trigger saja.
- `app_lock_assignment_area` mengunci area secara terurut saat INSERT/UPDATE/DELETE area_assignments agar berkoordinasi dengan finalisasi. Unique `(areaId,reportDate)` dan constraint lama tetap berlaku.

Batas 15 tidak diwakili CHECK jumlah lintas row: reservasi menghitung di bawah row lock sesi, request/finalisasi memvalidasi kembali. SQL trigger/constraint ini berada di luar kemampuan penuh Prisma DSL; jangan mengganti migrate deploy dengan db push atau hanya generate schema dan menganggap integritas sudah terpasang.

Pengujian terisolasi membuat schema dari Prisma pada database anak lokal, menerapkan bagian fungsi/trigger migrasi, lalu menjalankan race nyata. Ini **bukan** uji deploy seluruh riwayat migrasi terhadap salinan data operasional. Sebelum rilis tinjau status seluruh migrasi tertunda, backup, termasuk gate UTC di atas; jalankan generate dan migrate deploy pada target staging yang disepakati. Status DB operasional belum diverifikasi oleh agen.

## Perbaikan SPV — 9 Desember 2026

Tidak ada perubahan schema/migrasi baru untuk paket ini. Query menggunakan tabel dan indeks existing. Ringkasan Home menghitung kalender aktif melalui generate_series; expense tetap menyimpan BIGINT rupiah, FK project/area/pemilik dan proof. Pengecekan assignment diulang di transaksi create. Skrip `check-supervisor-summary-fixtures.ts` menggunakan SELECT/CTE saja dan tidak mengubah schema/data. Gate migrasi lain yang sudah ada tetap terpisah.

## ExpenseProof (migrasi terverifikasi pada database terhubung)

Expense 1:N ExpenseProof; StoredFile 1:0..1 ExpenseProof. Field: id, expenseId (FK cascade), storedFileId (FK unik), sortOrder (0–9), unik (expenseId, sortOrder). Kolom Expense.proofStoredFileId tetap untuk kompatibilitas; migrasi backfill bukti lama ke urutan 0. Seluruh referensi attachment ikut pemeriksaan akses dan cleanup. Lihat [IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md](IMPLEMENTASI-TANGGAL-BACK-DAN-10-BUKTI-SPV-2026-12-09.md).

## Delta schema SM — belum dipasang pada database aplikasi

`SiteManagerReport.eventDate DATE NULL`; model `SiteManagerReportSubmission` mengikat author/area/reportId/type/weekStart/eventDate, status/expiry, submittedReportId unik dan payloadHash. Terdapat FK/check/unique/index serta trigger assignment SM. Migrasi `20261210120000_site_manager_e2e` telah diuji dari layout pra-SM pada database dummy lokal; membutuhkan fungsi `app_lock_assignment_area()` dari migrasi sebelumnya. Legacy urgent tetap NULL. Lihat laporan implementasi sebelum menjalankan migrasi pada target lain.

---

## Addendum `CR-06` — Pembatalan Pembayaran HR & Penghapusan Archive Project (Disetujui 17 Desember 2026)

Perubahan skema berikut berlaku sebagai kontrak delta final untuk `CR-06.1`, `CR-06.3`, `CR-06.6`, dan `CR-06.9` (merujuk `docs/02-prd.md` bagian Delta Kebutuhan `CR-06` dan `docs/change-requests.md`).

### 1. Perubahan Enum & Model Prisma

| ID | Model / Tabel | Perubahan Skema | Aturan Bisnis & Kompatibilitas |
| --- | --- | --- | --- |
| `CR-06.1` | Enum `AgentPaymentEntryStatus` & `AgentPayment` (`agent_payments`) | Nilai enum `VOIDED` diganti nama menjadi `CANCELLED` (`ACTIVE \| CANCELLED`). Kolom fisik `void_reason`, `voided_at`, dan `voided_by_id` **dipertahankan** di tabel database untuk menghindari rewrite kolom. | Data historis `VOIDED` otomatis terbaca sebagai `CANCELLED` tanpa kehilangan audit trail. Layer DTO/API memetakan kolom fisik tersebut ke `cancelReason`, `cancelledAt`, dan `cancelledById` agar bebas istilah `void`. |
| `CR-06.3` | `StoredFile` (`stored_files`) | Tidak ada perubahan kolom/indeks. `file_name` menyimpan nama file server-side `BP-{AGT\|FRL}-{NAMA}-{YYYYMMDD}-{6HEX}.{ext}` untuk unggahan baru ber-`purpose = PAYMENT_PROOF`. | Tidak ada backfill/rename retroaktif untuk bukti pembayaran historis. |
| `CR-06.6` | `SiteManagerReport` (`site_manager_reports`) | Tidak ada perubahan kolom/indeks. Filter rentang tanggal Office memakai `event_date` (`URGENT`) dan `routine_week_start` (`WEEKLY`) dengan fallback `(submitted_at AT TIME ZONE 'Asia/Jakarta')::date` bila keduanya `NULL` pada data lama. | Menjaga kompatibilitas penuh terhadap record legacy `URGENT` dengan `event_date IS NULL`. |
| `CR-06.9` | `Project` (`projects`) | **Hapus kolom `archived_at`** (`archivedAt` dihapus dari model `Project`). Kolom `completed_at` (`TIMESTAMPTZ(3) NULL`), enum `ProjectStatus` (`PERSIAPAN \| BERJALAN \| SELESAI`), dan `@@index([status, deletedAt])` **dipertahankan**. | Proyek arsip manual historis (`archived_at IS NOT NULL` dan `status <> 'SELESAI'`) dikonversi ke `status = 'SELESAI'` dengan `completed_at = COALESCE(completed_at, archived_at)` sebelum kolom di-drop. **`drawings.archived_at` (Arsip Drawing) TIDAK dihapus dan tetap dipertahankan.** |

### 2. Rancangan Migrasi SQL (`CR-06` — Human Gate Wajib)

Urutan pernyataan SQL yang wajib dimuat pada migrasi Prisma baru (dijalankan oleh manusia melalui `npx prisma migrate deploy` / `migrate dev` setelah backup DB):

```sql
-- CR-06.1: Rename nilai enum AgentPaymentEntryStatus VOIDED -> CANCELLED (metadata-only, mempertahankan data historis)
ALTER TYPE "AgentPaymentEntryStatus" RENAME VALUE 'VOIDED' TO 'CANCELLED';

-- CR-06.9: Konversi aman proyek arsip manual lama (bila ada) ke SELESAI sebelum drop kolom archived_at
UPDATE "projects"
SET "status" = 'SELESAI',
    "completed_at" = COALESCE("completed_at", "archived_at")
WHERE "archived_at" IS NOT NULL
  AND "status" <> 'SELESAI';

-- CR-06.9: Hapus kolom projects.archived_at (drawings.archived_at tetap dipertahankan)
ALTER TABLE "projects" DROP COLUMN "archived_at";
```

### 3. Perintah Terminal Human Gate (Dijalankan Manusia Setelah Update `prisma/schema.prisma`)

```bash
cd archistudio-backend
npx prisma migrate dev --name cr06_cancel_payment_and_drop_project_archive
npx prisma generate
```
