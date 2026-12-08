> **Arsip rancangan, bukan kontrak kerja aktif.** Cocokkan dengan `be/docs/README.md`, `02-prd.md` dan `AUDIT-E2E-2026-12-08.md`; fitur revisi laporan telah dibatalkan oleh keputusan tim dan tidak ada pada route aktif.

# 04 — Entity Relationship Diagram (ERD) & Database Schema: ArchiStudio Internal Office

> **Revisi implementasi 8 Desember 2026:** Keputusan terbaru dan kontrak aktif ada pada [Rancangan Revisi 2](RANCANGAN-PERBAIKAN-ARSITEKTUR-BE.md) dan [Catatan implementasi](IMPLEMENTASI-REVISI-ARSITEKTUR.md). Ketentuan lama tentang Bearer/localStorage, SPV multi-area, kalender bisnis per timezone proyek, dan kebebasan melompati tanggal telah digantikan. Bagian historis di bawah perlu dibaca dengan revisi ini.


> Dokumen hasil **Phase 4 (System Design)** oleh skill `system-design`.
> Disimpan sebagai `docs/04-database-erd.md`. Menjadi acuan langsung pembuatan `prisma/schema.prisma` dan migrasi database untuk **Fase Produk 1, desain Fase Produk 2, serta cutover storage Google Drive (26 November 2026)**. Tidak ada binary produksi yang perlu di-backfill.

---

## Addendum Database Design — Paket A

> Bagian ini adalah delta terhadap schema existing dan mengatasi konflik lama. Data demo boleh di-reset sesuai keputusan pengguna; migration tetap dibuat reproducible dan tidak merusak histori production bila environment berubah.

### A. ERD delta

```mermaid
erDiagram
  PROJECT ||--o{ AREA : contains
  AREA ||--o{ AREA_ASSIGNMENT : supervisor_history
  USER ||--o{ AREA_ASSIGNMENT : supervisor
  AREA ||--o{ SITE_MANAGER_ASSIGNMENT : manager_history
  USER ||--o{ SITE_MANAGER_ASSIGNMENT : site_manager
  AREA ||--o{ DAILY_REPORT : daily
  USER ||--o{ DAILY_REPORT : submits
  DAILY_REPORT ||--o{ REPORT_REVISION_REQUEST : revision_requests
  DAILY_REPORT ||--o{ REPORT_REVISION : snapshots
  AREA ||--o{ SITE_MANAGER_REPORT : reports
  USER ||--o{ SITE_MANAGER_REPORT : authors
  SITE_MANAGER_REPORT ||--o{ SITE_MANAGER_REPORT_PHOTO : attachments
  AREA ||--o{ EXPENSE : transactions
  USER ||--o{ EXPENSE : records
  STORED_FILE ||--o| EXPENSE : proof
  EXPENSE ||--o{ EXPENSE_REVISION_REQUEST : revision_requests
  EXPENSE ||--o{ EXPENSE_REVISION : snapshots
```

### B. Model, fields, and query indexes

| Model | Field/constraint | Design rationale |
| :--- | :--- | :--- |
| `Role` | Tambah `SITE_MANAGER` | Role terpisah dengan FE/API surface sendiri (`BR-42`). |
| `AreaAssignment` | `areaId`, `supervisorId`, `startDate DATE`, `endDate DATE?`, `assignedById` | Partial unique active `areaId`, partial unique active `supervisorId`; index `(supervisorId,startDate,endDate)`. Satu Supervisor hanya satu Area aktif (`BR-43`). |
| `SiteManagerAssignment` | `areaId`, `siteManagerId`, `startDate DATE`, `endDate DATE?`, `assignedById` | Partial unique active `areaId`; index `(siteManagerId,startDate,endDate)`. Satu SM per Area, SM boleh banyak Area (`BR-43`). |
| `DailyReport` | Existing content; `reportDate DATE`, `submittedAt TIMESTAMPTZ`, `revisionNo`, `archivedAt` | Unique `(areaId,reportDate)`, index `(supervisorId,reportDate DESC,id DESC)`, `(areaId,reportDate DESC,id DESC)`. Tidak ada check/field lock. Cutoff WIB (`BR-14`, `BR-44`, `BR-45`). |
| `ReportRevisionRequest` | `reportId`, `requestedById`, `reason`, `status`, `createdAt`, `resolvedAt` | Partial unique satu request `OPEN` per report; request bukan approval (`BR-49`). |
| `ReportRevision` | `reportId`, `revisionNo`, `editedById`, `snapshotJson`, `createdAt` | Unique `(reportId,revisionNo)`; simpan snapshot versi sebelum edit. Owner direct edit tetap tercatat (`BR-49`). |
| `SiteManagerReport` | `areaId`, `authorId`, `type`, `routineWeekStart DATE?`, `bodyBlocks JSONB`, `submittedAt`, timestamps | Partial unique `(areaId,routineWeekStart)` hanya `WEEKLY`; index `(areaId,submittedAt DESC,id DESC)` (`BR-46`, `BR-47`). |
| `SiteManagerReportPhoto` | `reportId`, `storedFileId UNIQUE`, `caption`, `position` | Unique `(reportId,position)`; foto berketerangan dan file hanya tertaut ke satu target (`BR-47`, `NFR-11`). |
| `Expense` | `areaId`, `projectId`, `supervisorId`, `category`, `expenseDate DATE`, `amount BIGINT`, `description`, `proofStoredFileId UNIQUE`, `revisionNo` | `amount > 0`, kategori stabil, satu bukti foto wajib; indexes `(supervisorId,expenseDate DESC,id DESC)` and `(areaId,expenseDate,category)` (`BR-50`–`BR-53`). |
| `ExpenseRevisionRequest` | `expenseId`, `requestedById`, `reason`, `status`, timestamps | Partial unique `(expenseId) WHERE status='OPEN'`; SM mengajukan revisi, Supervisor menerapkan (`BR-54`). |
| `ExpenseRevision` | `expenseId`, `revisionNo`, `editedById`, `snapshotJson`, `createdAt` | Unique `(expenseId,revisionNo)` untuk audit (`NFR-15`). |
| `StoredFile` | Tambah purposes `SITE_MANAGER_REPORT_PHOTO`, `EXPENSE_PROOF` | File hanya dapat digunakan setelah `READY`, purpose/target cocok (`BR-47`, `BR-50`). |

### C. Enums dan state

| Enum | Nilai | Transisi |
| :--- | :--- | :--- |
| `SiteManagerReportType` | `WEEKLY`, `URGENT` | Create → Submitted. `WEEKLY` memiliki week key; `URGENT` tidak memiliki week key dan tidak mengonsumsi slot rutin. |
| `RevisionRequestStatus` | `OPEN`, `COMPLETED`, `CANCELLED` | Open → Completed setelah Supervisor menyimpan revisi; Open → Cancelled oleh requester berwenang. Bukan approval submit. |
| `ExpenseCategory` | `MEAL`, `TRANSPORT_FUEL`, `LODGING`, `MATERIAL_SUPPLIES`, `OTHER` | Kategori referensi tetap; label Indonesia pada FE. |

`isLate`, Tertunggak, lock, total mingguan, chart percentage, dan status kewajiban Site Manager adalah derived state dan tidak disimpan. `isLate = submittedAt > reportDate 17:00 Asia/Jakarta`. `routineWeekStart` adalah Senin dari minggu yang memuat Sabtu kewajiban. Summary mengagregasi `Expense` dari `expenseDate`.

### E. Migrasi field lama dan inverse relations

