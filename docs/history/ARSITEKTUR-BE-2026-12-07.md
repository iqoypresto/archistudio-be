> **Dokumen historis.** Periksa `docs/README.md` dan spesifikasi aktif `00`–`07` sebelum menggunakannya untuk implementasi; path, auth, alur laporan dan status dapat berubah sesudah dokumen ini dibuat.

# Peta Arsitektur Backend ArchiStudio

> Snapshot inspeksi: 7 Desember 2026
> Cakupan: repositori mandiri di folder be/; fokus pada struktur, request lifecycle, batas domain, database, dan hubungan antarfile. Dokumen ini tidak mengubah perilaku aplikasi.

## 1. Ringkasan

Backend adalah HTTP API berbasis Express 5 dan TypeScript, memakai PostgreSQL melalui Prisma 6 dan adapter pg. Fitur disusun berdasarkan domain di src/features/. Tiap domain umumnya memiliki route, controller, service, repository, validasi, dan tipe.

| Area | Teknologi / tanggung jawab |
| --- | --- |
| HTTP server | Node.js, Express, CORS, Helmet, Morgan |
| Business API | Route per feature, controller tipis, service/use-case, helper/policy |
| Persistensi | Prisma Client + PostgreSQL; schema dan migration di prisma/ |
| Validasi | Zod di boundary HTTP sebelum service menerima input |
| Auth | JWT, middleware autentikasi dan role authorization |
| Error/response | ResponseError, katalog error, global error middleware, ResponseHelper |
| Observability | Winston logger dan Morgan request logging |
| File | Stored-file metadata di DB; adapter Google Drive dan sesi upload resumable |
| Pengujian | Vitest, Supertest, dan test fixture/helper di tests/ |

## 2. Startup dan siklus request

~~~text
src/server.ts
  -> src/app.ts
      -> security/CORS/body parser/request logger
      -> /api/v1 -> src/routes/index.ts
          -> route langsung atau wrapper /office dan /field
          -> middleware autentikasi + role
          -> feature route -> controller -> validate(Zod)
          -> service/policy/helper -> repository/Prisma
          -> ResponseHelper -> JSON response
      -> not-found ResponseError -> errorHandler
~~~

server.ts membuka listener pada port konfigurasi dan menutup HTTP server serta koneksi Prisma pada SIGTERM/SIGINT. app.ts membangun Express tanpa membuka listener sehingga dapat dipanggil oleh test. Ia memasang trust proxy, Helmet, CORS, batas body JSON, Morgan, route API, handler 404, lalu global error middleware.

Prefix API adalah /api/v1. Router di src/routes/index.ts memuat endpoint health, auth, file, wrapper Office/Field, upload, payment, expense, drawing, dokumen, comms, laporan, dashboard, export, user, project, dan area. Path akhir terbentuk dari prefix app, mount path router, dan path lokal pada feature route.

### 2.1 Surface Office dan Field

| Surface | Pemeriksaan global | Modul utama |
| --- | --- | --- |
| /api/v1/office/... | Authenticated; role OWNER atau ADMIN | project/area, drawing, dokumen, comms, office report, Site Manager report, expense, dashboard/export, upload, payment, Agent payment, user |
| /api/v1/field/... | Authenticated; role SUPERVISOR atau SITE_MANAGER | project/area, drawing, bootstrap, Site Manager report, expense, comms, laporan harian, upload |

Router wrapper menerapkan lapisan role umum; route feature dapat mempersempit role untuk aksi tertentu. Endpoint yang juga terpasang langsung di apiRouter memiliki middleware/otorisasi sendiri di route masing-masing. Karena itu, mount router yang sama pada path berbeda harus dibaca bersama konfigurasi middleware dan route lokalnya.

## 3. Pola layer dan dependensi

~~~text
route -> controller -> validate + service
service -> repository + helper/policy + service domain lain bila diperlukan
repository -> Prisma Client / SQL terparameterisasi
controller -> ResponseHelper
throw ResponseError/AppErrors -> errorHandler -> HTTP status + error envelope
~~~

