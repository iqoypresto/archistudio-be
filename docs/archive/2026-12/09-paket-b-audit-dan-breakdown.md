# Audit Foundation & Breakdown E2E Khusus Paket B (Office & Pembayaran Agent)

**Tanggal Audit:** 1 Desember 2026  
**Target Scope:** Paket E2E B (Office Laporan Harian Tunggal, Export PDF Satu Laporan, dan Pembayaran Agent Khusus Owner) + Audit Menyeluruh Foundation/Migrasi pada `develop`  
**Baseline Repo yang Diaudit:**
- Backend (`archistudio-backend`): branch `develop` @ `6b3ecdf` (`merge: gabungkan Paket A backend ke develop`)
- Frontend (`archistudio-frontend`): branch `develop` @ `b677ffe` (`merge: gabungkan Paket A frontend ke develop`)
- Database (via read-only `prisma migrate status` & `prisma migrate diff`): Supabase PostgreSQL `aws-0-ap-southeast-1.pooler.supabase.com:5432`

> [!CAUTION]
> **Status Kesiapan Paket B: BLOCKED (Belum Siap Mulai Coding Paralel)**  
> Sebelum implementasi Paket B dimulai, terdapat **kesalahan migrasi database yang serius** (sinkronisasi `_prisma_migrations` rusak terhadap struktur tabel aktual), **kegagalan build TypeScript di kedua repo** (`36 error` di BE dan `10 error` di FE), `prisma/seed.ts` yang rusak total, serta **skema Agent Paket B yang belum masuk ke `schema.prisma`**.

---

## 1. Audit Menyeluruh Foundation & Diagnosis Kesalahan Migrasi

### 1.1 Akar Masalah Migrasi Database (Bukti Langsung)

Hasil pemeriksaan read-only `npx prisma migrate status` dan `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma` mengungkap kontradiksi fatal antara catatan riwayat migrasi dan kondisi aktual database PostgreSQL:

| Migrasi | Status di `_prisma_migrations` | Kondisi Aktual di PostgreSQL | Diagnosis Root Cause |
| :--- | :--- | :--- | :--- |
| `20261201000000_package_a_storage_enum_additions` | **Applied** | **Ada di DB** (`SITE_MANAGER_REPORT_PHOTO`, `EXPENSE_PROOF`, `SITE_MANAGER_REPORT`, `EXPENSE`) | Berhasil diterapkan. Namun ditulis tanpa `IF NOT EXISTS`, sehingga tidak idempotent bila dijalankan ulang parsial. |
| `20261201000001_package_a_field_foundation` | **Tercatat Applied** (tidak muncul di list unapplied / failed) | **TIDAK ADA DI DB!** 0 dari 6 tabel (`site_manager_assignments`, `site_manager_reports`, `site_manager_report_photos`, `expenses`, `expense_revision_requests`, `expense_revisions`) dan 0 dari 3 enum (`SiteManagerReportType`, `RevisionRequestStatus`, `ExpenseCategory`) ada di Postgres. | **Kesalahan fatal:** Migrasi ini memiliki baris 23: `CREATE UNIQUE INDEX "uq_active_supervisor_assignment" ON "area_assignments"("supervisor_id") WHERE "end_date" IS NULL;`. Data seed lama menugaskan `client_supervisor2` ke **2 area aktif sekaligus** (`Area Finishing` & `Area Tertunggak`), sehingga migrasi gagal & rollback di Postgres, lalu statusnya kemungkinan besar ditandai selesai via `prisma migrate resolve --applied` tanpa tabelnya benar-benar terbuat. |
| `20261201000002_package_a_daily_report_revision_requests` | **Belum Diterapkan** | Tabel `daily_report_revision_requests` belum ada. | **Akan gagal saat dijalankan** (`ERROR: type "RevisionRequestStatus" does not exist`) karena enum tersebut seharusnya dibuat oleh `20261201000001`. |
| `20261201000003_package_a_area_site_manager_ownership` | **Belum Diterapkan** | Kolom `projects.site_manager_id` masih ada di DB. | Menghapus `projects.site_manager_id` **tanpa backfill** ke `site_manager_assignments`. Hanya aman bila database demo di-reset & di-seed ulang. |

### 1.2 Temuan Schema Drift, Anomali Migrasi, dan `seed.ts`