- Hapus `ReportUnlock` dan endpoint/service unlock; hapus referensi `Area.unlocks`, `User.reportUnlocks`, serta index yang hanya dipakai unlock (`BR-45`).
- Hapus `DailyReport.isLate`; hitung status DTO/filter dari `submittedAt` dan deadline WIB. Pertahankan `ReportRevision` dan `revisionNo` historis (`BR-44`, `BR-49`).
- Hentikan `Project.siteManagerId` sebagai sumber scope. Scope hanya berasal dari `SiteManagerAssignment` per Area. Database aktif memiliki penugasan project-level lama, sehingga migrasi mempertahankan kolom tersebut sebagai data legacy tanpa dipakai untuk otorisasi. Jangan melakukan backfill otomatis yang menebak manager per Area; Owner/Admin harus menetapkan Site Manager per Area secara eksplisit sebelum kolom legacy dihapus pada migrasi terpisah.
- Jika data lama memiliki Supervisor aktif pada beberapa Area, migrasi mempertahankan penugasan dan menunda partial unique index global Supervisor. Backend tetap menolak penugasan aktif baru yang melanggar `BR-43`; index baru dapat dibuat setelah konflik lama diselesaikan secara eksplisit.
- Tambahkan relasi inverse pada model existing: `User.siteManagerAssignments`, `User.siteManagerReports`, `User.expenses`; `Area.siteManagerAssignments`, `Area.siteManagerReports`, `Area.expenses`; `Project.expenses`; `DailyReport.revisionRequests`; `StoredFile.siteManagerReportPhoto`, `StoredFile.expenseProof`.

### D. Prisma schema delta

```prisma
enum Role {
  OWNER
  ADMIN
  SITE_MANAGER
  SUPERVISOR
}
enum SiteManagerReportType { WEEKLY URGENT }
enum RevisionRequestStatus { OPEN COMPLETED CANCELLED }
enum ExpenseCategory { MEAL TRANSPORT_FUEL LODGING MATERIAL_SUPPLIES OTHER }
enum StoragePurpose {
  // Pertahankan semua nilai existing.
  SITE_MANAGER_REPORT_PHOTO
  EXPENSE_PROOF
}

model SiteManagerAssignment {
  id            String    @id @default(uuid())
  areaId        String    @map("area_id")
  siteManagerId String    @map("site_manager_id")
  startDate     DateTime  @map("start_date") @db.Date
  endDate       DateTime? @map("end_date") @db.Date
  assignedById  String    @map("assigned_by_id")
  createdAt     DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  area          Area      @relation(fields: [areaId], references: [id])
  siteManager   User      @relation("SiteManagerAssignments", fields: [siteManagerId], references: [id])
  assignedBy    User      @relation("SiteManagerAssignedBy", fields: [assignedById], references: [id])
  @@index([siteManagerId, startDate, endDate])
  @@map("site_manager_assignments")
}

// Tambahkan properti inverse ini ke model existing, jangan membuat model duplikat.
// User: siteManagerAssignments, createdSiteManagerAssignments,
//       authoredSiteManagerReports, expenseRecords,
//       requestedDailyReportRevisions, requestedExpenseRevisions
// Area: siteManagerAssignments, siteManagerReports, expenses
// Project: expenses
// DailyReport: revisionRequests
// StoredFile: siteManagerReportPhoto, expenseProof

model ReportRevisionRequest {
  id            String                @id @default(uuid())
  reportId      String                @map("report_id")
  requestedById String                @map("requested_by_id")
  reason        String                @db.VarChar(1000)
  status        RevisionRequestStatus @default(OPEN)
  createdAt     DateTime              @default(now()) @map("created_at") @db.Timestamptz(3)
  resolvedAt    DateTime?             @map("resolved_at") @db.Timestamptz(3)
  report        DailyReport           @relation(fields: [reportId], references: [id])
  requestedBy   User                  @relation("DailyReportRevisionRequester", fields: [requestedById], references: [id])
  @@index([reportId, status, createdAt(sort: Desc)])
  @@map("report_revision_requests")
}

model SiteManagerReport {
  id               String                @id @default(uuid())
  areaId           String                @map("area_id")
  authorId         String                @map("author_id")
  type             SiteManagerReportType
  routineWeekStart DateTime?             @map("routine_week_start") @db.Date
  bodyBlocks       Json                  @map("body_blocks")
  submittedAt      DateTime              @default(now()) @map("submitted_at") @db.Timestamptz(3)
  createdAt        DateTime              @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt        DateTime              @updatedAt @map("updated_at") @db.Timestamptz(3)
  area             Area                  @relation(fields: [areaId], references: [id])
  author           User                  @relation("SiteManagerReportAuthor", fields: [authorId], references: [id])
  photos           SiteManagerReportPhoto[]
  @@index([areaId, submittedAt(sort: Desc), id(sort: Desc)])
  @@map("site_manager_reports")
}

model SiteManagerReportPhoto {
  id           String @id @default(uuid())
  reportId     String @map("report_id")
  storedFileId String @unique @map("stored_file_id")
  caption      String @db.VarChar(500)
  position     Int
  report       SiteManagerReport @relation(fields: [reportId], references: [id])
  storedFile   StoredFile @relation(fields: [storedFileId], references: [id])
  @@unique([reportId, position])
  @@map("site_manager_report_photos")
}

model Expense {
  id                String          @id @default(uuid())
  areaId            String          @map("area_id")
  projectId         String          @map("project_id")
  supervisorId      String          @map("supervisor_id")
  category          ExpenseCategory
  expenseDate       DateTime        @map("expense_date") @db.Date
  amount            BigInt
  description       String          @db.VarChar(2000)
  proofStoredFileId String          @unique @map("proof_stored_file_id")
  revisionNo        Int             @default(0) @map("revision_no")
  createdAt         DateTime        @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime        @updatedAt @map("updated_at") @db.Timestamptz(3)
  area              Area            @relation(fields: [areaId], references: [id])
  project           Project         @relation(fields: [projectId], references: [id])
  supervisor        User            @relation("ExpenseSupervisor", fields: [supervisorId], references: [id])
  proof             StoredFile      @relation(fields: [proofStoredFileId], references: [id])
  revisions         ExpenseRevision[]
  revisionRequests  ExpenseRevisionRequest[]
  @@index([supervisorId, expenseDate(sort: Desc), id(sort: Desc)])
  @@index([areaId, expenseDate, category])
  @@map("expenses")
}

model ExpenseRevisionRequest {
  id            String                @id @default(uuid())
  expenseId     String                @map("expense_id")
  requestedById String                @map("requested_by_id")
  reason        String                @db.VarChar(1000)
  status        RevisionRequestStatus @default(OPEN)
  createdAt     DateTime              @default(now()) @map("created_at") @db.Timestamptz(3)
  resolvedAt    DateTime?             @map("resolved_at") @db.Timestamptz(3)
  expense       Expense               @relation(fields: [expenseId], references: [id])
  requestedBy   User                  @relation("ExpenseRevisionRequester", fields: [requestedById], references: [id])
  @@index([expenseId, status, createdAt(sort: Desc)])
  @@map("expense_revision_requests")
}

model ExpenseRevision {
  id           String   @id @default(uuid())
  expenseId    String   @map("expense_id")
  revisionNo   Int      @map("revision_no")
  editedById   String   @map("edited_by_id")
  snapshotJson Json     @map("snapshot_json")
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  expense      Expense  @relation(fields: [expenseId], references: [id])
  @@unique([expenseId, revisionNo])
  @@map("expense_revisions")
}
```

Migration SQL wajib menambahkan partial indexes karena `@@unique` Prisma tidak mendukung kondisi parsial:

```sql
CREATE UNIQUE INDEX uq_active_supervisor_per_area ON area_assignments(area_id) WHERE end_date IS NULL;
CREATE UNIQUE INDEX uq_active_area_per_supervisor ON area_assignments(supervisor_id) WHERE end_date IS NULL;
CREATE UNIQUE INDEX uq_active_site_manager_per_area ON site_manager_assignments(area_id) WHERE end_date IS NULL;
CREATE UNIQUE INDEX uq_weekly_report_per_area_week ON site_manager_reports(area_id,routine_week_start) WHERE type='WEEKLY' AND routine_week_start IS NOT NULL;
CREATE UNIQUE INDEX uq_open_report_revision_request ON report_revision_requests(report_id) WHERE status='OPEN';
CREATE UNIQUE INDEX uq_open_expense_revision_request ON expense_revision_requests(expense_id) WHERE status='OPEN';
ALTER TABLE site_manager_reports ADD CONSTRAINT ck_report_week_type CHECK
  ((type='WEEKLY' AND routine_week_start IS NOT NULL) OR (type='URGENT' AND routine_week_start IS NULL));
ALTER TABLE expenses ADD CONSTRAINT ck_expense_amount_positive CHECK (amount > 0);
ALTER TABLE daily_reports DROP COLUMN is_late;
DROP TABLE IF EXISTS report_unlocks;
ALTER TABLE projects DROP COLUMN IF EXISTS site_manager_id;
```

Migration preflight menghasilkan laporan konflik assignment aktif sebelum constraint dipasang. Karena dataset sekarang demo dan boleh reset, reset/seed dilakukan sebagai langkah terencana; migration tetap memiliki check/failure yang jelas dan tidak memilih assignment secara otomatis.

## 1. Entity Relationship Diagram (Mermaid ERD — Fase 1 & Fase 2)

```mermaid
erDiagram
    USER ||--o{ REFRESH_TOKEN : "memiliki sesi"
    USER ||--o{ AREA_ASSIGNMENT : "ditugaskan (supervisor)"
    USER ||--o{ AREA_ASSIGNMENT : "menugaskan (assignedBy)"
    USER ||--o{ DAILY_REPORT : "mengirim (supervisor)"
    USER ||--o{ DAILY_REPORT : "merevisi (revisedBy)"
    USER ||--o{ STORED_FILE : "mengunggah"
    USER ||--o{ REPORT_REVISION : "mencatat revisi"
    USER ||--o{ REPORT_UNLOCK : "membuka kunci"
    USER ||--o{ REPORT_UPLOAD_SESSION : "memulai upload"

    PROJECT ||--o{ AREA : "memiliki"
    AREA ||--o{ AREA_ASSIGNMENT : "riwayat penugasan"
    AREA ||--o{ DAILY_REPORT : "dilaporkan per hari"
    AREA ||--o{ REPORT_UNLOCK : "buka kunci tunggakan"
    AREA ||--o{ REPORT_UPLOAD_SESSION : "membatasi upload sementara"
    DAILY_REPORT ||--o{ REPORT_PHOTO : "1..10 foto"
    DAILY_REPORT ||--o{ REPORT_REVISION : "changelog snapshot JSON"
    REPORT_UPLOAD_SESSION ||--o{ REPORT_UPLOAD_SESSION_PHOTO : "foto sementara"
    REPORT_UPLOAD_SESSION_PHOTO }o--|| STORED_FILE : "menunjuk file"
    STORED_FILE ||--o| DRIVE_UPLOAD_SESSION : "sesi resumable"
    STORED_FILE ||--o| REPORT_PHOTO : "foto laporan"

    USER ||--o{ PAYMENT_RECORD : "mencatat"
    STORED_FILE ||--o| PAYMENT_RECORD : "bukti pembayaran"
    PROJECT ||--o{ DRAWING : "memiliki gambar"
    STORED_FILE ||--o| DRAWING : "file drawing"
    PROJECT ||--o{ PROJECT_DOCUMENT : "memiliki dokumen"
    STORED_FILE ||--o| PROJECT_DOCUMENT : "file dokumen"
    PROJECT ||--o{ COMMS_ENTRY : "memiliki komunikasi"
    STORED_FILE ||--o| COMMS_ENTRY : "lampiran"
    EXTERNAL_PAYEE ||--o{ PAYMENT_RECORD : "riwayat pembayaran"
```

---

## 2. Daftar Enum & Mesin Status (Enums & State Machines)

| Nama Enum | Nilai (Values) | Aturan Transisi Status & Referensi `BR-*` |
| :--- | :--- | :--- |
| `Role` | `OWNER`, `ADMIN`, `SUPERVISOR` | Ditentukan saat akun dibuat oleh `OWNER`/`ADMIN` (`BR-01`, `BR-02`, `BR-04`). Client/freelance/agent tidak punya akun (`BR-06`). |
| `ProjectStatus` | `PERSIAPAN`, `BERJALAN`, `SELESAI` | Dikelola `OWNER`; saat Owner menandai `SELESAI`, isi `completedAt` dan laporan harian terkunci (`BR-12`). Arsip dan pemulihan dikelola Owner (`BR-39`). |
| `WeatherType` | `CERAH`, `BERAWAN`, `HUJAN` | Pilihan wajib untuk `DailyReport` bertipe `WORK` (`BR-15`). |
| `ReportType` | `WORK`, `NO_WORK` | `WORK` = laporan hari kerja (`BR-15`); `NO_WORK` = hari tanpa pekerjaan wajib alasan + min. 1 foto bukti (`BR-19`). |
| `ReportStatus` | `SUBMITTED` | Laporan baru dibuat langsung sebagai `SUBMITTED` setelah validasi lengkap dan pengiriman berhasil (`BR-17`). Tidak ada status atau transisi draft. Setelah `SUBMITTED`, laporan terkunci; hanya `OWNER` yang bisa merevisi (`isRevised = true`, `revisionNo + 1`, menulis snapshot ke `ReportRevision` — `BR-24`). |
| `UploadSessionStatus` | `UPLOADING`, `FINALIZING`, `COMMITTED`, `CLEANUP_PENDING`, `CLEANED` | Siklus teknis sementara untuk upload foto langsung; bukan siklus status laporan dan tidak tampil di riwayat Supervisor (`BR-16`, `BR-17`). Session kedaluwarsa dibersihkan. |
| `UploadSessionPhotoStatus` | `PENDING`, `ATTACHED`, `DELETED` | Menandai foto sementara yang belum terkait laporan, foto yang sudah dikaitkan sebagai metadata `ReportPhoto`, atau foto storage yang sudah dibersihkan (`BR-16`, `BR-17`). |
| `StoragePurpose` | `REPORT_PHOTO`, `PAYMENT_PROOF`, `DRAWING`, `PROJECT_DOCUMENT`, `COMMS_ATTACHMENT` | Memisahkan aturan akses, tipe, dan ukuran setiap kategori file (`BR-33`..`BR-36`, `BR-41`). |
| `StoredFileStatus` | `UPLOADING`, `READY`, `DELETE_PENDING`, `DELETED`, `FAILED` | File hanya dapat dipakai entitas bisnis setelah diverifikasi dan `READY`; kegagalan provider/DB ditangani melalui cleanup idempoten (`BR-41`). |
| `DriveUploadSessionStatus` | `ACTIVE`, `COMPLETED`, `CANCELLED`, `EXPIRED`, `FAILED` | Siklus URI resumable Google Drive yang tersimpan terenkripsi; bukan draft laporan (`BR-17`, `BR-41`). |
| `PayeeType` | `FREELANCE`, `AGENT` | Kategori orang pada modul pembayaran global (`BR-36`). |
| `PaymentStatus` | `PAID`, `UNPAID` | Status catatan pembayaran global (`BR-36`). |
| `ProjectDocumentType` | `QUOTATION`, `BAST`, `INVOICE` | Kategori Dokumen Keluar (`BR-34`). |
| `CommsDirection` | `INBOUND`, `OUTBOUND` | Arah komunikasi klien, dengan maksimum satu lampiran (`BR-35`). |