- **Route** mendefinisikan URL, HTTP verb, autentikasi, role, rate limit, serta controller handler.
- **Controller** membaca request, memvalidasi parameter/query/body, memastikan user terautentikasi, memanggil use-case dan mengubah hasil menjadi response.
- **Service** memuat aturan bisnis, cakupan akses, urutan operasi, dan koordinasi transaksi.
- **Repository** membatasi query/write database dan bentuk pemilihan relasi.
- **Validation** adalah pagar input publik berbasis Zod; validate.ts menstandarkan error validasi.
- **Type/helper/policy** menyimpan DTO, mapper, kalkulasi, aturan akses, pemformatan atau kebijakan domain.

Suffix .route.ts, .controller.ts, .service.ts, .repository.ts, .validation.ts, .type.ts, dan .helper.ts membuat hubungan antarfile domain dapat ditemukan dari nama. Konvensi ini dominan, tetapi bukan setiap domain identik: report dan upload memiliki subworkflow khusus, office-report memiliki helper Prisma khusus, dan Agent payment memisahkan repository/transaksi.

## 4. Peta fitur

| Feature | Tanggung jawab | Struktur khusus / koneksi |
| --- | --- | --- |
| auth | Login, refresh, logout, profil aktif | Route memakai rate limit login; middleware auth mengisi user request |
| user | Pengelolaan akun/member dan role | Digunakan Office dan auth/profile |
| project | Project, status/lifecycle, akses project | Terkait area, assignment, dokumen, comms, drawing, laporan |
| area | Area project, assignment Supervisor dan Site Manager | area-site-manager.* memisahkan alur owner/pengelolaan Site Manager |
| field-bootstrap | Data awal yang diperlukan layar Field | Menggabungkan data domain untuk bootstrap UI Supervisor |
| report | Laporan harian, akses baca, submit, lock, archive, upload-session laporan | Dipisah menjadi read/direct/lock/archive/upload-session service dan repository/policy |
| site-manager-report | Laporan Site Manager dan kewajiban terkait | Dipakai oleh surface Office dan Field |
| expense | Laporan/pencatatan expense | Diakses wrapper Office dan Field |
| upload | Sesi upload, chunking, finalisasi, file serving, stored file | Memakai adapter storage, sesi Drive, cleanup, file metadata |
| drawing | File drawing per project dan pengarsipan | Terhubung ke Project dan StoredFile |
| project-document | Dokumen project masuk/keluar | Terhubung ke Project dan StoredFile |
| comms | Komunikasi masuk/keluar dan attachment project | Terhubung ke Project, User, StoredFile |
| dashboard | Agregat overview/status untuk dashboard | Overview helper/repository terpisah |
| office-report | Daftar, detail, dan pembacaan laporan untuk Office | Query Prisma khusus/helper; berbeda dari alur submit Supervisor |
| pdf-export | PDF satu laporan dan periode | Controller, repository, service dan template/formatter |
| payment | Payee dan payment record | Helper status/aturan pembayaran; relasi bukti ke StoredFile |
| agent-payment | Kontrak Agent, cicilan, void, catatan privat Owner | Transaction service/repository dan raw SQL helper khusus |

### 4.1 Feature report sebagai contoh

report.route.ts menghubungkan URL dengan ReportController, menerapkan autentikasi/role dan rate limit upload-session. Controller memvalidasi input dengan ReportValidation atau schema sesi, lalu memilih layanan khusus:

- ReportDirectService menangani submit laporan langsung.
- ReportReadService menangani list/detail sesuai cakupan user.
- ReportLockService menangani kewajiban dan status lock area.
- ReportArchiveService bersama helper/repository archive mendukung pengarsipan.
- ReportUploadSessionService dan repository/validation sesi mengelola sesi foto sebelum submit.
- ReportRepository dan report.prisma.ts membentuk query, include, select, serta penulisan laporan/foto.
- report-submission.policy.ts, report.guard.ts, metadata/photo-time/helper mendukung aturan dan konteks domain.

Alur submit saat ini menulis laporan sebagai SUBMITTED setelah proses upload foto selesai; tidak ada tahapan simpan draft server pada alur submit ini. Skema database terkini tidak memuat model snapshot revisi laporan/expense.

### 4.2 Feature upload dan storage

