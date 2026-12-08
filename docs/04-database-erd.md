# 04 — Basis data dan ERD saat ini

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

Tanggal bisnis (`startDate`, `endDate`, `reportDate`, `routineWeekStart`, `expenseDate`) menggunakan `@db.Date`. Timestamp baru/yang sudah dikonversi menggunakan `@db.Timestamptz(3)`. `DailyReport` unik `(areaId, reportDate)`. Riwayat penugasan area disimpan lewat rentang `startDate/endDate`; pembatasan aktif didukung guard transaksi/indeks parsial di migrasi. Unik weekly SM harus dilihat pada migrasi SQL dan service, bukan diasumsikan dari field Prisma saja.

## Gate migrasi UTC

Migrasi `20261208090000_standardize_utc_instants` tersedia di repo, **belum diterapkan pada DB yang diaudit**. Ia menafsirkan 41 kolom `timestamp without time zone` lama sebagai UTC dan mengubahnya menjadi `TIMESTAMPTZ(3)`, tanpa mengubah kolom `DATE` atau 21 kolom `timestamptz` yang sudah ada. Sebelum deploy: backup, buktikan interpretasi data historis, jalankan pada salinan staging, bandingkan epoch/null/default/index, kemudian lakukan cutover terkoordinasi. Lolosnya test dengan mock tidak membuktikan aman untuk data nyata.

## Katalog model aktif

| Kelompok | Model dan data inti | Integritas/relasi yang dipakai |
| --- | --- | --- |
| Identitas | `User` (role, hash password, aktif/deleted), `RefreshToken` (hash token, expiry/revoke), `RateLimitBucket` | Username dan phone unik; refresh hash unik; sesi menunjuk user. |
| Proyek dan penugasan | `Project` (tanggal, status, timezone, hari libur), `Area` (kode per proyek), `AreaAssignment` (SPV), `SiteManagerAssignment` (SM) | Area unik `(projectId, code)`; rentang assignment bertanggal DATE dan histori tidak ditimpa. |
| Harian SPV | `DailyReport`, `ReportPhoto`, `ReportUploadSession`, `ReportUploadSessionPhoto` | Satu `(areaId, reportDate)`; status laporan aktif `SUBMITTED`; foto terkait file privat. |
| Laporan SM | `SiteManagerReport`, `SiteManagerReportPhoto` | `WEEKLY` memiliki `routineWeekStart`, `URGENT` tidak; indeks parsial mencegah dua weekly pada area/minggu sama. |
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