*(Catatan Arsitektur Status Turunan: Status **"Terkunci" (`BR-20`)**, **"Tunggakan > 3 Hari" (`BR-22`)**, dan daftar **"Belum Lapor" (`BR-14`)** **TIDAK disimpan sebagai kolom flag di database**, melainkan dihitung deterministik (*derived state*) dari `Project.startDate/endDate/routineHolidays`, `AreaAssignment.startDate/endDate`, `DailyReport`, dan `ReportUnlock`).*

> Catatan historis di atas berasal dari schema sebelum Paket A. `ReportUnlock` dan perhitungan Tertunggak telah dihapus; lihat Addendum Database Design Paket A di awal dokumen. `Belum Lapor` tetap berarti tidak ada record report.

---

## 3. Spesifikasi Tabel / Model Prisma (Fase 1 & Fase 2)

### 3.1 Tabel `User` (`users`)
- **Tujuan**: Menyimpan akun pengguna internal tanpa email (login username/HP) beserta status aktif & soft delete.
- **Terkait `BR-*`**: `BR-01`, `BR-02`, `BR-04`, `BR-05`, `BR-06`, `BR-26`
- **Kolom Utama**:
  | Kolom | Tipe Data Prisma | Wajib / Nullable | Default | Keterangan / Relasi |
  | :--- | :--- | :--- | :--- | :--- |
  | `id` | `String @id @default(uuid())` | Wajib | `uuid()` | Primary Key |
  | `name` | `String` | Wajib | — | Nama lengkap (dipakai untuk paraf otomatis `BR-26`) |
  | `username` | `String @unique` | Wajib | — | Identitas login unik (huruf kecil dinormalisasi) |
  | `phone` | `String @unique` | Wajib | — | Nomor HP unik untuk login alternatif (`BR-04`) |
  | `passwordHash` | `String` | Wajib | — | Hash bcrypt kata sandi |
  | `role` | `Role` | Wajib | — | `OWNER` / `ADMIN` / `SUPERVISOR` |
  | `jobTitle` | `String` | Wajib | `"Supervisor"` | Jabatan yang tercetak pada paraf laporan (`BR-26`) |
  | `isActive` | `Boolean` | Wajib | `true` | Jika `false`, login & refresh token ditolak (`BR-05`) |
  | `deletedAt` | `DateTime?` | Nullable | `null` | Soft delete; akun tidak dihapus permanen (`BR-05`) |
  | `createdAt` | `DateTime` | Wajib | `now()` | Timestamp UTC pembuatan |
  | `updatedAt` | `DateTime @updatedAt` | Wajib | — | Timestamp UTC pembaruan |
- **Constraint & Indeks**: `@unique` pada `username` dan `phone`; `@@index([role, isActive])`.

### 3.2 Tabel `RefreshToken` (`refresh_tokens`)
- **Tujuan**: Menyimpan hash refresh token agar sesi HP bertahan lama sekaligus dapat dicabut saat logout atau akun dinonaktifkan.
- **Terkait `BR-*`**: `BR-05`, `NFR-03`
- **Kolom Utama**: `id` (`uuid`), `userId` (`String` → `User`), `tokenHash` (`String @unique`), `expiresAt` (`DateTime`), `revokedAt` (`DateTime?`), `createdAt` (`DateTime`).
- **Indeks**: `@@index([userId])`.

### 3.3 Tabel `Project` (`projects`)
- **Tujuan**: Master proyek konstruksi beserta jadwal, zona waktu IANA, dan hari libur rutin.
- **Terkait `BR-*`**: `BR-07`, `BR-11`, `BR-12`, `BR-13`, `BR-39`
- **Kolom Utama**:
  | Kolom | Tipe Data Prisma | Wajib / Nullable | Default | Keterangan / Relasi |
  | :--- | :--- | :--- | :--- | :--- |
  | `id` | `String @id @default(uuid())` | Wajib | `uuid()` | Primary Key |
  | `code` | `String @unique` | Wajib | — | Kode unik project (mis. `VLA01`, pembentuk nomor laporan `BR-13`) |
  | `name` | `String` | Wajib | — | Nama project |
  | `location` | `String` | Wajib | — | Alamat/lokasi proyek |
  | `clientName` | `String` | Wajib | — | Nama client pemilik bangunan (`BR-06`) |
  | `startDate` | `DateTime @db.Date` | Wajib | — | Tanggal bisnis mulai project |
  | `endDate` | `DateTime? @db.Date` | Nullable | `null` | Boleh kosong & diubah kapan saja (`BR-07`) |
  | `status` | `ProjectStatus` | Wajib | `PERSIAPAN` | `PERSIAPAN` / `BERJALAN` / `SELESAI` |
  | `completedAt` | `DateTime?` | Nullable | `null` | Waktu Owner menetapkan selesai; tahun ini menjadi tahun folder arsip otomatis (`BR-39`) |
  | `archivedAt` | `DateTime?` | Nullable | `null` | Waktu Owner mengarsipkan manual; tahun ini menjadi tahun folder arsip manual (`BR-39`) |
  | `timezone` | `String` | Wajib | `"Asia/Jakarta"` | Zona waktu IANA project (`BR-18`, `NFR-04`) |
  | `routineHolidays` | `Int[]` | Wajib | `[0]` | Array hari libur rutin (`0`=Minggu .. `6`=Sabtu — `BR-11`) |
  | `deletedAt` | `DateTime?` | Nullable | `null` | Soft delete (`NFR-05`) |
  | `createdAt` / `updatedAt` | `DateTime` | Wajib | `now()` | Timestamp UTC |

### 3.4 Tabel `Area` (`areas`)
- **Tujuan**: Pembagian area fleksibel dalam suatu project.
- **Terkait `BR-*`**: `BR-08`, `BR-13`
- **Kolom Utama**: `id`, `projectId` (`Project`), `code` (`String`), `name` (`String`), `deletedAt` (`DateTime?`), `createdAt`, `updatedAt`.
- **Constraint**: `@@unique([projectId, code])` (kode area unik dalam satu project untuk nomor laporan `BR-13`).

### 3.5 Tabel `AreaAssignment` (`area_assignments`)
- **Tujuan**: Riwayat penugasan supervisor ke area dengan tanggal mulai & tanggal berhenti.
- **Terkait `BR-*`**: `BR-08`, `BR-09`, `BR-10`
- **Kolom Utama**:
  | Kolom | Tipe Data Prisma | Wajib / Nullable | Default | Keterangan / Relasi |
  | :--- | :--- | :--- | :--- | :--- |
  | `id` | `String @id @default(uuid())` | Wajib | `uuid()` | Primary Key |
  | `areaId` | `String` | Wajib | — | FK ke `Area` |
  | `supervisorId` | `String` | Wajib | — | FK ke `User` (role `SUPERVISOR`) |
  | `startDate` | `DateTime @db.Date` | Wajib | — | Tanggal mulai bertugas di area |
  | `endDate` | `DateTime? @db.Date` | Nullable | `null` | `null` menandakan penugasan masih aktif (`BR-08`, `BR-10`) |
  | `assignedById` | `String` | Wajib | — | FK ke `User` (`OWNER` / `ADMIN`) yang menugaskan |
  | `createdAt` / `updatedAt` | `DateTime` | Wajib | `now()` | Timestamp UTC |
- **Constraint & Indeks**:
  - **Partial Unique Index (wajib ditambahkan di file SQL migrasi Prisma)**:
    ```sql
    CREATE UNIQUE INDEX "uq_active_area_assignment"
    ON "area_assignments" ("area_id")
    WHERE "end_date" IS NULL;
    ```
    Menjamin secara atomik di database bahwa 1 area hanya bisa memiliki tepat 1 supervisor aktif (`BR-08`).
  - `@@index([supervisorId, endDate])`, `@@index([areaId, startDate, endDate])`.