upload.route.ts membatasi akses dan memetakan endpoint session/status/chunk/complete/cancel ke controller. Controller memvalidasi request dan berkoordinasi dengan service. Service upload memanggil helper/session repository, stored-file service/repository, dan adapter storage. file.route.ts/file.controller.ts/file.service.ts mengatur pembacaan file terlindungi. Lapisan storage memisahkan detail Google Drive OAuth/API, upload, session crypto, cleanup, dan tanda tangan file dari logika route.

## 5. Shared infrastructure

| Direktori/file | Tanggung jawab dan relasi |
| --- | --- |
| src/configs/env.config.ts | Memvalidasi dan mengekspor environment terpusat |
| src/configs/logger.config.ts | Konfigurasi Winston yang dipakai server dan middleware log |
| src/configs/prisma-client.config.ts | Membuat Prisma client/adapter PostgreSQL bersama |
| src/constants/ | Pesan standar dan default paginasi |
| src/middlewares/auth.middleware.ts | Verifikasi bearer token dan role authorization |
| src/middlewares/error-handler.middleware.ts | Mengubah error yang dilempar menjadi status/envelope HTTP |
| src/middlewares/morgan.middleware.ts | Merekam request HTTP dengan logger aplikasi |
| src/middlewares/rate-limit.middleware.ts | Membatasi operasi berisiko/mahal; bucket disimpan melalui repository |
| src/middlewares/upload-cleanup.middleware.ts | Menghubungkan pekerjaan pembersihan sesi/file upload |
| src/helpers/response.helper.ts | Response sukses/created/paginated yang seragam |
| src/helpers/pagination.helper.ts dan src/validations/pagination.validation.ts | Metadata pagination dan parsing query |
| src/helpers/date.helper.ts | Aturan tanggal yang dipakai domain |
| src/helpers/access-policy.helper.ts | Aturan/cakupan akses reusable |
| src/utils/errors/ | ResponseError dan katalog AppErrors |
| src/utils/auth/ | Helper hash password dan token |
| src/utils/pdf/ | Bootstrap/load font untuk pdfmake |
| src/utils/rate-limit/ | Persistensi bucket rate limit |
| src/utils/storage/ | Adapter API/Drive dan cleanup untuk stored file |
| src/types/ | Deklarasi Express user, pagination, dan font PDF |
| src/assets/ | Data aset logo untuk dokumen/keluaran |

## 6. Database dan persistensi

prisma/schema.prisma adalah model konseptual dan sumber Prisma Client. Repository memanggil Prisma Client; raw SQL digunakan terbatas untuk query agregat atau operasi spesifik. Migration SQL di prisma/migrations/ mencatat evolusi skema. prisma/seed.ts menyiapkan data awal; seed-e2e-data.ts menyiapkan data untuk skenario E2E.

Kelompok model utama:

| Domain | Model utama |
| --- | --- |
| Identitas dan keamanan | User, RefreshToken, RateLimitBucket |
| Project/penugasan | Project, Area, AreaAssignment, SiteManagerAssignment |
| Pelaporan lapangan | DailyReport, ReportPhoto, ReportUnlock, ReportUploadSession, ReportUploadSessionPhoto |
| Laporan Site Manager | SiteManagerReport, SiteManagerReportPhoto |
| File | StoredFile, DriveUploadSession |
| Administrasi project | Drawing, ProjectDocument, CommsEntry |
| Keuangan | Expense, ExternalPayee, PaymentRecord, PaymentIdempotencyRecord |
| Agent | AgentContract, AgentPayment, AgentPaymentIdempotencyRecord, AgentOwnerNote |

Relasi utamanya menghubungkan Project dengan Area; Area dengan assignment dan laporan; laporan/foto/dokumen dengan StoredFile; Expense dan transaksi pembayaran dengan aktor/berkas bukti; serta AgentPayment dengan kontrak dan payee. Enum status/tipe di schema menjadi nilai bersama untuk validasi, service, query dan DTO.

Enum pada schema mencakup Role, ProjectStatus, WeatherType, ReportType, ReportStatus, SiteManagerReportType, ExpenseCategory, status sesi upload dan foto, StoragePurpose, StoredFileStatus, DriveUploadSessionStatus, StorageTargetType, PayeeType, PaymentStatus, AgentPaymentEntryStatus, dan ProjectDocumentType/CommsDirection.