1. **Drift #1 — Tipe kolom `payment_idempotency_records.created_at`:**
   - Di [20261130100000_payment_idempotency/migration.sql](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/migrations/20261130100000_payment_idempotency/migration.sql#L6): `"created_at" TIMESTAMPTZ(3)`.
   - Di [schema.prisma](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/schema.prisma#L552): `createdAt DateTime @default(now()) @map("created_at")` (tanpa `@db.Timestamptz(3)`).
   - **Dampak:** `prisma migrate dev` selalu mendeteksi drift `ALTER COLUMN "created_at" SET DATA TYPE TIMESTAMP(3)`.
2. **Drift #2 — Tipe kolom `site_manager_assignments.created_at` & `updated_at`:**
   - Di [20261201000001_package_a_field_foundation/migration.sql](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/migrations/20261201000001_package_a_field_foundation/migration.sql#L12-L13): `TIMESTAMPTZ(3)`.
   - Di [schema.prisma](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/schema.prisma#L246-L247): tanpa `@db.Timestamptz(3)`.
3. **Drift #3 — Nama Index Melebihi Batas 63 Byte PostgreSQL:**
   - Di [20261201000001_package_a_field_foundation/migration.sql](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/migrations/20261201000001_package_a_field_foundation/migration.sql#L20): nama index `"site_manager_assignments_site_manager_id_start_date_end_date_idx"` panjangnya **64 karakter**.
   - PostgreSQL memotong identifier >63 byte menjadi `...end_date_id`, sementara Prisma menghasilkan `...end_dat_idx`. Ini memicu drift permanen di shadow DB. **Perbaikan:** beri `map: "idx_sm_assignments_manager_dates"` di `schema.prisma` dan migrasi.
4. **Anomali #4 — File Migrasi Lepas Diabaikan Prisma:**
   - [0001_partial_unique_active_assignment.sql](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/migrations/0001_partial_unique_active_assignment.sql) berada langsung di dalam `prisma/migrations/` (bukan folder `<timestamp>_<name>/migration.sql`), sehingga **diabaikan** oleh `prisma migrate deploy` dan shadow DB. Index `uq_active_area_assignment` wajib dimasukkan ke migrasi resmi (dengan `CREATE UNIQUE INDEX IF NOT EXISTS`).
5. **Kerusakan #5 — `prisma/seed.ts` Tidak Dapat Dikompilasi maupun Dijalankan:**
   - [seed.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/seed.ts#L156) & baris 167 masih mengirim `siteManagerId: managerId` ke `db.project.create(...)` padahal kolom itu sudah dihapus dari `schema.prisma`.
   - Baris 160 menugaskan `client_manager` (`SITE_MANAGER`) sebagai `supervisorId` di `AreaAssignment` Area B (melanggar aturan cardinality role baru).
   - Baris 161 & 170 menugaskan `client_supervisor2` ke 2 area aktif sekaligus (`endDate = null`), yang **langsung melanggar** partial unique index `uq_active_supervisor_assignment`.
   - Tidak ada satu pun row `SiteManagerAssignment` yang dibuat.
   - Data seed Agent di baris 187 & 194-199 masih memakai `PaymentRecord` model lama (belum ada kontrak, cicilan, bukti, dan catatan privat Owner).

### 1.3 Audit Infrastruktur Prisma `pg` Adapter & Koneksi DB

| Komponen | Kondisi Saat Ini | Evaluasi |
| :--- | :--- | :--- |
| Dependency BE | `@prisma/adapter-pg@^6.19.3`, `@prisma/client@^6.19.3`, `prisma@^6.19.3`, `pg@^8.23.1` ([package.json](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/package.json#L32-L43)) | **Sesuai.** Paket B tidak perlu menyentuh `package.json`/`package-lock.json` BE kecuali benar-benar ada dependency baru yang disepakati. |
| Singleton Adapter | [prisma-client.config.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/configs/prisma-client.config.ts#L11-L32) membuat satu `PrismaPg` + `PrismaClient` per proses + `onPoolError`/`onConnectionError`. | **Sudah benar.** Catatan verifikasi staging: opsi `ssl: { rejectUnauthorized: true }` di production perlu diuji terhadap sertifikat Supavisor Supabase agar tidak gagal handshake TLS. |
| Validasi Pool Env | [env.config.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/configs/env.config.ts#L18-L20): `PG_POOL_MAX` (default `1`, max `20`), `PG_POOL_IDLE_TIMEOUT_MS` (default `10000`), `PG_POOL_CONNECTION_TIMEOUT_MS` (default `5000`). | **Ada deviasi minor:** idle timeout default `10.000 ms` (rancangan Bagian 13 menyebut baseline awal `300.000 ms`). Aman untuk serverless, perlu dicatat saat benchmark long-running. |
| Graceful Shutdown | [server.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/server.ts#L10-L18) menutup HTTP server + `prisma.$disconnect()` pada `SIGTERM`/`SIGINT`. | **Sesuai.** |
| Telemetry Query | Belum ada instrumentasi pembeda waktu handler vs durasi Prisma query / request ID tracing. | **Belum ada** (perlu ditambahkan untuk verifikasi target Bagian 9 & 13). |

### 1.4 Kerusakan Build & Bug Integrasi di `develop` Pasca-Merge Paket A

**Backend (`npm run typecheck` — GAGAL: 36 error di 13 file):**
- **5 file produksi/seed (Blocker Mutlak):**
  1. [report.guard.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/report/report.guard.ts#L73-L77): `parseDateOnlyUtc` dipakai di 3 tempat tanpa di-import!
  2. [report-lock.service.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/report/report-lock.service.ts#L49): properti `overdueDates` tidak ada pada `SupervisorAreaTaskStatus`.
  3. [user.repository.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/user/user.repository.ts#L30): `_count.managedProjects` error karena relasi `Project.siteManager` dihapus. Harus diganti ke `siteManagerAssigns` aktif.
  4. [errors.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/utils/errors/errors.ts#L82): `StatusCodes.REQUEST_ENTITY_TOO_LARGE` tidak ada di `http-status-codes` (seharusnya `StatusCodes.REQUEST_TOO_LONG`, sama seperti baris 122 & 177).
  5. [seed.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/prisma/seed.ts#L156-L167): `siteManagerId` tidak lagi ada di `Project`.
- **8 file unit test rusak:** `dashboard-service.test.ts` (9 error), `report-archive-lifecycle.test.ts` (4), `report-revision.test.ts` (4), `site-manager-flow.test.ts` (4), `upload-and-lock.test.ts` (3), `report-unlock.test.ts` (2 — mengimpor service yang sudah dihapus), `date-helper.test.ts` (1), `pdf-export.test.ts` (1 — mock masih memakai `siteManagerId: null`).

**Frontend (`npm run typecheck` — GAGAL: 10 error di 8 file):**
- 7 error memakai `<Button asChild ...>` padahal komponen `Button` repo ini berbasis Base UI (tidak memiliki prop `asChild`): `office/site-manager-reports/[reportId]/page.tsx`, `SiteManagerHomeContent.tsx`, `SiteManagerObligationList.tsx` (3×), `SiteManagerReportForm.tsx`, `SiteManagerReportHistory.tsx`, `SupervisorReportList.tsx`.
- [ExpensePage.tsx](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/field/finance/ExpensePage.tsx#L53): tipe proyek field tidak cocok dengan `ProjectListItem[]`.
- `tests/dashboard-and-pdf.test.mts:9`: mengimpor `unlockAreaFormSchema` yang telah dihapus.

**Bug Keamanan/Integritas File Lintas Paket yang Ditemukan:**
- [stored-file.repository.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/upload/stored-file.repository.ts#L16-L19), [stored-file.service.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/upload/stored-file.service.ts#L25-L27), dan [upload-session.repository.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/upload/upload-session.repository.ts#L130-L137) belum memeriksa relasi `siteManagerReportPhoto` dan `expenseProof` pada `isLinked()` & `hasDomainReference()`. (Untuk Paket B, `agentPayment` **wajib** ikut ditambahkan di ketiga tempat ini + `claimExpiredBatch`!).
- [file.repository.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/upload/file.repository.ts#L8-L15) & [file.service.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/upload/file.service.ts#L146-L163): `assertReportRead` belum memeriksa `siteManagerAssignments`, sehingga Site Manager akan gagal memuat foto laporan harian Supervisor (`AREA_SCOPE_FORBIDDEN`).

### 1.5 Fondasi Paket B yang Belum Dikerjakan di `develop`

Sesuai pembagian di Rancangan E2E Bagian 3, dua hal fondasi Paket B ternyata **belum masuk** saat Paket A di-merge:
1. **Model database Paket B belum ada di `schema.prisma`:** Belum ada `AgentContract`, `AgentPayment`, `AgentPaymentIdempotencyRecord`, dan `AgentOwnerNote` (beserta relasi `StoredFile.agentPayment` dan `User.agentOwnerNotes`).
2. **Batas route Office vs Field belum dipisah:** [office-api.route.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/routes/office-api.route.ts#L31) masih me-mount `reportRouter` (campuran Field write + Office read) dan folder `src/features/office-report/**` belum dibuat.

---

## 2. Audit Kondisi Aplikasi Saat Ini Khusus Paket B (As-Is vs Target)

### 2.1 Daftar & Detail Tunggal Laporan Harian Office

| Aspek | Kondisi Saat Ini (Bukti Kode) | Target Rancangan Paket B | Gap & Risiko |
| :--- | :--- | :--- | :--- |
| **Isolasi Modul BE** | Office list/detail masih menumpang di `src/features/report/` (`report.route.ts`, `report-read.service.ts`, `report.repository.ts`), bercampur dengan command Field. | Pindahkan query baca & detail Office ke modul terisolasi `src/features/office-report/**`, dipasang pada `/office/reports` di `office-api.route.ts`. | Risiko konflik merge tinggi dengan fitur revisi/submit Field bila tetap di folder yang sama. |
| **Write-on-Read (Auto-Archive)** | [report-read.service.ts:18](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/report/report-read.service.ts#L18) menjalankan `await ReportArchiveService.process(scope)` pada **setiap GET list**, dan baris 42 menjalankannya lagi pada **GET detail** (bahkan re-query detail 2×!). | **0 operasi tulis** pada endpoint GET list maupun GET detail. Kolom `archivedAt` tetap disimpan di DB (tidak di-drop), tetapi tidak difilter dan tidak di-update saat baca. | Penyebab utama baseline Office list mencapai **21 query DB** dan tambahan lock/latency saat halaman dibuka. |
| **Query Tab Counts** | [report.repository.ts:97](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/report/report.repository.ts#L97) menjalankan `fetchOfficeReportTabCounts()` (full join `daily_reports` + `areas` + `projects`) pada setiap request Office. | Hapus total query `tabCounts` dan field `tabCounts` dari daftar tunggal Office. Hanya jalankan **2 query inti** secara paralel: `rows` + exact `count` dengan `where` identik. | Mengurangi 1 full-table/index aggregate global di setiap pergantian halaman/filter. |
| **Unbounded Detail Query** | [report.prisma.ts:51-54](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/report/report.prisma.ts#L51-L54) memuat **seluruh** `area.reports` (`reportDate`) pada `REPORT_DETAIL_INCLUDE` (sisa fitur lock). | Hapus `area.reports` dari detail query Office. Muat hanya 1 record + relasi `photos` (terurut `sortOrder`), `revisions` (terurut `revisionNo DESC`), dan `revisionRequests` terbuka (limit 1). | Pada area berumur 1+ tahun, query detail memuat ratusan/ribuan baris `reportDate` yang tidak pernah dipakai UI. |
| **Sorting & Pagination** | `DEFAULT_PAGE_SIZE = 10` ([pagination.constant.ts:2](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/constants/pagination.constant.ts#L2)); `orderBy` hanya 1 kolom tanpa tie-breaker ([report-read.service.ts:26](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/report/report-read.service.ts#L26)). | Default Office `pageSize = 20` (max `100`), sort allowlist (`reportDate`, `submittedAt`, `createdAt`) dengan tie-breaker deterministik `[{ [sortBy]: sortOrder }, { id: sortOrder }]`. | Tanpa tie-breaker `id`, baris dengan `reportDate` sama dapat meloncat antar-halaman pagination. |
| **Search & Index** | [report.guard.ts:80-94](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/report/report.guard.ts#L80-L94) melakukan `ILIKE '%term%'` pada 8 kolom (termasuk `progressText` & `noWorkReason` yang bertipe TEXT panjang). Indeks saat ini fokus pada `archivedAt`. | Validasi search max 100 char, escape wildcard, parameterized ORM. Tambahkan indeks kandidat `(report_date DESC, id DESC)`, `(area_id, report_date DESC, id DESC)`, `(supervisor_id, report_date DESC, id DESC)` + ukur `EXPLAIN (ANALYZE, BUFFERS)`. Evaluasi `pg_trgm` hanya pada kolom ber-use-case tinggi (`report_number`, `areas.name`, `projects.name`). | Sequential scan pada 100 ribu `daily_reports` bila search + sort tidak didukung index. |
| **UI Daftar Office & URL State** | [OfficeReportListContent.tsx](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/office/report/OfficeReportListContent.tsx#L53-L81) memisah tab "Laporan Aktif" & "Arsip Harian", memakai `archiveState: "active"`, `pageSize: 10`, menyimpan filter hanya di React `useState` (hilang saat refresh/back). [OfficeReportFilters.tsx:120-126](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/office/report/OfficeReportFilters.tsx#L120-L126) masih menampilkan filter `Semua / Tepat Waktu / Terlambat`. | Satu daftar historis terpadu. Hapus tab aktif/arsip, hitungan tab, teks perpindahan otomatis, dan segmented control `Semua/Tepat Waktu/Terlambat`. Filter tersisa: `search`, `projectId`, `areaId`, `dateFrom`, `dateTo`, `reportType`, `sort`. Sinkronkan seluruh state query ke URL searchParams. | Refresh/back saat ini mereset filter; `?view=archive` lama harus diarahkan/diabaikan aman ke daftar tunggal tanpa error. |
| **Empty State & Label Revisi** | [OfficeReportTable.tsx:69](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/office/report/OfficeReportTable.tsx#L69) hardcoded `"Direvisi Owner"` padahal Supervisor juga bisa merevisi (Paket A). Empty state belum membedakan "belum ada data sama sekali" vs "hasil filter kosong". | Bedakan empty state kosong total vs hasil filter kosong (dengan tombol Reset Filter). Tampilkan label revisi netral `"Direvisi"` + indikator `"Perlu Revisi"` bila ada open revision request. | Label `"Direvisi Owner"` menyesatkan ketika revisi diterapkan Supervisor. |
| **Kompatibilitas Legacy** | `GET /office/reports/archive` masih ada; [PeriodReportPreviewPanel.tsx:140](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/office/report/PeriodReportPreviewPanel.tsx#L140) mengirim `archiveState: "all"`; `/reports` redirect ke `/office/reports?view=...`. | `/office/reports?view=archive\|active` diabaikan aman (canonicalize ke `/office/reports` sambil mempertahankan filter lain). `GET /office/reports/archive` dapat di-deprecate (atau dialihkan ke handler list terpadu tanpa write) sampai semua consumer FE bersih. | Memastikan bookmark/tautan lama tidak rusak (HTTP 404/400). |

---

### 2.2 Export PDF Satu Laporan Harian

| Aspek | Kondisi Saat Ini (Bukti Kode) | Target Rancangan Paket B | Gap & Risiko |
| :--- | :--- | :--- | :--- |
| **Endpoint Single Report PDF** | [pdf-export.route.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/pdf-export/pdf-export.route.ts#L13-L16) hanya menyediakan `daily-report-pdf` (per project+date seluruh area wajib lapor), `monthly-report-pdf`, `monthly-report-summary`, dan `daily-report-range-pdf`. **Belum ada export per `reportId`.** | Tambahkan endpoint khusus Office `GET /office/reports/:id/pdf` (atau mount di `officeReportRouter` yang memanggil `SingleReportPdfService`). Cek role `OWNER`/`ADMIN` & eksistensi/scope `reportId` sebelum unduh foto/render. | Endpoint harian per proyek/tanggal tetap fungsi terpisah — **jangan digabung**. |
| **Write-on-GET di PDF Existing** | [pdf-export.service.ts:49](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/pdf-export/pdf-export.service.ts#L49) & [pdf-export-period.service.ts:40,52,63](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/pdf-export/pdf-export-period.service.ts#L40-L63) masih memanggil `ReportArchiveService.process(...)`. | Hapus seluruh panggilan `ReportArchiveService.process(...)` dari jalur baca/export PDF. | GET export tidak boleh memutasi tabel `daily_reports`. |
| **Keamanan & Batas Resource** | [pdf-photo.helper.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/pdf-export/pdf-photo.helper.ts#L6-L49) sudah memiliki `MAX_PDF_PHOTO_BYTES = 25MB`, `MAX_PHOTO_PIXELS = 16MP`, dan concurrency unduh 3. Header `Cache-Control: private, no-store` sudah ada di `pdf-export.controller.ts`. | Reuse `assertPdfPhotoBudget` & `mapPdfPhotos`, tambah timeout terukur (mis. `AbortSignal.timeout` / batas waktu render), sanitasi `Content-Disposition` filename dari `reportNumber` (`LH-PROJ-A-20261201.pdf` — ganti `/` dengan `-` dan strip karakter non-safe), dan lindungi dengan `RateLimitMiddleware.pdfExport`. | `reportNumber` mengandung `/` (`LH/PROJ/A/20261201`) yang wajib disanitasi agar tidak memecah header `Content-Disposition` atau nama file OS. |
| **UI Detail Laporan** | [ReportDetailContent.tsx](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/office/report/ReportDetailContent.tsx#L46-L71) hanya punya tombol `Kembali ke Daftar` dan `Revisi Laporan`. | Tambah tombol `Export PDF` sejajar dengan aksi di header detail Office (tersedia untuk `OWNER` & `ADMIN`), dengan state loading, toast/banner error yang bisa di-retry, dan opsi pratinjau/unduh konsisten dengan pola `pdf-export.api.ts`. | Admin yang tidak memiliki tombol `Revisi Laporan` tetap harus bisa melihat tombol `Export PDF`. |

---

### 2.3 Pembayaran Agent (Khusus Owner) & Isolasi Freelance

| Aspek | Kondisi Saat Ini (Bukti Kode) | Target Rancangan Paket B | Gap & Risiko |
| :--- | :--- | :--- | :--- |
| **Pemisahan Domain Agent vs Freelance** | [payment.service.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/payment/payment.service.ts) dan [PaymentWorkspaceContent.tsx](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/office/payment/PaymentWorkspaceContent.tsx) memakai tabel, endpoint (`/office/payments/**`), dan UI yang sama untuk `FREELANCE` dan `AGENT`. | **Isolasi total:** `FREELANCE` tetap tidak berubah (`/office/payments/**` + `PaymentWorkspaceContent`). `AGENT` menggunakan modul khusus BE `src/features/agent-payment/**` (`/office/hr/agents/**`) dan workspace FE `src/components/office/agent-payment/**`. | Mengubah tabel/endpoint lama berisiko merusak alur `FREELANCE` yang memakai `PAID`/`UNPAID` manual & `dueDate`. |
| **Model Kontrak & Cicilan** | Tidak ada tabel kontrak. `PaymentRecord` menyimpan status manual `PAID`/`UNPAID`, `dueDate`, `amount Decimal(14,2)`, `phone` opsional, `proof` opsional. | Satu Agent memiliki tepat 1 `AgentContract` (`contractAmount BIGINT > 0`, `phone` wajib dan mempertahankan leading zero). Pembayaran dicatat bertahap pada `AgentPayment` (`amount BIGINT > 0`, `paidAt DATE`, `proofStoredFileId` **wajib**). `totalPaid`, `remaining`, dan `status` (`UNPAID` / `PARTIALLY_PAID` / `PAID`) **dihitung 100% di server**. | Status manual saat ini memungkinkan inkonsistensi saldo dan tidak mendukung cicilan terhadap nilai kontrak. |
| **Integritas Transaksi & Concurrency** | `createRecordIdempotently` menyimpan `PaymentIdempotencyRecord`, tetapi **tidak ada lock row** maupun pengecekan batas kontrak. | Gunakan transaksi PostgreSQL dengan `SELECT ... FOR UPDATE` pada row `agent_contracts`, hitung `SUM(amount)` dari `agent_payments` berstatus `ACTIVE`, tolak jika `totalPaid + amount > contractAmount` (`CONTRACT_AMOUNT_EXCEEDED`), lalu insert `agent_payments` + `agent_payment_idempotency_records` secara atomik. | Tanpa row-level lock, 2 request bersamaan dapat menyebabkan total bayar melebihi nilai kontrak (overpayment). |
| **Skala Query & Ringkasan** | [payment.helper.ts:18-34](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/features/payment/payment.helper.ts#L18-L34) menarik seluruh `payments` semua payee tanpa limit. [PaymentWorkspaceContent.tsx:37-64](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-frontend/src/components/office/payment/PaymentWorkspaceContent.tsx#L37-L64) memanggil `getPeople` **2×** lalu menjumlah di browser. | Paginate daftar Agent (`pageSize` default 20, max 100) + pagination riwayat pembayaran per Agent (`pageSize` default 20, max 100). Ringkasan kartu global & per-Agent dihitung dengan **SQL Aggregate (`SUM`, `COUNT`, `GROUP BY`)** di backend. | Memenuhi target **≤ 3 SQL statements** dan mencegah ledakan payload JSON. |
| **Presisi Rupiah Besar** | `Number(Decimal)` di `toMoneyNumber` kehilangan presisi di atas `2^53 - 1` dan memakai desimal. | Simpan `BIGINT` rupiah di PostgreSQL; kirim di JSON API sebagai **string integer** (`"150000000"`). | Konsisten dengan domain `Expense.amount` (Paket A) dan Rancangan Bagian 5.4 & 6. |
| **Catatan Pribadi Owner** | Belum ada model, endpoint, maupun UI. | Tabel `AgentOwnerNote` (`ownerId`, `payeeId`, `content`). CRUD dasar tanpa approval/audit kompleks; **setiap query wajib memfilter `ownerId = actor.id`** (bukan sekadar cek role `OWNER`). Tidak terhubung ke perhitungan saldo. | Mencegah kebocoran catatan antar akun Owner (anti-IDOR). |
| **Koreksi / Void Pembayaran** | `updateRecord` langsung menimpa nilai tanpa audit trail. | **Dilarang hard-delete pembayaran valid.** Sediakan aksi `VOID` (status `ACTIVE → VOIDED`, `voidReason` wajib, `voidedAt`, `voidedById`) yang mengunci kontrak, menandai row void, dan otomatis menghitung ulang `totalPaid`/`remaining`/`status` kontrak (dan menyimpan bukti lama untuk jejak audit). | Menjaga integritas finansial dan auditabilitas. |
| **Otorisasi Bukti & Cleanup** | `UploadService` & `FileService` hanya mengenali `paymentRecord` (`PaymentRecord`), belum `agentPayment`. | Daftarkan relasi `StoredFile.agentPayment` di `StoredFileRepository`, `StoredFileService.isLinked`, `UploadSessionRepository.hasDomainReference`, `UploadSessionRepository.claimExpiredBatch`, `FileRepository.findById`, dan `FileService.assertCanRead` (khusus `OWNER`). | Tanpa ini, cleanup job bisa menghapus file bukti Agent yang valid dan `GET /files/:id/content` akan mengembalikan `404`! |

---

## 3. Rancangan Teknis & Kontrak Final Paket B

### 3.1 Skema Database Baru Paket B (`schema.prisma` + Migrasi)

Keputusan arsitektur: `ExternalPayee` tetap menyimpan identitas dasar Agent (`type = PayeeType.AGENT`) agar kompatibel dengan `UploadService` (`StoragePurpose.PAYMENT_PROOF`, `StorageTargetType.PAYEE`) dan menghindari duplikasi target upload, sementara seluruh kontrak, cicilan, idempotency, dan catatan Owner dipisahkan ke tabel spesifik Agent sehingga `PaymentRecord` milik `FREELANCE` tetap 100% terisolasi.

```prisma
enum AgentPaymentEntryStatus {
  ACTIVE
  VOIDED
}

model AgentContract {
  id             String         @id @default(uuid())
  payeeId        String         @unique @map("payee_id")
  contractAmount BigInt         @map("contract_amount")
  createdById    String         @map("created_by_id")
  createdAt      DateTime       @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt      DateTime       @updatedAt @map("updated_at") @db.Timestamptz(3)

  payee     ExternalPayee  @relation(fields: [payeeId], references: [id])
  createdBy User           @relation("AgentContractCreator", fields: [createdById], references: [id])
  payments  AgentPayment[]

  @@map("agent_contracts")
}

model AgentPayment {
  id                String                  @id @default(uuid())
  contractId        String                  @map("contract_id")
  amount            BigInt
  paidAt            DateTime                @map("paid_at") @db.Date
  note              String?                 @db.VarChar(500)
  proofStoredFileId String                  @unique @map("proof_stored_file_id")
  status            AgentPaymentEntryStatus @default(ACTIVE)
  voidReason        String?                 @map("void_reason") @db.VarChar(500)
  voidedAt          DateTime?               @map("voided_at") @db.Timestamptz(3)
  voidedById        String?                 @map("voided_by_id")
  createdById       String                  @map("created_by_id")
  createdAt         DateTime                @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt         DateTime                @updatedAt @map("updated_at") @db.Timestamptz(3)

  contract          AgentContract                  @relation(fields: [contractId], references: [id])
  proofFile         StoredFile                     @relation(fields: [proofStoredFileId], references: [id])
  createdBy         User                           @relation("AgentPaymentCreator", fields: [createdById], references: [id])
  voidedBy          User?                          @relation("AgentPaymentVoider", fields: [voidedById], references: [id])
  idempotencyRecord AgentPaymentIdempotencyRecord?

  @@index([contractId, paidAt(sort: Desc), id(sort: Desc)])
  @@map("agent_payments")
}

model AgentPaymentIdempotencyRecord {
  actorId        String   @map("actor_id")
  idempotencyKey String   @map("idempotency_key") @db.VarChar(128)
  requestHash    String   @map("request_hash") @db.Char(64)
  agentPaymentId String   @unique @map("agent_payment_id")
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  actor        User         @relation(fields: [actorId], references: [id])
  agentPayment AgentPayment @relation(fields: [agentPaymentId], references: [id])

  @@id([actorId, idempotencyKey])
  @@index([createdAt])
  @@map("agent_payment_idempotency_records")
}

model AgentOwnerNote {
  id        String   @id @default(uuid())
  payeeId   String   @map("payee_id")
  ownerId   String   @map("owner_id")
  content   String   @db.VarChar(2000)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(3)
  updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(3)

  payee ExternalPayee @relation(fields: [payeeId], references: [id])
  owner User          @relation("AgentOwnerNotes", fields: [ownerId], references: [id])

  @@index([ownerId, payeeId, createdAt(sort: Desc)])
  @@map("agent_owner_notes")
}
```

**Constraint SQL tambahan pada file migrasi Paket B:**
- `ALTER TABLE "agent_contracts" ADD CONSTRAINT "agent_contracts_amount_positive_check" CHECK ("contract_amount" > 0);`
- `ALTER TABLE "agent_payments" ADD CONSTRAINT "agent_payments_amount_positive_check" CHECK ("amount" > 0);`
- `ALTER TABLE "agent_payments" ADD CONSTRAINT "agent_payments_void_consistency_check" CHECK (("status" = 'ACTIVE' AND "voided_at" IS NULL AND "void_reason" IS NULL) OR ("status" = 'VOIDED' AND "voided_at" IS NOT NULL AND "void_reason" IS NOT NULL));`
- Partial index pembayaran aktif: `CREATE INDEX "idx_agent_payments_active_contract" ON "agent_payments"("contract_id", "paid_at" DESC, "id" DESC) WHERE "status" = 'ACTIVE';`
- Indeks kandidat `daily_reports` (diterapkan & diverifikasi via `EXPLAIN (ANALYZE, BUFFERS)`):
  - `CREATE INDEX "idx_daily_reports_date_id_desc" ON "daily_reports"("report_date" DESC, "id" DESC);`
  - `CREATE INDEX "idx_daily_reports_area_date_id_desc" ON "daily_reports"("area_id", "report_date" DESC, "id" DESC);`
  - `CREATE INDEX "idx_daily_reports_supervisor_date_id_desc" ON "daily_reports"("supervisor_id", "report_date" DESC, "id" DESC);`

### 3.2 Alur Transaksi Cicilan Agent (Row Lock + Idempotency)

```mermaid
sequenceDiagram
    participant FE as Frontend Owner
    participant API as AgentPaymentService
    participant DB as PostgreSQL (Transaction)

    FE->>API: POST /office/hr/agents/:agentId/payments (Header: Idempotency-Key)
    API->>API: Validasi Zod + SHA-256 requestHash + Role OWNER
    API->>DB: Cek agent_payment_idempotency_records (actorId, key)
    alt Key sudah ada
        API->>API: Bandingkan requestHash
        Note over API: Sama -> kembalikan hasil lama; Beda -> 409 IDEMPOTENCY_KEY_REUSED
    end
    API->>API: StoredFileService.assertAttachable (PAYMENT_PROOF, PAYEE, READY, uploader=OWNER)
    API->>DB: BEGIN TRANSACTION
    API->>DB: SELECT id, contract_amount FROM agent_contracts WHERE payee_id = :agentId FOR UPDATE
    API->>DB: SELECT COALESCE(SUM(amount), 0) FROM agent_payments WHERE contract_id = :cId AND status = 'ACTIVE'
    alt totalPaid + amount > contractAmount
        API->>DB: ROLLBACK
        API-->>FE: 409 CONTRACT_AMOUNT_EXCEEDED
    else Valid
        API->>DB: INSERT INTO agent_payments (...)
        API->>DB: INSERT INTO agent_payment_idempotency_records (...)
        API->>DB: COMMIT
        API-->>FE: 201 Created (payment + recalculated contract summary)
    end
```

### 3.3 Kontrak API Paket B

Semua endpoint berpaginasi mengembalikan `{ data: [...], meta: { page, pageSize, totalItems, totalPages } }`. Nominal rupiah bertipe `BigInt` dikirim sebagai **string integer** (`"25000000"`). Tanggal bisnis menggunakan format ISO date-only `YYYY-MM-DD`.

| Domain | Method & Endpoint | Role Guard | Parameter / Payload Utama | Response & Perilaku Khusus |
| :--- | :--- | :--- | :--- | :--- |
| **Office Report List** | `GET /api/v1/office/reports` | `OWNER`, `ADMIN` | `page=1`, `pageSize=20` (max 100), `search` (max 100), `projectId`, `areaId`, `dateFrom`, `dateTo`, `reportType`, `sortBy` (`reportDate\|submittedAt\|createdAt`), `sortOrder` (`desc\|asc`) | Daftar tunggal seluruh riwayat (termasuk data lama ber-`archivedAt`). **0 write-on-read**, tanpa `tabCounts`. Query `archiveState` / `view` legacy diabaikan aman. |
| **Office Report Detail** | `GET /api/v1/office/reports/:id` | `OWNER`, `ADMIN` | `params.id` (UUID) | Detail 1 laporan + `photos`, `revisions`, `revisionRequests` terbuka (limit 1). Tanpa `area.reports` unbounded & tanpa write-on-read. |
| **Office Report Legacy** | `GET /api/v1/office/reports/archive` | `OWNER`, `ADMIN` | Sama dengan list | Deprecated compatibility wrapper (delegasi ke list terpadu tanpa write-on-read, disertai header `Deprecation: true`). |
| **Single Report PDF** | `GET /api/v1/office/reports/:id/pdf` | `OWNER`, `ADMIN` | `params.id` (UUID) | Stream/Buffer `application/pdf`, `Cache-Control: private, no-store`, `Content-Disposition: attachment; filename="<sanitized-reportNumber>.pdf"`, dilindungi `RateLimitMiddleware.pdfExport` & photo budget 25MB/16MP. |
| **Agent List + Summary** | `GET /api/v1/office/hr/agents` | `OWNER` only | `page=1`, `pageSize=20` (max 100), `search` (nama/HP, max 100), `status` (`UNPAID\|PARTIALLY_PAID\|PAID`), `sortBy` (`name\|createdAt\|remaining`), `sortOrder` | `{ data: AgentListItem[], meta, summary: { totalAgents, totalContractAmount, totalPaidAmount, totalRemainingAmount, unpaidCount, partiallyPaidCount, paidCount } }` — **dihitung via SQL aggregate**. |
| **Create Agent + Contract** | `POST /api/v1/office/hr/agents` | `OWNER` only | `{ name, phone, contractAmount }` (`phone` wajib string mempertahankan nol awal; `contractAmount` integer rupiah positif string/number) | `201 Created`. Membuat `ExternalPayee(AGENT)` + `AgentContract` dalam 1 transaksi. `status = "UNPAID"`, `totalPaid = "0"`, `remaining = contractAmount`. |
| **Agent Detail** | `GET /api/v1/office/hr/agents/:agentId` | `OWNER` only | `params.agentId` (UUID) | Profil Agent, nilai kontrak, `totalPaid`, `remaining`, `contractStatus`, jumlah transaksi aktif. |
| **Update Agent Profile/Contract** | `PATCH /api/v1/office/hr/agents/:agentId` | `OWNER` only | `{ name?, phone?, contractAmount? }` | Row-lock kontrak; jika `contractAmount` diperkecil di bawah `totalPaid` aktif -> tolak `409 CONTRACT_BELOW_TOTAL_PAID`. |
| **Agent Payment History** | `GET /api/v1/office/hr/agents/:agentId/payments` | `OWNER` only | `page=1`, `pageSize=20` (max 100), `includeVoided=false\|true` | Paginated `AgentPaymentItem[]` (beserta `proofContentPath: /files/:id/content`), diurutkan `paidAt DESC, id DESC`. |
| **Create Agent Installment** | `POST /api/v1/office/hr/agents/:agentId/payments` | `OWNER` only | Header `Idempotency-Key` (UUID); Body `{ amount, paidAt, proof: { storedFileId }, note? }` | `proof` **wajib**. Row-lock kontrak + anti-overpay + idempotency + hitung ulang summary server-side. |
| **Void Agent Installment** | `POST /api/v1/office/hr/agents/:agentId/payments/:paymentId/void` | `OWNER` only | `{ reason }` (3–500 karakter) | Row-lock kontrak; ubah status `ACTIVE → VOIDED`, hitung ulang `totalPaid`/`remaining`/`status`. Tidak menghapus row maupun bukti audit. |
| **Owner Notes CRUD** | `GET/POST /api/v1/office/hr/agents/:agentId/notes`; `PATCH/DELETE /api/v1/office/hr/agents/:agentId/notes/:noteId` | `OWNER` only | `GET`: `page`, `pageSize`; `POST/PATCH`: `{ content }` (1–2000 char) | **Setiap query memfilter `ownerId = req.user.id` AND `payeeId = agentId`**. Tidak pernah menyentuh `AgentContract` atau `AgentPayment`. |

**Penambahan Katalog Error di [errors.ts](file:///Users/uildanila/Documents/IQOY/Freelance%20Project%20Web/ArchiStudio-Workflow/archistudio-backend/src/utils/errors/errors.ts):**
- `CONTRACT_AMOUNT_EXCEEDED` (`409 Conflict`): Nominal pembayaran melebihi sisa nilai kontrak Agent.
- `CONTRACT_BELOW_TOTAL_PAID` (`409 Conflict`): Nilai kontrak baru tidak boleh lebih kecil dari total yang sudah dibayarkan.
- `AGENT_PAYMENT_ALREADY_VOIDED` (`409 Conflict`): Transaksi pembayaran ini sudah dibatalkan sebelumnya.
- `AGENT_PROOF_REQUIRED` (`400 Bad Request`): Bukti transfer wajib dilampirkan untuk pembayaran Agent.
- `AGENT_PHONE_REQUIRED` (`400 Bad Request`): Nomor HP Agent wajib diisi.

### 3.4 Query Budget & Matriks Keamanan Paket B

| Endpoint | Target Statement DB Inti | Validasi Anti-IDOR & Isolasi |
| :--- | :---: | :--- |
| `GET /office/reports` | **2** (`findMany` + `count`) | Hanya `OWNER`/`ADMIN`; soft-deleted project/area difilter di `where`; tidak ada `UPDATE`. |
| `GET /office/reports/:id` | **1–2** (`findFirst` detail) | Hanya `OWNER`/`ADMIN`; cek `area.deletedAt: null` & `project.deletedAt: null`. |
| `GET /office/reports/:id/pdf` | **1** (`findFirst` detail+photos) | Hanya `OWNER`/`ADMIN`; verifikasi eksistensi & budget foto sebelum stream dari Drive. |
| `GET /office/hr/agents` | **3** (paged agents + total count + global summary SQL aggregate) | Hanya `OWNER` (tolak `ADMIN`, `SITE_MANAGER`, `SUPERVISOR` dengan `403`). |
| `GET /office/hr/agents/:id/payments` | **2–3** (verify agent+contract + paged payments + count) | Hanya `OWNER`; validasi `payee.type === AGENT`. |
| `GET /files/:id/content` (bukti Agent) | **1** (`FileRepository.findById`) | `file.agentPayment` hanya diizinkan untuk `Role.OWNER`; role lain mendapat `403`. |
| `*/hr/agents/:id/notes*` | **1–2** (scoped by `ownerId` + `payeeId`) | Owner A tidak dapat membaca, mengubah, atau menghapus catatan milik Owner B (`404`). |

---

## 4. Breakdown Task Implementasi Vertikal Paket B

### Stage 0 — Prerequisite & Pemulihan Foundation (WAJIB Selesai Sebelum Paralel Paket B)

| Task ID | Ruang Lingkup | File / Area Target | Kriteria Selesai |
| :--- | :--- | :--- | :--- |
| `TASK-B00a` | **Perbaikan Error TypeScript & Integritas File Foundation (BE + FE)** | BE: `report.guard.ts`, `report-lock.service.ts`, `user.repository.ts`, `errors.ts`, `stored-file.repository.ts`, `stored-file.service.ts`, `upload-session.repository.ts`, `file.repository.ts`, `file.service.ts`, 8 test BE. FE: 7 komponen `<Button asChild>`, `ExpensePage.tsx`, `dashboard-and-pdf.test.mts`. | `npm run typecheck`, `npm run lint`, dan `npm test` **hijau 100%** di BE dan FE. |
| `TASK-B00b` | **Perbaikan Schema Drift & Reset Migrasi DB Demo** | `schema.prisma` (tambah `@db.Timestamptz(3)` pada `payment_idempotency_records` & `site_manager_assignments`, pendekkan nama index via `map`), masukkan `0001_partial_unique_active_assignment.sql` ke migrasi resmi, tambah model Paket B (`AgentContract`, `AgentPayment`, `AgentPaymentIdempotencyRecord`, `AgentOwnerNote`, `StoredFile.agentPayment`), lalu reset & deploy migrasi di DB demo (**Human Gate**). | `npx prisma migrate status` = up-to-date, `npx prisma migrate diff` = kosong (0 drift), semua tabel Paket A + B ada di PostgreSQL. |
| `TASK-B00c` | **Perbaikan `prisma/seed.ts` (Paket A + Fixture Paket B)** | `archistudio-backend/prisma/seed.ts` | Hapus `siteManagerId` di project, 1 Supervisor aktif = max 1 Area, isi `SiteManagerAssignment`, tambah 3 Agent uji (`Belum Dibayar`, `Sebagian Dibayar`, `Lunas`) + transaksi cicilan + bukti fixture + catatan Owner. |

> [!IMPORTANT]
> **Perintah Pemulihan Migrasi DB Demo (Human Gate — Dijalankan Manusia Setelah Konfirmasi & Perbaikan File Migrasi):**
> Pastikan `.env` mengarah ke database **demo/development** (bukan data produksi!).
> ```bash
> cd archistudio-backend
> # 1. Pastikan status & diff sebelum reset
> npx prisma migrate status
> # 2. Reset database demo dan terapkan ulang seluruh migrasi dari nol secara bersih
> npx prisma migrate reset --skip-seed
> # 3. Verifikasi nol drift antara DB dan schema.prisma
> npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma
> # 4. Generate Prisma Client & jalankan seed demo baru
> npx prisma generate
> CLIENT_DEMO_PASSWORD="<password-demo>" npm run prisma:seed
> ```

---

### Track B1 — Office Unified Daily Reports & Optimasi Query (E2E-11)

| Task ID | Layer | Deskripsi Pekerjaan | File Target | Traceability |
| :--- | :--- | :--- | :--- | :--- |
| `TASK-B01` | BE | Buat modul terisolasi `src/features/office-report/` (`route`, `controller`, `service`, `repository`, `validation`, `helper`, `prisma`, `type`). Implementasikan `GET /` (unified list tanpa `ReportArchiveService.process` dan tanpa `tabCounts`, tie-breaker `id DESC`, default `pageSize=20`, max `100`, validasi search max 100 char + `dateFrom <= dateTo`), `GET /:id` (detail ringan tanpa `area.reports`), dan `GET /archive` (deprecated alias baca saja). | `be/src/features/office-report/**`, `be/src/routes/office-api.route.ts` | E2E-11, F-05, Bagian 5.1–5.2 |
| `TASK-B02` | BE / DB | Tambahkan migrasi indeks kandidat `daily_reports` (`(report_date DESC, id DESC)`, `(area_id, report_date DESC, id DESC)`, `(supervisor_id, report_date DESC, id DESC)`). Ukur query plan dengan `EXPLAIN (ANALYZE, BUFFERS)` sebelum & sesudah; evaluasi kebutuhan `pg_trgm` hanya jika search melebihi target. | `be/prisma/migrations/*`, `be/prisma/schema.prisma` | Bagian 5.2, 8, 9 |
| `TASK-B03` | FE | Refactor `OfficeReportListContent`, `OfficeReportFilters`, dan `OfficeReportTable`: hapus tab Aktif/Arsip, hapus `tabCounts`, hapus teks auto-archive, hapus segmented control `Semua/Tepat Waktu/Terlambat`, ubah default `pageSize=20`, perbaiki label `"Direvisi"` + badge `"Perlu Revisi"`, dan pisahkan empty state kosong total vs hasil filter kosong. | `fe/src/components/office/report/OfficeReportListContent.tsx`, `OfficeReportFilters.tsx`, `OfficeReportTable.tsx` | E2E-11, Bagian 5.1 |
| `TASK-B04` | FE | Sinkronkan seluruh state query (`page`, `pageSize`, `search`, `projectId`, `areaId`, `dateFrom`, `dateTo`, `reportType`, `sortBy`, `sortOrder`) ke URL searchParams dengan debounce search 300ms + `AbortSignal`. Tangani URL legacy `/office/reports?view=archive\|active` & `/reports?view=archive` agar diarahkan/diabaikan aman ke daftar tunggal. | `fe/src/app/(office)/office/reports/page.tsx`, `fe/src/app/(office)/reports/page.tsx`, `fe/src/hooks/report.hooks.ts`, `fe/src/lib/api/report.api.ts`, `fe/src/types/api/report.types.ts` | E2E-11, Bagian 5.1, 8 |
| `TASK-B05` | FE / BE | Audit dan bersihkan komponen/hook arsip laporan harian yang tidak lagi dipakai (`ArchivedReportList.tsx`, `ArchivedReportFilters.tsx`, `report-archive.hooks.ts`, `report-archive.ts`) setelah dipastikan tidak ada consumer tersisa (`PeriodReportPreviewPanel` disesuaikan agar tidak mengirim `archiveState`). | `fe/src/components/office/report/**`, `fe/src/hooks/report-archive.hooks.ts` | Bagian 5.1 |

---

### Track B2 — Export PDF Satu Laporan Harian (E2E-12)

| Task ID | Layer | Deskripsi Pekerjaan | File Target | Traceability |
| :--- | :--- | :--- | :--- | :--- |
| `TASK-B06` | BE | Implementasikan `SingleReportPdfService` + template single report PDF (`single-report-pdf.service.ts`, `single-report-pdf.template.ts`) yang memuat nomor laporan, Project/Area, tanggal & waktu kirim, Supervisor, tipe/status relevan (`Terlambat`, `Direvisi`), seluruh narasi, paraf, foto + caption. Terapkan scope check `OWNER`/`ADMIN`, sanitasi filename dari `reportNumber`, `Cache-Control: private, no-store`, photo budget 25MB/16MP, dan timeout render. Mount di `GET /office/reports/:id/pdf` dengan `RateLimitMiddleware.pdfExport`. | `be/src/features/pdf-export/single-report-pdf.service.ts`, `single-report-pdf.template.ts`, `be/src/features/office-report/office-report.route.ts`, `office-report.controller.ts` | E2E-12, Bagian 5.3 |
| `TASK-B07` | BE | Hapus seluruh pemanggilan `ReportArchiveService.process(...)` dari `pdf-export.service.ts` dan `pdf-export-period.service.ts` agar semua endpoint export PDF 100% bebas side-effect tulis. | `be/src/features/pdf-export/pdf-export.service.ts`, `pdf-export-period.service.ts` | Bagian 5.1, 5.3, 8 |
| `TASK-B08` | FE | Tambahkan method `fetchSingleReportPdf` / `downloadSingleReportPdf` di `pdf-export.api.ts` dan komponen `SingleReportPdfButton.tsx` pada header `ReportDetailContent.tsx` (sejajar aksi yang ada, tampil untuk `OWNER` & `ADMIN`, loading state, error handling + tombol coba ulang, tanpa menggabungkan dengan `ReportPdfExportControl` harian). | `fe/src/lib/api/pdf-export.api.ts`, `fe/src/components/office/report/SingleReportPdfButton.tsx`, `ReportDetailContent.tsx` | E2E-12, Bagian 5.3 |

---

### Track B3 — Pembayaran Agent Khusus Owner (E2E-13, E2E-14, E2E-15)

| Task ID | Layer | Deskripsi Pekerjaan | File Target | Traceability |
| :--- | :--- | :--- | :--- | :--- |
| `TASK-B09` | BE | Integrasikan `StoredFile.agentPayment` ke pipeline upload & download: `StoredFileRepository`, `StoredFileService.isLinked`, `UploadSessionRepository.hasDomainReference` & `claimExpiredBatch`, `FileRepository.findById`, `FileService.assertCanRead` (`Role.OWNER`), dan validasi `UploadRepository.payeeExists` agar file bukti Agent terverifikasi `READY`, MIME aktual (`image/jpeg`, `image/png`), ≤ 2MB, target `PAYEE`, dan uploader = `OWNER`. | `be/src/features/upload/stored-file.repository.ts`, `stored-file.service.ts`, `upload-session.repository.ts`, `file.repository.ts`, `file.service.ts` | F-08, E2E-14, Bagian 5.4 |
| `TASK-B10` | BE | Buat modul baru `src/features/agent-payment/` untuk CRUD Profil & Kontrak Agent (`GET /`, `POST /`, `GET /:agentId`, `PATCH /:agentId`): validasi `name`, `phone` wajib (regex menjaga nol awal), `contractAmount` integer rupiah positif (`BigInt`), pagination server-side (`pageSize=20`, max `100`), search nama/HP server-side, dan SQL aggregate ringkasan global & per-Agent (`totalPaid`, `remaining`, `status` terhitung server). | `be/src/features/agent-payment/**`, `be/src/routes/office-api.route.ts` | E2E-13, F-06, Bagian 5.4 |
| `TASK-B11` | BE | Implementasikan endpoint transaksi cicilan Agent (`GET /:agentId/payments`, `POST /:agentId/payments`, `POST /:agentId/payments/:paymentId/void`): row-level lock `SELECT ... FOR UPDATE` pada `agent_contracts`, cek anti-overpay, `proof` wajib + `StoredFileService.assertAttachable`, `Idempotency-Key` + SHA-256 hash, dan void beralasan tanpa hard-delete. | `be/src/features/agent-payment/agent-payment-tx.service.ts`, `agent-payment-tx.repository.ts` | E2E-14, Bagian 5.4, 7 |
| `TASK-B12` | BE | Implementasikan CRUD Catatan Pribadi Owner (`GET/POST /:agentId/notes`, `PATCH/DELETE /:agentId/notes/:noteId`) dengan scoping wajib `WHERE owner_id = actor.id AND payee_id = agentId`. Pastikan tidak ada mutasi saldo/kontrak. | `be/src/features/agent-payment/agent-owner-note.service.ts`, `agent-owner-note.repository.ts` | E2E-15, Bagian 5.4, 6 |
| `TASK-B13` | BE | Pastikan modul Freelance (`/office/payments/**`) tetap 100% utuh dan hanya mengelola `PayeeType.FREELANCE` (tolak pembuatan/mutasi `AGENT` di endpoint generik lama atau batasi dengan aman agar tidak terjadi split-brain data Agent). | `be/src/features/payment/payment.service.ts`, `payment.validation.ts` | Bagian 3, 5.4 |
| `TASK-B14` | FE | Buat API client, types, Zod validation, dan TanStack Query hooks khusus Agent (`agent-payment.api.ts`, `agent-payment.types.ts`, `agent-payment.validation.ts`, `agent-payment.hooks.ts`). Pastikan nominal besar diperlakukan aman (string integer dari API -> formatter Rupiah `BigInt`), generate `Idempotency-Key` persisten per form submit (tidak regenerate saat retry payload sama). | `fe/src/lib/api/agent-payment.api.ts`, `fe/src/types/api/agent-payment.types.ts`, `fe/src/lib/validation/agent-payment.validation.ts`, `fe/src/hooks/agent-payment.hooks.ts` | E2E-13..15, Bagian 5.4 |
| `TASK-B15` | FE | Bangun workspace UI Agent terpisah (`src/components/office/agent-payment/`): `AgentPaymentWorkspace.tsx`, `AgentSummaryCards.tsx` (dari agregat backend), `AgentListPanel.tsx` (server-side search debounce + pagination + filter status kontrak), `AgentContractFormModal.tsx` (nama/HP/kontrak wajib), `AgentInstallmentList.tsx` (paginated + status void + pratinjau bukti in-app), `AgentInstallmentFormModal.tsx` (nominal ≤ sisa + tanggal + bukti wajib), `AgentVoidPaymentDialog.tsx`, dan `AgentOwnerNotesPanel.tsx` (CRUD catatan privat). Hubungkan ke `app/(office)/office/hr/agent/payment/page.tsx`. | `fe/src/components/office/agent-payment/**`, `fe/src/app/(office)/office/hr/agent/payment/page.tsx` | E2E-13..15, Bagian 5.4 |

---

### Track B4 — Pengujian Otomatis, Keamanan, Benchmark & Dokumentasi

| Task ID | Ruang Lingkup | Pengujian & Bukti Verifikasi | Traceability |
| :--- | :--- | :--- | :--- |
| `TASK-B16` | **Automated Tests BE (Unit + Integration)** | (1) Office list: 0 write-on-read, 0 tabCounts, pagination/sort/tie-breaker, filter tanggal/project/area/type/search, kompatibilitas `/archive`. (2) Single PDF: happy path + foto, sanitasi filename, 404/403 non-office, photo budget guard. (3) Agent: validasi HP leading zero + kontrak wajib, cicilan sebagian -> lunas, tolak `0`/negatif/overpay, **concurrency test 2 cicilan bersamaan**, **idempotency replay & conflict**, void + hitung ulang saldo, **IDOR test `ADMIN` ditolak 403**, **Owner A vs Owner B notes isolation**, **bukti file ditolak untuk non-Owner**. (4) Regresi Freelance tetap lulus 100%. | E2E-11..15, Bagian 9, 10 |
| `TASK-B17` | **Automated Tests FE** | Validasi Zod Agent (leading zero HP, nominal integer positif, bukti wajib), URL sync & reset filter Office Reports, tombol Export PDF detail + error retry, render state `loading/empty/error/success`. | E2E-11..15 |
| `TASK-B18` | **Verifikasi Performa & Query Plan** | Ukur jumlah SQL statements per request (`≤ 2–3`), jalankan `EXPLAIN (ANALYZE, BUFFERS)` di dataset uji, cek ukuran JSON response (`≤ 200 KB`), jalankan Lighthouse production build (`≥ 90`, LCP `≤ 2.5s`, CLS `≤ 0.10`, TBT `≤ 200ms`), catat p50/p95 endpoint & PDF single report (`≤ 3s`). | Bagian 8, 9, 13 |
| `TASK-B19` | **Sinkronisasi Dokumentasi** | Perbarui `docs/04-database-erd.md`, `docs/05-api-contract.md`, `docs/06-ui-design.md`, dan `docs/07-development-plan.md` setelah seluruh implementasi terverifikasi hijau. | `GEMINI.md` Phase 8 |

---

## 5. Keputusan Terbuka & Konfirmasi Sebelum Eksekusi

Mohon konfirmasi 3 hal berikut sebelum kita masuk ke tahap perbaikan dan implementasi:

1. **Urutan Eksekusi Foundation:** Apakah kita perbaiki dulu **Stage 0** (memperbaiki 36 TS error BE + 10 TS error FE + schema drift + `seed.ts` + menambah skema Agent Paket B) pada branch khusus `fix/foundation-migration-and-paket-b-schema` sebelum masuk ke implementasi fitur Paket B?
2. **Kebijakan Koreksi Pembayaran Agent:** Apakah pendekatan **Void dengan alasan wajib** (`ACTIVE → VOIDED`, tanpa hard-delete, saldo otomatis dihitung ulang) sudah sesuai kebutuhan Owner, atau Owner juga membutuhkan edit nominal langsung pada transaksi `ACTIVE`?
3. **Lokasi Penyimpanan Dokumen:** Apakah dokumen breakdown khusus Paket B ini juga perlu disimpan secara permanen ke workspace di `docs/09-paket-b-audit-dan-breakdown.md`?