### 3.6 Tabel `DailyReport` (`daily_reports`)
- **Tujuan**: Menyimpan laporan harian kerja (`WORK`) dan hari tanpa pekerjaan (`NO_WORK`) per area per tanggal bisnis.
- **Terkait `BR-*`**: `BR-10`, `BR-13`..`BR-25`, `BR-26`, `BR-27`
- **Kolom Utama**:
  | Kolom | Tipe Data Prisma | Wajib / Nullable | Default | Keterangan / Relasi |
  | :--- | :--- | :--- | :--- | :--- |
  | `id` | `String @id @default(uuid())` | Wajib | `uuid()` | Primary Key |
  | `reportNumber` | `String @unique` | Wajib | — | Contoh: `LH/VLA01/A/20261112` (`BR-13`) |
  | `areaId` | `String` | Wajib | — | FK ke `Area` |
  | `supervisorId` | `String` | Wajib | — | FK ke `User` (tetap atas nama supervisor saat laporan dibuat `BR-10`, `BR-21`) |
  | `reportDate` | `DateTime @db.Date` | Wajib | — | Tanggal bisnis laporan menurut zona waktu project (`BR-14`) |
  | `reportType` | `ReportType` | Wajib | `WORK` | `WORK` / `NO_WORK` (`BR-19`) |
  | `status` | `ReportStatus` | Wajib | `SUBMITTED` | Seluruh baris `DailyReport` adalah laporan terkirim (`BR-17`) |
  | `progressText` | `String?` | Nullable | `null` | Wajib saat `WORK` (`BR-15`) |
  | `obstaclesText` | `String?` | Nullable | `null` | Wajib saat `WORK` (`BR-15`) |
  | `tomorrowPlanText` | `String?` | Nullable | `null` | Wajib saat `WORK` (`BR-15`) |
  | `weather` | `WeatherType?` | Nullable | `null` | Wajib saat `WORK` (`BR-15`) |
  | `workerCount` | `Int?` | Nullable | `null` | Wajib ≥ 0 saat `WORK` (`BR-15`) |
  | `noWorkReason` | `String?` | Nullable | `null` | Wajib saat `NO_WORK` (`BR-19`) |
  | `locationText` | `String?` | Nullable | `null` | Lokasi opsional (`BR-16`) |
  | `submittedAt` | `DateTime` | Wajib | — | Timestamp UTC saat laporan berhasil dikirim (`BR-17`, `BR-26`) |
  | `isLate` | Tidak disimpan | — | — | Nilai respons API hasil kalkulasi backend dari `submittedAt` terhadap cutoff zona project. Tidak disimpan agar tidak basi; EXIF tidak menentukan keterlambatan (`BR-18`, `BR-21`, `BR-23`). |
  | `signedByName` | `String` | Wajib | — | Paraf otomatis: nama akun supervisor saat kirim (`BR-26`) |
  | `signedByTitle` | `String` | Wajib | — | Paraf otomatis: jabatan akun supervisor saat kirim (`BR-26`) |
  | `isRevised` | `Boolean` | Wajib | `false` | Otomatis `true` bila direvisi `OWNER` (`BR-24`) |
  | `revisionNo` | `Int` | Wajib | `0` | Counter revisi (`BR-24`) |
  | `revisedAt` | `DateTime?` | Nullable | `null` | Waktu revisi terakhir (`BR-24`) |
  | `revisedById` | `String?` | Nullable | `null` | FK ke `User` (`OWNER`) perevisi (`BR-24`) |
  | `archivedAt` | `DateTime?` | Nullable | `null` | Waktu laporan `SUBMITTED` otomatis masuk arsip setelah tanggal bisnisnya lewat. Backend memperbarui secara lazy pada request terkait; laporan yang baru dikirim untuk tanggal lampau langsung diarsipkan. Tanggal yang belum melapor tidak diarsipkan (`BR-25`). |
  | `createdAt` / `updatedAt` | `DateTime` | Wajib | `now()` | Timestamp UTC |
- **Constraint & Indeks**:
  - `@@unique([areaId, reportDate])` — Menjamin tepat 1 laporan per area per hari (`BR-14`).
  - `@@index([reportDate])` mendukung daftar laporan per tanggal. Status hanya `SUBMITTED` dan tidak digunakan sebagai filter variabel.
  - Tambahkan partial index SQL untuk update arsip lazy yang idempoten dan daftar arsip:
    ```sql
    CREATE INDEX "idx_daily_reports_archive_due"
    ON "daily_reports" ("area_id", "report_date")
    WHERE "archived_at" IS NULL;

    CREATE INDEX "idx_daily_reports_archived"
    ON "daily_reports" ("archived_at" DESC, "report_date" DESC)
    WHERE "archived_at" IS NOT NULL;
    ```
    Indeks pertama mempersempit laporan yang perlu diproses; indeks kedua mendukung daftar arsip. `isLate` tidak diindeks karena merupakan nilai turunan, bukan kolom database.

### 3.7 Tabel `ReportPhoto` (`report_photos`)
- **Tujuan**: Menyimpan hubungan laporan dan 1–10 foto lewat ID internal `StoredFile`; binary privat berada di Google Drive.
- **Terkait `BR-*`**: `BR-16`, `BR-19`, `BR-23`, `BR-41`
- **Kolom Utama**: `id`, `reportId` (`DailyReport`), `storedFileId` (`StoredFile`, unik), `caption` (`String?`), `sortOrder` (`Int`), `takenAt` (`DateTime?`, dinormalisasi backend dari EXIF), `createdAt`. Waktu unggah tersedia dari `StoredFile.uploadedAt`, yang dicatat backend setelah completion dan metadata Drive diverifikasi. EXIF dibaca sebelum kompresi; jika hilang/tidak valid, `takenAt = null`. Bila EXIF tidak menyertakan offset, backend menafsirkan waktu dalam zona project.
- **Indeks**: `@@index([reportId, sortOrder])`.

### 3.8 Tabel `ReportRevision` (`report_revisions`)
- **Tujuan**: Menyimpan changelog audit trail lengkap dengan **snapshot JSON utuh isi laporan & foto lama** sebelum diubah oleh `OWNER`.
- **Terkait `BR-*`**: `BR-24`, `ADR-05`
- **Kolom Utama**:
  | Kolom | Tipe Data Prisma | Wajib / Nullable | Default | Keterangan / Relasi |
  | :--- | :--- | :--- | :--- | :--- |
  | `id` | `String @id @default(uuid())` | Wajib | `uuid()` | Primary Key |
  | `reportId` | `String` | Wajib | — | FK ke `DailyReport` |
  | `revisionNo` | `Int` | Wajib | — | Nomor urut revisi (`1, 2, ...`) |
  | `revisedById` | `String` | Wajib | — | FK ke `User` (`OWNER`) |
  | `changeSummary` | `String` | Wajib | — | Alasan / ringkasan perubahan yang diisi Owner |
  | `previousSnapshotJson` | `Json` | Wajib | — | Snapshot JSON utuh isi laporan + foto versi sebelum revisi (`ADR-05`) |
  | `createdAt` | `DateTime` | Wajib | `now()` | Timestamp UTC revisi |
- **Constraint**: `@@unique([reportId, revisionNo])`.

### 3.9 Tabel `ReportUnlock` (`report_unlocks`) — dihapus pada Paket A