Urutan migration terlacak dimulai dari schema dasar, lalu shared foundation, cleanup sesi upload, lifecycle laporan, audit, indeks arsip, Drive storage, rate limit, idempotensi payment, fondasi field, assignment Site Manager, Office/Agent payments, dan migration 7 Desember 2026 untuk menghapus revisi laporan/expense. Nama migration terdahulu yang memuat revision adalah riwayat perubahan, bukan bukti bahwa fitur tersebut masih ada. Saat pemeriksaan tidak ditemukan model snapshot revisi di schema terkini.

Migration bersifat berurutan: perubahan awal membentuk tabel/constraint dasar; migration berikutnya menambah kebutuhan laporan dan lifecycle upload, storage file, indeks/paginasi, rate-limit, idempotensi transaksi, surface Field/Site Manager, lalu pembayaran Office/Agent. Migration yang pernah menambahkan audit/revision tetap tercatat sebagai sejarah skema; migration penghapusan terbaru membuat schema akhir tidak lagi mempunyai model snapshot revisi. Jangan menghapus atau mengedit migration lama untuk mengubah kondisi saat ini—perubahan skema baru dicatat sebagai migration berikutnya.

## 7. Kontrak FE–BE

Frontend membentuk URL dasar dari NEXT_PUBLIC_API_URL dan menggunakan surface office atau field. Dengan base URL default /api/v1, contoh endpoint yang terbentuk adalah /api/v1/field/reports dan /api/v1/office/reports. Site Manager memakai route FE tersendiri, namun request API-nya dipasang pada wrapper Field untuk role SITE_MANAGER.

Pada request, FE memasang bearer token; backend memverifikasi token dan role. Backend memvalidasi ulang input dengan Zod, menjalankan use-case, lalu mengembalikan response standar. FE memakai DTO-nya sendiri di fe/src/types/api/—kedua repo tidak berbagi kode tipe otomatis, sehingga perubahan API perlu dikoordinasikan di kedua sisi.

Dokumentasi FE yang berpasangan: [Peta Arsitektur Frontend](../../fe/docs/ARSITEKTUR-FE.md).

## 8. Konfigurasi, scripts, docs, tests

- package.json mendefinisikan dev dengan tsx watch, compile TypeScript, start dari dist, lint/typecheck/test, Prisma generate/migrate/seed, audit, dan smoke checks.
- tsconfig.json memakai NodeNext, strict, noUncheckedIndexedAccess, dan output ke dist; tsconfig.build.json mengecualikan tests dari output produksi.
- vitest.config.mts mengatur test runner Node untuk tests/**/*.test.ts.
- .env.example mendokumentasikan nama konfigurasi tanpa memuat nilai rahasia; file environment lokal tidak disalin ke dokumen.
- eslint.config.mjs, .gitignore, dan README.md menjadi lint, file policy, dan ringkasan repo.
- scripts/ berisi setup folder Drive dan skrip smoke/remediation API, dashboard, DB, payment, serta Site Manager.
- docs/ berisi catatan cleanup upload dan panduan uji manual klien.
- tests/ menguji service/API, akses, transaksi, upload, laporan, project, payment/PDF, dan Site Manager melalui helper fixtures.

## 9. Catatan konsistensi dokumentasi

README BE masih menyebut revisi laporan Owner dan report-revision.test.ts; test tersebut tidak ada dalam inventaris test saat diperiksa, dan schema terkini tidak memiliki model revisi. Panduan uji manual juga memiliki langkah revisi historis. Migration terakhir menghapus revisi report dan expense. Sebelum dokumen lama diberikan sebagai kontrak fitur berjalan, sesuaikan README dan panduan tersebut dengan implementasi terkini.

## 10. Batas inventaris

Lampiran memuat semua file terlacak Git di repositori BE saat pemeriksaan. Dependency, cache, hasil compile, dan file lokal yang diabaikan Git tidak disertakan. Daftar path melengkapi peta modul di atas: nama file mengungkap layer, sedangkan tabel pada bagian 3–6 menjelaskan cara layer berhubungan.