> Model legacy ini hanya dicantumkan sebagai jejak schema sebelumnya. Jangan membuat atau memigrasikan tabel ini pada Paket A; BR-20/BR-22 digantikan BR-45.
- **Tujuan**: Mencatat pembukaan kunci manual untuk area yang tertunggak > 3 hari kerja tanpa merusak data laporan yang sudah ada.
- **Terkait `BR-*`**: `BR-20`, `BR-22`
- **Kolom Utama**: `id`, `areaId` (`Area`), `unlockedById` (`User`, Owner atau Admin), `unlockedThroughDate` (`DateTime @db.Date` — tanggal terakhir yang dibuka; supervisor mengisi laporan berurutan sampai tanggal ini), `createdAt` (`DateTime`). Tindakan hanya diizinkan backend jika tunggakan melewati 3 hari kerja wajib lapor. Alasan bebas tidak diwajibkan PRD dan tidak disimpan.
- **Indeks**: `@@index([areaId, createdAt])`.

### 3.10 Model Fase 2
- `ExternalPayee` (`external_payees`): orang global bertipe `FREELANCE` atau `AGENT`; menyimpan nama dan nomor telepon opsional. Tidak terikat pada proyek (`BR-36`).
- `PaymentRecord` (`payment_records`): catatan global per orang dengan `PAID`/`UNPAID`, nominal, tanggal, tanggal jatuh tempo opsional, serta relasi opsional `proofStoredFileId` ke bukti JPG/PNG maksimal 2 MB (`BR-36`). Metadata file disediakan dari `StoredFile`; `createdById` menunjuk Owner.
- `Drawing` (`drawings`): gambar acuan per proyek dengan FK unik `storedFileId` ke `StoredFile`. Hanya JPG/PNG/WebP terkompresi, maks. 4 MB (`BR-32`, `BR-33`). Arsip menyimpan `archivedAt`.
- `ProjectDocument` (`project_documents`): kategori `QUOTATION`/`BAST`/`INVOICE` dan FK unik `storedFileId` ke metadata file bersama. Owner dapat menghapus permanen; hanya PDF/Word/Excel hingga 5 MB per file (`BR-34`).
- `CommsEntry` (`comms_entries`): catatan komunikasi per proyek, tanggal, arah `INBOUND`/`OUTBOUND`, subjek, catatan opsional, serta maksimal satu `attachmentStoredFileId` ke file PDF/Word/Excel hingga 5 MB (`BR-35`). Owner saja dapat membuat/mengubah.
- Tahun arsip bukan kolom terpisah: sistem menghitungnya dari `completedAt` untuk selesai otomatis dan `archivedAt` untuk arsip manual. PDF bulanan dan PDF rentang tanggal dibuat saat diminta, bukan disimpan sebagai entitas (`BR-37`, `BR-38`).

### 3.11 Siklus Teknis Upload Sementara (bukan Draft Laporan)
- `ReportUploadSession` mengikat foto Supervisor ke user, area, tanggal, dan masa berlaku. `ReportUploadSessionPhoto` mengaitkan sesi bisnis dengan `StoredFile` sementara; `DriveUploadSession` menyimpan URI resumable terenkripsi dan offset byte.
- Tidak ada `DailyReport` sebelum seluruh langkah form lengkap dan server menerima submit. Pengguna mengonfirmasi tidak ada data draft lama yang perlu dipertahankan atau dikonversi.
- Setelah chunk akhir, backend memeriksa status Drive, ukuran, MIME/signature, dan folder. Hanya `StoredFile.READY` yang dapat dikaitkan ke entitas domain. Upload sementara yang gagal/kedaluwarsa dibersihkan secara idempoten; kegagalan hapus menjadi `DELETE_PENDING` untuk retry.
- Karena itu, schema laporan tidak memuat status `DRAFT`; hanya nilai `SUBMITTED`. Data session upload tetap memiliki state machine terpisah dan bukan bagian dari halaman Riwayat.

### 3.12 Tabel `StoredFile` dan `DriveUploadSession`
- `StoredFile` menjadi registry metadata dan ID internal provider-neutral: `id`, `driveFileId` (nullable sampai completion, unik setelah tersedia), `driveFolderId`, `purpose`, `fileName`, `mimeType`, `sizeBytes`, `status`, `uploadedById`, `uploadedAt` (waktu completion terverifikasi backend), `createdAt`, dan `updatedAt`.
- Satu `StoredFile` hanya dipakai oleh satu relasi domain: `ReportPhoto`, `PaymentRecord`, `Drawing`, `ProjectDocument`, `CommsEntry`, atau `ReportUploadSessionPhoto`. `storedFileId` unik pada pemilik relasi tersebut. Metadata nama/MIME/ukuran diambil dari registry, bukan disimpan ulang pada tabel domain.
- `DriveUploadSession` menyimpan `storedFileId` (unik), `sessionUriCiphertext` (AES-256-GCM dengan `FILE_SESSION_ENCRYPTION_KEY` baru untuk aplikasi), `nextOffsetBytes`, `status`, `expiresAt`, dan timestamp. URI sesi tidak pernah menjadi bagian respons API.
- Folder root dikonfigurasi dengan `GOOGLE_DRIVE_FOLDER_ID` khusus ArchiStudio. Semua upload berada di root privat aplikasi; hubungan project/purpose menjadi metadata database, sehingga tidak perlu berbagi folder CIRA atau memindai isi Drive saat setiap request.

---

## 4. Rancangan `prisma/schema.prisma` Siap Pakai (Fase 1 & Fase 2)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL") // Supabase Transaction Pooler (?pgbouncer=true)
  directUrl = env("DIRECT_URL")   // Koneksi langsung khusus prisma migrate
}

enum Role {
  OWNER
  ADMIN
  SUPERVISOR
}

enum ProjectStatus {
  PERSIAPAN
  BERJALAN
  SELESAI
}

enum WeatherType {
  CERAH
  BERAWAN
  HUJAN
}

enum ReportType {
  WORK
  NO_WORK
}

enum ReportStatus {
  SUBMITTED
}

enum UploadSessionStatus {
  UPLOADING
  FINALIZING
  COMMITTED
  CLEANUP_PENDING
  CLEANED
}

enum UploadSessionPhotoStatus {
  PENDING
  ATTACHED
  DELETED
}

enum StoragePurpose {
  REPORT_PHOTO
  PAYMENT_PROOF
  DRAWING
  PROJECT_DOCUMENT
  COMMS_ATTACHMENT
}

enum StoredFileStatus {
  UPLOADING
  READY
  DELETE_PENDING
  DELETED
  FAILED
}

enum DriveUploadSessionStatus {
  ACTIVE
  COMPLETED
  CANCELLED
  EXPIRED
  FAILED
}

enum PayeeType {
  FREELANCE
  AGENT
}

enum PaymentStatus {
  PAID
  UNPAID
}

enum ProjectDocumentType {
  QUOTATION
  BAST
  INVOICE
}

enum CommsDirection {
  INBOUND
  OUTBOUND
}

model User {
  id           String    @id @default(uuid())
  name         String
  username     String    @unique
  phone        String    @unique
  passwordHash String    @map("password_hash")
  role         Role
  jobTitle     String    @default("Supervisor") @map("job_title")
  isActive     Boolean   @default(true) @map("is_active")
  deletedAt    DateTime? @map("deleted_at")
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")

  refreshTokens      RefreshToken[]
  supervisorAssigns  AreaAssignment[] @relation("SupervisorAssignments")
  assignedByRecords  AreaAssignment[] @relation("AssignedByUser")
  submittedReports   DailyReport[]    @relation("SupervisorReports")
  revisedReports     DailyReport[]    @relation("RevisedByOwner")
  uploadedStoredFiles StoredFile[]
  reportRevisions    ReportRevision[]
  reportUnlocks      ReportUnlock[]
  reportUploadSessions ReportUploadSession[]
  paymentRecords     PaymentRecord[]

  @@index([role, isActive])
  @@map("users")
}

model RefreshToken {
  id        String    @id @default(uuid())
  userId    String    @map("user_id")
  tokenHash String    @unique @map("token_hash")
  expiresAt DateTime  @map("expires_at")
  revokedAt DateTime? @map("revoked_at")
  createdAt DateTime  @default(now()) @map("created_at")

  user User @relation(fields: [userId], references: [id])

  @@index([userId])
  @@map("refresh_tokens")
}

model Project {
  id              String        @id @default(uuid())
  code            String        @unique
  name            String
  location        String
  clientName      String        @map("client_name")
  startDate       DateTime      @map("start_date") @db.Date /// Lihat BR-07
  endDate         DateTime?     @map("end_date") @db.Date   /// Lihat BR-07
  status          ProjectStatus @default(PERSIAPAN)
  timezone        String        @default("Asia/Jakarta")     /// Lihat BR-18 & NFR-04
  routineHolidays Int[]         @default([0]) @map("routine_holidays") /// 0=Minggu..6=Sabtu, Lihat BR-11
  completedAt     DateTime?     @map("completed_at") /// Diisi Owner saat status SELESAI, tahun arsip otomatis BR-39
  archivedAt      DateTime?     @map("archived_at") /// Waktu arsip manual, tahun arsip BR-39
  deletedAt       DateTime?     @map("deleted_at")
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @updatedAt @map("updated_at")

  areas           Area[]
  drawings        Drawing[]
  documents       ProjectDocument[]
  commsEntries    CommsEntry[]

  @@index([status, deletedAt])
  @@map("projects")
}

model Area {
  id        String    @id @default(uuid())
  projectId String    @map("project_id")
  code      String
  name      String
  deletedAt DateTime? @map("deleted_at")
  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")

  project     Project          @relation(fields: [projectId], references: [id])
  assignments AreaAssignment[]
  reports     DailyReport[]
  unlocks     ReportUnlock[]
  reportUploadSessions ReportUploadSession[]

  @@unique([projectId, code]) /// Lihat BR-13
  @@index([projectId, deletedAt])
  @@map("areas")
}

model AreaAssignment {
  id           String    @id @default(uuid())
  areaId       String    @map("area_id")
  supervisorId String    @map("supervisor_id")
  startDate    DateTime  @map("start_date") @db.Date /// Lihat BR-10
  endDate      DateTime? @map("end_date") @db.Date   /// null = aktif, Lihat BR-08 & BR-10
  assignedById String    @map("assigned_by_id")
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")

  area       Area @relation(fields: [areaId], references: [id])
  supervisor User @relation("SupervisorAssignments", fields: [supervisorId], references: [id])
  assignedBy User @relation("AssignedByUser", fields: [assignedById], references: [id])

  /// Wajib tambah partial unique index di migrasi SQL:
  /// CREATE UNIQUE INDEX uq_active_area_assignment ON area_assignments (area_id) WHERE end_date IS NULL;
  @@index([supervisorId, endDate])
  @@index([areaId, startDate, endDate])
  @@map("area_assignments")
}

model DailyReport {
  id               String       @id @default(uuid())
  reportNumber     String       @unique @map("report_number") /// Lihat BR-13
  areaId           String       @map("area_id")
  supervisorId     String       @map("supervisor_id")
  reportDate       DateTime     @map("report_date") @db.Date /// Tanggal bisnis zona project, Lihat BR-14
  reportType       ReportType   @default(WORK) @map("report_type")
  status           ReportStatus @default(SUBMITTED) /// Laporan baru selalu sukses kirim, Lihat BR-17
  progressText     String?      @map("progress_text")
  obstaclesText    String?      @map("obstacles_text")
  tomorrowPlanText String?      @map("tomorrow_plan_text")
  weather          WeatherType?
  workerCount      Int?         @map("worker_count")
  noWorkReason     String?      @map("no_work_reason")     /// Lihat BR-19
  locationText     String?      @map("location_text")      /// Lihat BR-16
  submittedAt      DateTime     @map("submitted_at")
  signedByName     String       @map("signed_by_name")     /// Lihat BR-26
  signedByTitle    String       @map("signed_by_title")    /// Lihat BR-26
  isRevised        Boolean      @default(false) @map("is_revised") /// Lihat BR-24
  revisionNo       Int          @default(0) @map("revision_no")
  revisedAt        DateTime?    @map("revised_at")
  revisedById      String?      @map("revised_by_id")
  archivedAt       DateTime?    @map("archived_at")        /// Arsip otomatis lazy setelah reportDate lewat, BR-25
  createdAt        DateTime     @default(now()) @map("created_at")
  updatedAt        DateTime     @updatedAt @map("updated_at")

  area       Area             @relation(fields: [areaId], references: [id])
  supervisor User             @relation("SupervisorReports", fields: [supervisorId], references: [id])
  revisedBy  User?            @relation("RevisedByOwner", fields: [revisedById], references: [id])
  photos     ReportPhoto[]
  revisions  ReportRevision[]

  @@unique([areaId, reportDate]) /// Lihat BR-14
  @@index([reportDate])
  @@map("daily_reports")
}

model ReportUploadSession {
  id           String              @id @default(uuid())
  supervisorId String              @map("supervisor_id")
  areaId       String              @map("area_id")
  reportDate   DateTime            @map("report_date") @db.Date
  status       UploadSessionStatus @default(UPLOADING)
  expiresAt    DateTime            @map("expires_at")
  createdAt    DateTime            @default(now()) @map("created_at")
  updatedAt    DateTime            @updatedAt @map("updated_at")

  supervisor User                       @relation(fields: [supervisorId], references: [id])
  area       Area                       @relation(fields: [areaId], references: [id])
  photos     ReportUploadSessionPhoto[]

  @@index([status, expiresAt])
  @@index([supervisorId, areaId, reportDate])
  @@map("report_upload_sessions")
}

model ReportUploadSessionPhoto {
  id         String                   @id @default(uuid())
  sessionId  String                   @map("session_id")
  storedFileId String                 @unique @map("stored_file_id")
  status     UploadSessionPhotoStatus @default(PENDING)
  createdAt  DateTime                 @default(now()) @map("created_at")
  updatedAt  DateTime                 @updatedAt @map("updated_at")

  session    ReportUploadSession @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  storedFile StoredFile          @relation(fields: [storedFileId], references: [id])

  @@index([sessionId, status])
  @@map("report_upload_session_photos")
}

model StoredFile {
  id           String          @id @default(uuid())
  driveFileId  String?         @unique @map("drive_file_id") /// Null sampai upload Drive selesai
  driveFolderId String         @map("drive_folder_id")
  purpose      StoragePurpose
  fileName     String          @map("file_name")
  mimeType     String          @map("mime_type")
  sizeBytes    Int             @map("size_bytes")
  status       StoredFileStatus @default(UPLOADING)
  uploadedById String          @map("uploaded_by_id")
  uploadedAt   DateTime?       @map("uploaded_at") /// Waktu completion terverifikasi backend
  createdAt    DateTime        @default(now()) @map("created_at")
  updatedAt    DateTime        @updatedAt @map("updated_at")

  uploadedBy             User                    @relation(fields: [uploadedById], references: [id])
  uploadSession          DriveUploadSession?
  reportUploadSessionPhoto ReportUploadSessionPhoto?
  reportPhoto            ReportPhoto?
  paymentRecord          PaymentRecord?
  drawing                Drawing?
  projectDocument        ProjectDocument?
  commsEntry             CommsEntry?

  @@index([purpose, status, createdAt])
  @@index([uploadedById, createdAt])
  @@map("stored_files")
}