## Lampiran A — inventaris file BE

- .env.example
- .gitignore
- .nvmrc
- README.md
- docs/PANDUAN-UJI-MANUAL-KLIEN-2026-12-01.md
- docs/report-upload-cleanup.md
- eslint.config.mjs
- package-lock.json
- package.json
- prisma/migrations/0001_partial_unique_active_assignment.sql
- prisma/migrations/0_init/migration.sql
- prisma/migrations/20261119130000_phase2_shared_foundation/migration.sql
- prisma/migrations/20261122120000_report_upload_cleanup_sessions/migration.sql
- prisma/migrations/20261123170000_remove_report_draft_lifecycle/migration.sql
- prisma/migrations/20261125000000_client_audit_revisions/migration.sql
- prisma/migrations/20261126100000_rebuild_daily_report_archive_index/migration.sql
- prisma/migrations/20261126160000_google_drive_file_storage/migration.sql
- prisma/migrations/20261129120000_rate_limit_buckets/migration.sql
- prisma/migrations/20261129174436_add_daily_report_archive_indexes/migration.sql
- prisma/migrations/20261130100000_payment_idempotency/migration.sql
- prisma/migrations/20261201000000_package_a_storage_enum_additions/migration.sql
- prisma/migrations/20261201000001_package_a_field_foundation/migration.sql
- prisma/migrations/20261201000002_package_a_daily_report_revision_requests/migration.sql
- prisma/migrations/20261201000003_package_a_area_site_manager_ownership/migration.sql
- prisma/migrations/20261201120000_paket_b_office_indexes_and_agent_payments/migration.sql
- prisma/migrations/20261207150000_remove_report_and_expense_revisions/migration.sql
- prisma/migrations/migration_lock.toml
- prisma/schema.prisma
- prisma/seed-e2e-data.ts
- prisma/seed.ts
- scripts/create-drive-folder.ts
- scripts/remediation-api-smoke.ts
- scripts/remediation-dashboard-smoke.ts
- scripts/remediation-db-smoke.ts
- scripts/remediation-payment-smoke.ts
- scripts/remediation-site-manager-run.ts
- src/app.ts
- src/assets/archistudio-logo.json
- src/configs/env.config.ts
- src/configs/logger.config.ts
- src/configs/prisma-client.config.ts
- src/constants/message.constant.ts
- src/constants/pagination.constant.ts
- src/features/agent-payment/agent-owner-note.repository.ts
- src/features/agent-payment/agent-payment-sql.helper.ts
- src/features/agent-payment/agent-payment-tx.repository.ts
- src/features/agent-payment/agent-payment-tx.service.ts
- src/features/agent-payment/agent-payment.controller.ts
- src/features/agent-payment/agent-payment.helper.ts
- src/features/agent-payment/agent-payment.repository.ts
- src/features/agent-payment/agent-payment.route.ts
- src/features/agent-payment/agent-payment.service.ts
- src/features/agent-payment/agent-payment.type.ts
- src/features/agent-payment/agent-payment.validation.ts
- src/features/area/area-site-manager.repository.ts
- src/features/area/area-site-manager.service.ts
- src/features/area/area.controller.ts
- src/features/area/area.helper.ts
- src/features/area/area.repository.ts
- src/features/area/area.route.ts
- src/features/area/area.service.ts
- src/features/area/area.type.ts
- src/features/area/area.validation.ts
- src/features/auth/auth.controller.ts
- src/features/auth/auth.repository.ts
- src/features/auth/auth.route.ts
- src/features/auth/auth.service.ts
- src/features/auth/auth.type.ts
- src/features/auth/auth.validation.ts
- src/features/comms/comms.controller.ts
- src/features/comms/comms.helper.ts
- src/features/comms/comms.repository.ts
- src/features/comms/comms.route.ts
- src/features/comms/comms.service.ts
- src/features/comms/comms.type.ts
- src/features/comms/comms.validation.ts
- src/features/dashboard/dashboard-overview.helper.ts
- src/features/dashboard/dashboard-overview.repository.ts
- src/features/dashboard/dashboard.controller.ts
- src/features/dashboard/dashboard.repository.ts
- src/features/dashboard/dashboard.route.ts
- src/features/dashboard/dashboard.service.ts
- src/features/dashboard/dashboard.type.ts
- src/features/dashboard/dashboard.validation.ts
- src/features/drawing/drawing.controller.ts
- src/features/drawing/drawing.helper.ts
- src/features/drawing/drawing.repository.ts
- src/features/drawing/drawing.route.ts
- src/features/drawing/drawing.service.ts
- src/features/drawing/drawing.type.ts
- src/features/drawing/drawing.validation.ts
- src/features/expense/expense.controller.ts
- src/features/expense/expense.repository.ts
- src/features/expense/expense.route.ts
- src/features/expense/expense.service.ts
- src/features/expense/expense.validation.ts
- src/features/field-bootstrap/field-bootstrap.controller.ts
- src/features/field-bootstrap/field-bootstrap.repository.ts
- src/features/field-bootstrap/field-bootstrap.route.ts
- src/features/field-bootstrap/field-bootstrap.service.ts
- src/features/field-bootstrap/field-bootstrap.type.ts
- src/features/office-report/office-report.controller.ts
- src/features/office-report/office-report.helper.ts
- src/features/office-report/office-report.prisma.ts
- src/features/office-report/office-report.repository.ts
- src/features/office-report/office-report.route.ts
- src/features/office-report/office-report.service.ts
- src/features/office-report/office-report.type.ts
- src/features/office-report/office-report.validation.ts
- src/features/payment/payment.controller.ts
- src/features/payment/payment.helper.ts
- src/features/payment/payment.repository.ts
- src/features/payment/payment.route.ts
- src/features/payment/payment.service.ts
- src/features/payment/payment.type.ts
- src/features/payment/payment.validation.ts
- src/features/pdf-export/pdf-export-period.helper.ts
- src/features/pdf-export/pdf-export-period.service.ts
- src/features/pdf-export/pdf-export-period.template.ts
- src/features/pdf-export/pdf-export.controller.ts
- src/features/pdf-export/pdf-export.helper.ts
- src/features/pdf-export/pdf-export.repository.ts
- src/features/pdf-export/pdf-export.route.ts
- src/features/pdf-export/pdf-export.service.ts
- src/features/pdf-export/pdf-export.template-a.ts
- src/features/pdf-export/pdf-export.type.ts
- src/features/pdf-export/pdf-export.validation.ts
- src/features/pdf-export/pdf-photo.helper.ts
- src/features/pdf-export/single-report-pdf.service.ts
- src/features/project-document/project-document.controller.ts
- src/features/project-document/project-document.helper.ts
- src/features/project-document/project-document.repository.ts
- src/features/project-document/project-document.route.ts
- src/features/project-document/project-document.service.ts
- src/features/project-document/project-document.type.ts
- src/features/project-document/project-document.validation.ts
- src/features/project/project.controller.ts
- src/features/project/project.helper.ts
- src/features/project/project.repository.ts
- src/features/project/project.route.ts
- src/features/project/project.service.ts
- src/features/project/project.type.ts
- src/features/project/project.validation.ts
- src/features/report/report-archive.helper.ts
- src/features/report/report-archive.repository.ts
- src/features/report/report-archive.service.ts
- src/features/report/report-direct.service.ts
- src/features/report/report-lock.helper.ts
- src/features/report/report-lock.repository.ts
- src/features/report/report-lock.service.ts
- src/features/report/report-lock.type.ts
- src/features/report/report-read.service.ts
- src/features/report/report-submission.policy.ts
- src/features/report/report-upload-session.repository.ts
- src/features/report/report-upload-session.service.ts
- src/features/report/report-upload-session.validation.ts
- src/features/report/report.controller.ts
- src/features/report/report.guard.ts
- src/features/report/report.helper.ts
- src/features/report/report.metadata.ts
- src/features/report/report.photo-time.ts
- src/features/report/report.prisma.ts
- src/features/report/report.repository.ts
- src/features/report/report.route.ts
- src/features/report/report.service.ts
- src/features/report/report.type.ts
- src/features/report/report.validation.ts
- src/features/site-manager-report/site-manager-report.controller.ts
- src/features/site-manager-report/site-manager-report.repository.ts
- src/features/site-manager-report/site-manager-report.route.ts
- src/features/site-manager-report/site-manager-report.service.ts
- src/features/site-manager-report/site-manager-report.type.ts
- src/features/site-manager-report/site-manager-report.validation.ts
- src/features/upload/drive-storage-cleanup.service.ts
- src/features/upload/file.controller.ts
- src/features/upload/file.repository.ts
- src/features/upload/file.route.ts
- src/features/upload/file.service.ts
- src/features/upload/report-photo-file-name.ts
- src/features/upload/stored-file.repository.ts
- src/features/upload/stored-file.service.ts
- src/features/upload/upload-field-attachment.service.ts
- src/features/upload/upload-session.helper.ts
- src/features/upload/upload-session.repository.ts
- src/features/upload/upload.controller.ts
- src/features/upload/upload.repository.ts
- src/features/upload/upload.route.ts
- src/features/upload/upload.service.ts
- src/features/upload/upload.type.ts
- src/features/upload/upload.validation.ts
- src/features/user/user.controller.ts
- src/features/user/user.repository.ts
- src/features/user/user.route.ts
- src/features/user/user.service.ts
- src/features/user/user.type.ts
- src/features/user/user.validation.ts
- src/helpers/access-policy.helper.ts
- src/helpers/date.helper.ts
- src/helpers/pagination.helper.ts
- src/helpers/response.helper.ts
- src/middlewares/auth.middleware.ts
- src/middlewares/error-handler.middleware.ts
- src/middlewares/morgan.middleware.ts
- src/middlewares/rate-limit.middleware.ts
- src/middlewares/upload-cleanup.middleware.ts
- src/routes/field-api.route.ts
- src/routes/index.ts
- src/routes/office-api.route.ts
- src/server.ts
- src/types/express.d.ts
- src/types/pagination.type.ts
- src/types/pdfmake-fonts.d.ts
- src/utils/auth/bcrypt.util.ts
- src/utils/auth/jwt.util.ts
- src/utils/errors/errors.ts
- src/utils/errors/response-error.util.ts
- src/utils/pdf/pdfmake.loader.ts
- src/utils/rate-limit/rate-limit.repository.ts
- src/utils/storage/drive-api.client.ts
- src/utils/storage/drive-cleanup.adapter.ts
- src/utils/storage/drive-file.adapter.ts
- src/utils/storage/drive-oauth.client.ts
- src/utils/storage/drive-session.crypto.ts
- src/utils/storage/drive-upload.adapter.ts
- src/utils/storage/file-signature.helper.ts
- src/validations/pagination.validation.ts
- src/validations/validate.ts
- tests/area-service.test.ts
- tests/auth-service.test.ts
- tests/comms-service.test.ts
- tests/daily-report-submission.test.ts
- tests/dashboard-service.test.ts
- tests/date-helper.test.ts
- tests/drawing-and-document.test.ts
- tests/file-content-caching.test.ts
- tests/helpers/invoke-app.helper.ts
- tests/helpers/project-access-meta.helper.ts
- tests/helpers/report-fixture.helper.ts
- tests/multi-area-assignment.test.ts
- tests/paket-b-agent-payment.test.ts
- tests/paket-b-office-reports-and-pdf.test.ts
- tests/payment-service.test.ts
- tests/pdf-export-completeness.test.ts
- tests/pdf-export-period.test.ts
- tests/pdf-export.test.ts
- tests/project-archive.test.ts
- tests/project-service.test.ts
- tests/report-archive-lifecycle.test.ts
- tests/report-archive-repository.test.ts
- tests/report-archive.test.ts
- tests/report-detail-access.test.ts
- tests/report-finalization-transaction.test.ts
- tests/report-photo-metadata.test.ts
- tests/report-unlock.test.ts
- tests/setup.ts
- tests/site-manager-flow.test.ts
- tests/surface-api.test.ts
- tests/upload-and-lock.test.ts
- tests/user-service.test.ts
- tsconfig.build.json
- tsconfig.json
- vitest.config.mts