model DriveUploadSession {
  id                   String                  @id @default(uuid())
  storedFileId         String                  @unique @map("stored_file_id")
  sessionUriCiphertext String                  @map("session_uri_ciphertext")
  nextOffsetBytes      Int                     @default(0) @map("next_offset_bytes")
  status               DriveUploadSessionStatus @default(ACTIVE)
  expiresAt            DateTime                @map("expires_at")
  createdAt            DateTime                @default(now()) @map("created_at")
  updatedAt            DateTime                @updatedAt @map("updated_at")

  storedFile StoredFile @relation(fields: [storedFileId], references: [id], onDelete: Cascade)

  @@index([status, expiresAt])
  @@map("drive_upload_sessions")
}

model ReportPhoto {
  id           String    @id @default(uuid())
  reportId     String    @map("report_id")
  storedFileId String    @unique @map("stored_file_id")
  caption      String?
  sortOrder    Int       @map("sort_order")
  takenAt      DateTime? @map("taken_at")
  createdAt    DateTime  @default(now()) @map("created_at")

  report     DailyReport @relation(fields: [reportId], references: [id], onDelete: Cascade)
  storedFile StoredFile  @relation(fields: [storedFileId], references: [id])

  @@index([reportId, sortOrder])
  @@map("report_photos")
}

model ReportRevision {
  id                   String   @id @default(uuid())
  reportId             String   @map("report_id")
  revisionNo           Int      @map("revision_no")
  revisedById          String   @map("revised_by_id")
  changeSummary        String   @map("change_summary")
  previousSnapshotJson Json     @map("previous_snapshot_json") /// Snapshot JSON utuh sebelum revisi, Lihat ADR-05 & BR-24
  createdAt            DateTime @default(now()) @map("created_at")

  report    DailyReport @relation(fields: [reportId], references: [id])
  revisedBy User        @relation(fields: [revisedById], references: [id])

  @@unique([reportId, revisionNo])
  @@map("report_revisions")
}

model ReportUnlock {
  id                  String   @id @default(uuid())
  areaId              String   @map("area_id")
  unlockedById        String   @map("unlocked_by_id")
  unlockedThroughDate DateTime @map("unlocked_through_date") @db.Date /// Lihat BR-22
  createdAt           DateTime @default(now()) @map("created_at")

  area       Area @relation(fields: [areaId], references: [id])
  unlockedBy User @relation(fields: [unlockedById], references: [id])

  @@index([areaId, createdAt])
  @@map("report_unlocks")
}

model ExternalPayee {
  id        String    @id @default(uuid())
  type      PayeeType
  name      String
  phone     String?
  createdAt DateTime  @default(now()) @map("created_at")
  updatedAt DateTime  @updatedAt @map("updated_at")

  payments PaymentRecord[]

  @@index([type, name])
  @@map("external_payees")
}

model PaymentRecord {
  id             String        @id @default(uuid())
  payeeId        String        @map("payee_id")
  status         PaymentStatus @default(UNPAID)
  amount         Decimal       @db.Decimal(14, 2)
  recordDate     DateTime      @map("record_date") @db.Date
  dueDate        DateTime?     @map("due_date") @db.Date
  proofStoredFileId String?    @unique @map("proof_stored_file_id")
  createdById    String        @map("created_by_id")
  createdAt      DateTime      @default(now()) @map("created_at")
  updatedAt      DateTime      @updatedAt @map("updated_at")

  payee     ExternalPayee @relation(fields: [payeeId], references: [id])
  createdBy User          @relation(fields: [createdById], references: [id])
  proofFile StoredFile?   @relation(fields: [proofStoredFileId], references: [id])

  @@index([payeeId, recordDate])
  @@index([status, dueDate])
  @@map("payment_records")
}

model Drawing {
  id           String           @id @default(uuid())
  projectId    String           @map("project_id")
  storedFileId String           @unique @map("stored_file_id")
  archivedAt   DateTime?        @map("archived_at")

  project    Project    @relation(fields: [projectId], references: [id])
  storedFile StoredFile @relation(fields: [storedFileId], references: [id])

  @@index([projectId, archivedAt])
  @@map("drawings")
}

model ProjectDocument {
  id         String             @id @default(uuid())
  projectId  String             @map("project_id")
  type       ProjectDocumentType
  storedFileId String           @unique @map("stored_file_id")

  project    Project    @relation(fields: [projectId], references: [id])
  storedFile StoredFile @relation(fields: [storedFileId], references: [id])

  @@index([projectId, type])
  @@map("project_documents")
}

model CommsEntry {
  id              String        @id @default(uuid())
  projectId       String        @map("project_id")
  direction       CommsDirection
  entryDate       DateTime      @map("entry_date") @db.Date
  subject         String
  note            String?
  attachmentStoredFileId String? @unique @map("attachment_stored_file_id")
  createdAt       DateTime      @default(now()) @map("created_at")
  updatedAt       DateTime      @updatedAt @map("updated_at")

  project    Project     @relation(fields: [projectId], references: [id])
  attachment StoredFile? @relation(fields: [attachmentStoredFileId], references: [id])

  @@index([projectId, entryDate])
  @@map("comms_entries")
}
```

## 5. Catatan Perubahan Schema untuk Siklus Tanpa Draft

Pengguna mengonfirmasi tidak ada catatan draft lama di database (23 November 2026). Migrasi untuk perilaku baru dapat mengganti enum `ReportStatus` menjadi hanya `SUBMITTED`, mengubah default `DailyReport.status` menjadi `SUBMITTED`, lalu menjadikan `submittedAt`, `signedByName`, dan `signedByTitle` wajib. Tidak perlu mengonversi atau menghapus baris draft lama. Proses migrasi tetap menggunakan Human Gate proyek.

`ReportUploadSession`, `ReportUploadSessionPhoto`, dan `DriveUploadSession` tetap menjadi data teknis untuk upload resumable dan cleanup; ketiganya bukan laporan draft dan memiliki masa kedaluwarsa teknis.

## 6. Addendum — Cutover Schema ke Google Drive (26 November 2026)

Addendum ini menggantikan seluruh kolom `storageKey`/`proofStorageKey`/`attachmentKey` pada rancangan sebelumnya. Pengguna mengonfirmasi belum ada file produksi yang perlu dipertahankan, sehingga tidak ada backfill binary atau pemetaan ID R2. Cutover database dilakukan satu kali setelah implementasi adapter Drive siap.

1. Tambahkan enum `StoragePurpose`, `StoredFileStatus`, `DriveUploadSessionStatus`, dan `StorageTargetType`, lalu tabel `stored_files` dan `drive_upload_sessions` seperti pada schema siap pakai.
2. Ganti `ReportUploadSessionPhoto.storageKey` dengan `storedFileId`; ganti referensi file pada `ReportPhoto`, `PaymentRecord`, `Drawing`, `ProjectDocument`, dan `CommsEntry` dengan FK unik `storedFileId` yang sesuai.
3. Hapus metadata file duplikat dari tabel domain. `StoredFile` menjadi sumber nama asli, MIME, ukuran, Drive file ID, folder ID, uploader, status, dan waktu upload terverifikasi.
4. Backend hanya menautkan `StoredFile.READY`. Status `DELETE_PENDING` menahan row metadata sampai operasi Drive berhasil; cleanup mengulangi operasi Drive yang gagal dan aman dijalankan lebih dari satu kali.
5. Karena tidak ada data binary lama, migrasi tidak menyalin objek R2. Kolom provider lama dapat dihapus; proses menjalankan migrasi Prisma tetap mengikuti Human Gate repository.

Migrasi langsung ini menghapus baris teknis `report_upload_session_photos`, `report_photos`, `drawings`, dan `project_documents` yang hanya mewakili file, serta mengosongkan daftar foto pada snapshot revisi lama. Catatan pembayaran dan Comms tetap ada; kolom bukti/lampirannya dikosongkan. Ini mengikuti konfirmasi pengguna bahwa belum ada file yang perlu dipertahankan.
