> **Arsip rancangan, bukan kontrak kerja aktif.** Cocokkan dengan `be/docs/README.md`, `02-prd.md` dan `AUDIT-E2E-2026-12-08.md`; fitur revisi laporan telah dibatalkan oleh keputusan tim dan tidak ada pada route aktif.

# 05 — API Contract & Error Specification: ArchiStudio Internal Office

> **Revisi implementasi 8 Desember 2026:** Keputusan terbaru dan kontrak aktif ada pada [Rancangan Revisi 2](RANCANGAN-PERBAIKAN-ARSITEKTUR-BE.md) dan [Catatan implementasi](IMPLEMENTASI-REVISI-ARSITEKTUR.md). Ketentuan lama tentang Bearer/localStorage, SPV multi-area, kalender bisnis per timezone proyek, dan kebebasan melompati tanggal telah digantikan. Bagian historis di bawah perlu dibaca dengan revisi ini.


> Dokumen hasil **Phase 4 (System Design)** oleh skill `system-design`.
> Disimpan sebagai `docs/05-api-contract.md`. Menjadi kontrak tunggal antara Backend (`src/features/*`, `src/utils/errors/errors.ts`) dan Frontend (`src/lib/api/*`, `src/types/api/*`).

---

## Addendum API Contract — Paket A

> Berlaku untuk `US-32`–`US-37`, `BR-42`–`BR-56`. Endpoint legacy kunci/unlock dan error yang terkait di dokumen lama dihapus/dinonaktifkan pada Paket A. Semua request pakai Bearer auth dan envelope pada Bagian 1. Server menentukan actor, role, assignment, project/area, status terlambat, dan scope query; nilai scope dari client tidak dipercaya.

### A. DTO umum

```ts
type ExpenseCategory =
  | "MEAL" | "TRANSPORT_FUEL" | "LODGING" | "MATERIAL_SUPPLIES" | "OTHER";
type IsoDate = string;       // YYYY-MM-DD, kalender WIB
type MoneyRupiah = string;   // bilangan integer string, misalnya "125000"

type ExpenseItem = {
  id: string; category: ExpenseCategory; expenseDate: IsoDate;
  amount: MoneyRupiah; description: string;
  proof: { storedFileId: string };
  project: { id: string; code: string; name: string };
  area: { id: string; code: string; name: string };
  supervisor: { id: string; name: string };
  revisionNo: number; createdAt: string; updatedAt: string;
};
type ExpenseSummary = {
  weekStart: IsoDate; weekEnd: IsoDate; totalAmount: MoneyRupiah;
  transactionCount: number;
  categories: Array<{ category: ExpenseCategory; amount: MoneyRupiah;
    percentage: number; transactionCount: number }>;
};
type SiteManagerReport = {
  id: string; area: AreaSummary; type: "WEEKLY" | "URGENT";
  routineWeekStart: IsoDate | null;
  bodyBlocks: Array<{ type: "paragraph" | "bullet"; text: string }>;
  photos: Array<{ storedFileId: string; caption: string; position: number }>;
  submittedAt: string; author: UserSummary;
};
```

`bodyBlocks` menggunakan teks biasa tervalidasi, bukan HTML bebas; panjang total dibatasi constant backend. `MoneyRupiah` harus integer string, tidak pernah float. Semua list paginated server-side (default 20, max 100) dan memakai sort stabil dengan tie-breaker `id`. JSON respons tidak pernah mengandung OAuth token, URI Drive, atau snapshot audit.

### A. Field bootstrap dan Laporan Site Manager

| Method / Path | Role | Query/body | Respons dan error utama | Trace |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/v1/field/bootstrap` | Supervisor, Site Manager | Tidak ada scope ID dari client | Role + menu capability + assigned areas/project ringkas; Supervisor maksimal satu assignment aktif, SM seluruh assignment aktifnya. | `US-32`, `BR-42`, `BR-43` |
| `GET /api/v1/field/site-manager/reports/obligations?weekStart=YYYY-MM-DD` | Site Manager | `weekStart` wajib Monday dan harus minggu berjalan; tidak ada search/filter/page | Satu row per area aktif berisi deadline, status `DUE\|SUBMITTED\|LATE`, dan `reportId?`; kewajiban muncul selama minggu berjalan sejak Senin hingga batas Sabtu 18.00 WIB. | `US-33`, `BR-46` |
| `GET /api/v1/field/site-manager/reports?areaId=&type=&page=&pageSize=` | Site Manager | Filter opsional; area wajib dalam assignment | Daftar ringkas dengan pagination; tanpa body panjang/file bytes. | `US-33`, `BR-47` |
| `POST /api/v1/field/site-manager/reports/weekly` | Site Manager | `{ areaId, weekStart, bodyBlocks, photos:[{storedFileId,caption,position}] }` | `201 SiteManagerReport`; rutin boleh dikirim lebih awal dalam minggu berjalan atau terlambat pada minggu itu; duplikat -> `409 SITE_MANAGER_WEEKLY_REPORT_EXISTS`; weekStart invalid -> `422 INVALID_WEEK_START`. | `US-33`, `BR-46`, `BR-47` |
| `POST /api/v1/field/site-manager/reports/urgent` | Site Manager | `{ areaId, bodyBlocks, photos:[...] }`; `routineWeekStart` ditentukan null server-side | `201 SiteManagerReport`; dapat berulang dan tidak menutup kewajiban weekly. | `US-33`, `BR-46`, `BR-47` |
| `GET /api/v1/field/site-manager/reports/:reportId` | Site Manager yang assigned; Owner/Admin melalui Office detail | ID path | Detail bila scope role lolos; konten gambar hanya lewat file endpoint terproteksi. | `US-33`, `BR-48` |
| `GET /api/v1/office/site-manager-reports?projectId=&areaId=&weekStart=&page=&pageSize=` | Owner, Admin | Filter opsional; scope diterapkan backend | Paged list laporan Site Manager yang dapat dibaca. | `US-33`, `BR-48` |
| `GET /api/v1/office/site-manager-reports/:reportId` | Owner, Admin | ID path | Detail report dan metadata foto; file content tetap lewat endpoint terlindungi. | `US-33`, `BR-48` |

Rutin dapat dikirim mulai awal minggu kalender berjalan dan setelah deadline untuk minggu tersebut; request terlambat tetap diterima dan ditandai `LATE`. Jangan membuat kewajiban untuk minggu masa depan. Unique database key mengunci duplikasi sekalipun ada request bersamaan. Isi/periode narasi bebas ditentukan Site Manager.

### A. Laporan harian Supervisor dan revisi

| Method / Path | Role | Contract | Trace |
| :--- | :--- | :--- | :--- |
| Existing `POST /api/v1/field/reports/submit` | Supervisor | Pertahankan body existing dan field foto; actor/assignment/nomor/timestamp/status berasal dari server. Opsional `Idempotency-Key`. Hapus pemeriksaan tanggal sebelumnya. | `US-08`, `US-09`, `BR-14`, `BR-44`, `BR-45` |
| Existing `GET /api/v1/field/reports`, `GET /api/v1/field/reports/:id` | Supervisor; Site Manager scoped read | Supervisor hanya own history; SM hanya assigned area; Office Owner/Admin sesuai akses existing. Pagination/filter tanggal tervalidasi. Status pakai `Terlambat`, tidak ada `Tertunggak`. | `US-07`, `US-13`, `BR-03`, `BR-42`, `BR-48` |
| `POST /api/v1/field/reports/:reportId/revision-requests` | Supervisor (laporan sendiri) atau Site Manager (area assigned) | `{ reason: string }`; idempotency key recommended. Membuat request OPEN; tidak mengubah report. | `US-37`, `BR-49` |
| `POST /api/v1/field/reports/:reportId/revisions` | Supervisor pemilik report dengan request OPEN | `{ requestId, expectedRevisionNo, report: <existing report fields>, photos:[...] }` | Snapshot lama + update + revisionNo++ + close request dalam satu transaction singkat; stale version -> `409 REVISION_VERSION_CONFLICT`. | `US-37`, `BR-49` |
| Existing Owner revision endpoint | Owner | Pertahankan kemampuan edit langsung existing; wajib snapshot/audit dan compare revision version. | `BR-24`, `BR-49` |
| Legacy unlock endpoint | Tidak ada role | Hapus UI/API unlock. Dalam compatibility window, tolak aksi lama tanpa pernah mengubah state. | `BR-45` |

Cutoff Supervisor: konversi `reportDate 17:00 Asia/Jakarta` ke UTC, bandingkan `submittedAt > deadline`. Tepat 17:00 on-time. Revisi tidak mengubah submission time/lateness awal. Laporan yang belum ada tetap `Belum Lapor`, bukan record terlambat.

### A. Laporan Keuangan Supervisor

| Method / Path | Role | Query/body | Respons dan error utama | Trace |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/v1/field/finance/summary?weekStart=YYYY-MM-DD` | Supervisor | WeekStart harus Monday; scope selalu actor sendiri | `ExpenseSummary`, aggregate DB; minggu kosong: total `"0"`, count `0`, percentages `0`. | `US-35`, `BR-53`, `BR-54` |
| `GET /api/v1/field/finance/expenses?weekStart=&page=&pageSize=` | Supervisor | Week optional; actor tidak bisa di-override | Paginated own items; response field minimal. | `US-35`, `BR-54` |
| `POST /api/v1/field/finance/expenses` | Supervisor | `{ category, expenseDate, amount, description, proofStoredFileId }`; tidak menerima actor/project/area | Server resolve satu active assignment dan project dari Area; proof must be READY + purpose `EXPENSE_PROOF`; response `201 ExpenseItem`. | `US-34`, `BR-43`, `BR-50`, `BR-51` |
| `POST /api/v1/office/finance/expenses/:expenseId/revision-requests` | Site Manager assigned | `{ reason }` | Membuat request OPEN unik per Expense; tidak mengubah transaksi. | `US-36`, `BR-54` |
| `PATCH /api/v1/field/finance/expenses/:expenseId` | Supervisor pemilik record + request Site Manager OPEN | `{ requestId, expectedRevisionNo, category, expenseDate, amount, description, proofStoredFileId }` | Snapshot + edit + resolve request atomik; `409 EXPENSE_REVISION_REQUEST_REQUIRED`/`REVISION_VERSION_CONFLICT` bila syarat tak terpenuhi. | `US-34`, `BR-54` |
| `GET /api/v1/office/finance/expenses?projectId=&areaId=&weekStart=&page=&pageSize=` | Owner, Admin, Site Manager | Filter opsional; server menambah scope per role | Paged read; Owner/Admin lintas project, SM hanya area assignment aktif. | `US-36`, `BR-54` |
| `GET /api/v1/office/finance/summary?projectId=&areaId=&weekStart=` | Owner, Admin, Site Manager | WeekStart Monday | Satu aggregate query di DB dengan scope role sebelum agregasi. | `US-36`, `BR-53`, `BR-54` |
| `GET /api/v1/office/finance/expenses/export.xlsx?projectId=&areaId=&weekStart=` | Owner, Admin, Site Manager | Sama scope dan minggu yang ditampilkan; bounded max rows | XLSX on-demand tanpa bytes file. Supervisor -> `403 FINANCE_EXPORT_FORBIDDEN`; tidak ada PDF route. | `US-36`, `BR-55` |

Summary/export dibatasi satu minggu Senin–Minggu. Server menolak tanggal/minggu invalid, membatasi rows, dan memakai query scoped yang sama. Export Excel berisi tanggal, project, area, nama Supervisor, kategori, keterangan, nominal; tidak menyertakan URL file internal.

### A. Katalog error Paket A

| Error code | HTTP | BR | Kondisi |
| :--- | :---: | :--- | :--- |
| `SUPERVISOR_ASSIGNMENT_CONFLICT` | 409 | `BR-43` | Supervisor sudah memiliki assignment aktif lain. |
| `AREA_ALREADY_HAS_ACTIVE_SITE_MANAGER` | 409 | `BR-43` | Area sudah memiliki Site Manager aktif. |
| `AREA_SCOPE_FORBIDDEN` | 403/404 policy existing | `BR-42`–`BR-54` | Actor tidak memiliki scope resource. |
| `SITE_MANAGER_WEEKLY_REPORT_EXISTS` | 409 | `BR-46` | Unique report area/week conflict. |
| `INVALID_WEEK_START` | 422 | `BR-46`, `BR-53` | Tanggal bukan Monday/invalid. |
| `EXPENSE_PROOF_REQUIRED` | 422 | `BR-50` | Bukti belum READY atau tidak ada. |
| `EXPENSE_AMOUNT_INVALID` | 422 | `BR-50` | Bukan integer rupiah positif/batas valid. |
| `EXPENSE_REVISION_REQUEST_REQUIRED` | 409 | `BR-54` | Supervisor mencoba edit tanpa request Site Manager aktif. |
| `REVISION_REQUEST_ALREADY_OPEN` | 409 | `BR-49`, `BR-54` | Sudah ada request terbuka. |
| `REVISION_VERSION_CONFLICT` | 409 | `BR-49`, `BR-54` | `expectedRevisionNo` basi. |
| `FINANCE_EXPORT_FORBIDDEN` | 403 | `BR-55` | Supervisor meminta ekspor. |
| `EXPORT_ROW_LIMIT_EXCEEDED` | 422 | `BR-55` | Export melampaui batas row. |
| `DATABASE_UNAVAILABLE` | 503 | `BR-56` | Pool acquire/connect/query gagal setelah retry terbatas. |

Error umum pada kontrak lama tetap berlaku. `PREVIOUS_DATE_REPORT_LOCKED` dan `UNLOCK_THRESHOLD_NOT_REACHED` dihapus/dinonaktifkan untuk non-HR Paket A.

### A. Transaction/query guarantees

- Database menegakkan unique assignment, weekly report, bukti file, dan open revision request agar race request paralel tidak membuat data ganda. Unique violations dipetakan ke AppErrors domain.
- Pembuatan Expense + relasi proof + initial revision/audit adalah transaksi singkat setelah file READY. Jangan memegang transaksi saat upload atau Excel generation.
- Revision snapshot + update + revisionNo increment + close request terjadi atomik dan menggunakan optimistic concurrency.
- Summary: filter `expense_date >= weekStart AND expense_date < weekStart + 7 days`; aggregate total/group by category dengan predicate scope di DB sebelum agregasi. Persentase total 0 harus aman, tidak mengembalikan `NaN`.
- Obligations: satu query assignments + left join weekly reports, bukan N query per area. List endpoint tidak mengambil foto bytes atau snapshot history.

## 1. Standar Protokol & Format Respons (Response Envelope)

- **Base URL Prefix**: `/api/v1`
- **Autentikasi**: Header `Authorization: Bearer <accessToken>` (refresh token melalui `POST /api/v1/auth/refresh`, tanpa cookie lintas situs — `ADR-01`).
- **Bahasa Pesan**: Seluruh pesan `message` sukses maupun error menggunakan **Bahasa Indonesia** (`NFR-04`).
- **Respons Sukses Tunggal (`200 OK` / `201 Created`)**:
  ```json
  {
    "success": true,
    "message": "Laporan harian berhasil dikirim.",
    "data": { ... }
  }
  ```
- **Respons Sukses Berpaginasi (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Daftar laporan berhasil diambil.",
    "data": [ ... ],
    "meta": {
      "page": 1,
      "pageSize": 10,
      "totalItems": 42,
      "totalPages": 5,
      "hasNextPage": true,
      "hasPreviousPage": false
    }
  }
  ```
- **Respons Error (`4xx` / `5xx`)**:
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Data yang dikirim tidak valid.",
      "fields": { "expenseDate": ["Gunakan format tanggal YYYY-MM-DD."] }
    }
  }
  ```

---

## 2. Katalog Kode Error (`AppErrors` ↔ Business Rules `BR-*`)

| Error Key (`code`) | HTTP Status | Pesan Default (Bahasa Indonesia) | Dipicu Saat / Referensi `BR-*` |
| :--- | :---: | :--- | :--- |
| `AUTHENTICATION_REQUIRED` | `401` | Anda belum login atau sesi telah berakhir. | Header `Authorization` tidak ada / format salah |
| `ACCESS_TOKEN_EXPIRED` | `401` | Sesi kedaluwarsa. Memperbarui sesi Anda. | JWT access token kedaluwarsa (memicu auto-refresh di FE) |
| `INVALID_CREDENTIALS` | `401` | Nomor HP/username atau kata sandi salah. | Login gagal mencocokkan password |
| `REFRESH_TOKEN_INVALID` | `401` | Sesi tidak valid atau telah dicabut. Silakan login ulang. | Refresh token kedaluwarsa, tidak ditemukan, atau sudah di-revoke |
| `ACCOUNT_INACTIVE` | `403` | Akun Anda sedang dinonaktifkan. Hubungi Owner atau Admin. | User dengan `isActive = false` atau `deletedAt != null` mencoba login/akses (`BR-05`) |
| `FORBIDDEN` | `403` | Anda tidak memiliki akses untuk melakukan aksi ini. | Pelanggaran RBAC: mis. Admin menyentuh akun Owner/Admin (`BR-01`, `BR-02`), Supervisor mengekspor PDF (`BR-29`) |
| `AREA_SCOPE_FORBIDDEN` | `403` | Anda hanya dapat mengakses area yang ditugaskan kepada Anda. | Supervisor mengakses area atau laporan area lain (`BR-03`, `BR-09`) |
| `ASSIGNMENT_ENDED` | `403` | Masa penugasan Anda pada area ini telah berakhir untuk tanggal laporan tersebut. | Supervisor mengirim/mengubah laporan di luar rentang `startDate..endDate` penugasannya (`BR-10`) |
| `REPORT_LOCKED_AFTER_SUBMIT` | `403` | Laporan yang sudah terkirim tidak dapat diubah. Hanya Owner yang berwenang merevisi. | Supervisor atau Admin mencoba mengedit laporan berstatus `SUBMITTED` (`BR-02`, `BR-24`) |
| `RESOURCE_NOT_FOUND` | `404` | Data tidak ditemukan. | ID tidak ditemukan di database (`P2025`) atau sudah di-soft-delete |
| `CONFLICT` | `409` | Terjadi konflik data. | Unique constraint violation (`P2002`) seperti username/phone/kode project ganda |
| `AREA_ALREADY_HAS_ACTIVE_SUPERVISOR` | `409` | Area ini sudah memiliki supervisor aktif. Gunakan fitur ganti supervisor untuk menggantinya. | Melanggar aturan 1 supervisor aktif per area (`BR-08`) |
| `REPORT_ALREADY_EXISTS` | `409` | Laporan untuk area dan tanggal ini sudah dikirim. | Duplikasi laporan per area per tanggal bisnis (`BR-14`) |
| `UNLOCK_THRESHOLD_NOT_REACHED` | — | **Dinonaktifkan Paket A** | Tidak digunakan untuk fitur non-HR (`BR-45`) |
| `DAILY_REPORTS_INCOMPLETE` | `409` | PDF belum dapat dibuat karena masih ada area wajib lapor yang belum mengirim laporan. | Ekspor harian diminta saat area aktif wajib belum `TERKIRIM` (`BR-30`) |
| `DUPLICATE_REPORT_NUMBER` | `409` | Nomor laporan sudah terdaftar. | Bentrok unique nomor laporan `LH/...` (`BR-13`) |
| `INVALID_PROJECT_DATES` | `400` | Tanggal selesai project tidak boleh lebih awal dari tanggal mulai. | `endDate < startDate` (`BR-07`) |
| `INVALID_PHOTO_COUNT` | `400` | Jumlah foto laporan harus antara 1 sampai 10 foto. | Jumlah foto `< 1` atau `> 10` (`BR-16`) |
| `NO_WORK_REASON_OR_PHOTO_REQUIRED` | `400` | Hari tanpa pekerjaan wajib memilih alasan dan mengunggah minimal 1 foto bukti. | `reportType = NO_WORK` tanpa `noWorkReason` atau foto `< 1` (`BR-19`) |
| `UNSUPPORTED_FILE_TYPE` | `400` | Format file tidak didukung untuk fitur ini. | MIME tidak sesuai dengan daftar jenis file fitur terkait (`BR-16`, `BR-33`..`BR-36`) |
| `FILE_TOO_LARGE` | `413` | Ukuran file melebihi batas untuk fitur ini. | Foto/Drawing/file bisnis melebihi batas ukuran setelah validasi (`BR-16`, `BR-33`..`BR-36`) |
| `DATE_RANGE_TOO_LONG` | `400` | Rentang tanggal maksimal 7 hari kalender. | Rentang PDF lebih dari 7 hari (`BR-38`) |
| `INVALID_FILE_REFERENCE` | `400` | Referensi file tidak valid atau bukan milik sesi/entitas ini. | `storedFileId` tidak terdaftar pada sesi upload atau purpose/target yang diminta (`BR-41`) |
| `UPLOAD_SESSION_EXPIRED` | `409` | Sesi upload sudah kedaluwarsa. Pilih kembali file untuk membuat sesi baru. | Sesi aplikasi atau sesi Drive melewati `expiresAt` (`BR-41`) |
| `UPLOAD_OFFSET_CONFLICT` | `409` | Posisi upload berubah. Periksa status sesi lalu lanjutkan dari byte yang dikonfirmasi server. | `Content-Range` tidak sesuai dengan offset tersimpan/Drive (`BR-41`) |
| `STORAGE_UNAVAILABLE` | `503` | Penyimpanan file sementara tidak dapat dijangkau. Coba lagi beberapa saat. | Google Drive API mengembalikan kegagalan sementara/rate limit setelah retry terbatas (`BR-41`) |
| `VALIDATION_ERROR` | `422` | Data yang dikirim tidak valid. | Gagal validasi skema Zod (field wajib `BR-15` kosong, pekerja negatif, dll.) |
| `PROJECT_ALREADY_COMPLETED` | `422` | Project sudah selesai atau diarsipkan dan tidak menerima laporan baru. | Laporan baru dikirim untuk project selesai/arsip (`BR-12`, `BR-39`) |
| `PREVIOUS_DATE_REPORT_LOCKED` | — | **Dinonaktifkan Paket A** | Tidak ada lock urutan tanggal (`BR-45`) |

---

## 3. Spesifikasi Endpoint per Modul Fitur (Fase 1)

### 3.1 Modul: Auth (`/api/v1/auth`)
- **File BE**: `src/features/auth/auth.route.ts` | **File FE**: `src/lib/api/auth.api.ts`, `src/types/api/auth.types.ts`

1. `POST /api/v1/auth/login` (`US-01`, `AC-01.1`, `AC-01.2`, `BR-04`, `BR-05`) — **Public**
   - Body (Zod): `{ identifier: string (min 3), password: string (min 6) }`
   - Response `200`: `{ accessToken, refreshToken, user: { id, name, username, phone, role, jobTitle } }`
   - Errors: `INVALID_CREDENTIALS` (401), `ACCOUNT_INACTIVE` (403), `VALIDATION_ERROR` (422)
2. `POST /api/v1/auth/refresh` (`US-01`, `BR-05`) — **Public**
   - Body (Zod): `{ refreshToken: string }`
   - Response `200`: `{ accessToken, refreshToken }` (rotasi token)
   - Errors: `REFRESH_TOKEN_INVALID` (401), `ACCOUNT_INACTIVE` (403)
3. `POST /api/v1/auth/logout` (`US-01`) — **Auth: Any**
   - Body (Zod): `{ refreshToken: string }`
   - Response `200`: `{ loggedOut: true }`
4. `GET /api/v1/auth/me` (`US-01`) — **Auth: Any**
   - Response `200`: `{ id, name, username, phone, role, jobTitle, isActive }`

---

### 3.2 Modul: Manajemen Anggota (`/api/v1/users`)
- **File BE**: `src/features/user/user.route.ts` | **File FE**: `src/lib/api/user.api.ts`, `src/types/api/user.types.ts`

1. `GET /api/v1/users` (`US-02`, `US-03`, `BR-01`, `BR-02`) — **Role: `OWNER`, `ADMIN`**
   - Query: `page?`, `pageSize?`, `search?`, `role?` (`OWNER|ADMIN|SUPERVISOR`), `isActive?`, `sortBy?`, `sortOrder?`
   - Catatan: Jika dipanggil `ADMIN`, boleh menampilkan daftar untuk manajemen supervisor; filter/aksi tetap dijaga per endpoint mutasi.
   - Response `200`: `PaginatedResponse<UserListItem>`
2. `POST /api/v1/users` (`US-02`, `US-03`, `AC-02.1`, `AC-03.1`, `BR-01`..`BR-06`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ name, username, phone, password, role: "ADMIN" | "SUPERVISOR", jobTitle? }`
   - Guard: `ADMIN` **hanya** boleh membuat role `SUPERVISOR`; bila `role = ADMIN` atau `OWNER` → `403 FORBIDDEN` (`BR-01`, `BR-02`).
   - Response `201`: `UserDetail`
3. `PATCH /api/v1/users/:id` (`US-02`, `US-03`, `BR-01`, `BR-02`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ name?, username?, phone?, jobTitle?, role? }`
   - Guard: `ADMIN` dilarang mengubah akun `OWNER` atau `ADMIN` lain (`403 FORBIDDEN`).
4. `PATCH /api/v1/users/:id/reset-password` (`US-02`, `US-03`, `BR-04`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ newPassword: string (min 6) }`
   - Guard: `ADMIN` hanya untuk target `SUPERVISOR` (`BR-01`, `BR-02`). Sekaligus me-revoke refresh token user target agar sesi lama harus login ulang dengan sandi baru.
5. `PATCH /api/v1/users/:id/status` (`US-02`, `US-03`, `AC-01.2`, `AC-03.1`, `BR-05`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ isActive: boolean }`
   - Guard: Tidak boleh menonaktifkan diri sendiri; `ADMIN` hanya untuk target `SUPERVISOR`. Saat `isActive = false`, seluruh `RefreshToken` milik target di-revoke.

---

### 3.3 Modul: Project (`/api/v1/projects`)
- **File BE**: `src/features/project/project.route.ts` | **File FE**: `src/lib/api/project.api.ts`, `src/types/api/project.types.ts`

1. `GET /api/v1/projects` (`US-04`, `BR-03`, `BR-07`) — **Role: `OWNER`, `ADMIN`, `SUPERVISOR`**
   - Query: `page?`, `pageSize?`, `search?`, `status?` (`PERSIAPAN|BERJALAN|SELESAI`), `sortBy?`, `sortOrder?`
   - Scope: `SUPERVISOR` hanya melihat project yang memiliki area dengan penugasan aktif miliknya (`BR-03`, `BR-40`).
   - Response `200`: `PaginatedResponse<ProjectListItem>`
2. `GET /api/v1/projects/options` (`US-23`, `BR-03`, `BR-40`) — **Role: `OWNER`, `ADMIN`, `SUPERVISOR`**
   - Opsi project aktif untuk dropdown; hasil hanya memuat `{ id, code, name }` dan status `PERSIAPAN`/`BERJALAN`.
   - Scope: `SUPERVISOR` hanya menerima project dengan area yang memiliki penugasan aktif miliknya.
   - Response `200`: `ApiResponse<ProjectOption[]>`.
3. `GET /api/v1/projects/:id` (`US-04`, `BR-03`, `BR-07`, `BR-11`) — **Role: `OWNER`, `ADMIN`, `SUPERVISOR`**
   - Scope: `SUPERVISOR` hanya dapat membuka project dengan area yang sedang ditugaskan kepadanya (`BR-40`).
   - Response `200`: Detail project + ringkasan area sesuai scope role.
4. `POST /api/v1/projects` (`US-04`, `AC-04.1`, `BR-07`, `BR-11`, `BR-13`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ code, name, location, clientName, startDate: "YYYY-MM-DD", endDate?: "YYYY-MM-DD" | null, status?: "PERSIAPAN" | "BERJALAN", timezone: string (IANA), routineHolidays: number[] (0..6) }` (`SELESAI` hanya melalui aksi Owner).
   - Response `201`: `ProjectDetail`
   - Errors: `INVALID_PROJECT_DATES` (400), `CONFLICT` (409 jika `code` duplikat), `VALIDATION_ERROR` (422)
5. `PATCH /api/v1/projects/:id` (`US-04`, `BR-07`, `BR-11`) — **Role: `OWNER`, `ADMIN`**
   - Body: Partial dari payload `POST` (termasuk mengatur `endDate: null`); perubahan hanya untuk project aktif.
6. `POST /api/v1/projects/:id/complete` (`US-22`, `BR-12`, `BR-39`) — **Role: `OWNER` saja**
   - Menetapkan status `SELESAI`, menyimpan waktu tindakan ke `completedAt`, dan memasukkan project ke Archive pada tahun tindakan tersebut. Project menjadi baca saja.
7. `POST /api/v1/projects/:id/archive` (`US-22`, `BR-39`) — **Role: `OWNER` saja**
   - Mengarsipkan project yang dihentikan sebelum selesai; mengisi `archivedAt`. Tahun folder Archive dihitung dari tahun tindakan ini.
8. `POST /api/v1/projects/:id/restore` (`US-22`, `BR-39`) — **Role: `OWNER` saja**
   - Body: `{ status: "PERSIAPAN" | "BERJALAN" }`. Memulihkan project ke status pilihan Owner dan mengosongkan penanda waktu arsip/selesai agar project keluar dari Archive.
9. `GET /api/v1/projects/archive` (`US-22`, `BR-39`) — **Role: `OWNER`, `ADMIN`**
   - Query opsional `year?`; tahun selesai otomatis berasal dari `completedAt`, tahun arsip manual dari `archivedAt`. Data bersifat baca saja.

### 3.4 Modul Fase 2

#### Pembayaran global — Owner saja (`US-17`, `BR-36`)
- `GET/POST /api/v1/payments/people` mengelola daftar Freelance/Agent `{ type, name, phone? }` tanpa relasi project.
- `GET/POST /api/v1/payments/people/:personId/records` mengelola banyak catatan `{ status, amount, recordDate, dueDate?, proof? }`.
- `PATCH /api/v1/payments/records/:id` mengubah catatan yang ada. Bukti opsional hanya JPG/PNG maks. 2 MB. Akses role lain `403 FORBIDDEN`.

#### Drawing, Dokumen Keluar, dan Comms
- `GET/POST /api/v1/projects/:projectId/drawings` mengambil galeri / mengunggah Drawing `{ storedFileId }`; `POST /api/v1/drawings/:id/archive` mengarsipkan. Semua role internal dapat melihat project yang diizinkan; hanya Owner dapat unggah/arsip. JPG/PNG/WebP setelah kompresi, maks. 4 MB (`BR-32`, `BR-33`).
- `GET/POST /api/v1/projects/:projectId/documents` mengelola file kategori `{ type: "QUOTATION" | "BAST" | "INVOICE", file }`; `DELETE /api/v1/documents/:id` menghapus permanen. Owner saja, PDF/Word/Excel maks. 5 MB (`BR-34`).
- `GET /api/v1/projects/:projectId/comms` dapat dibaca semua role internal; Supervisor/Site Manager hanya pada project penugasan. `POST /api/v1/projects/:projectId/comms` dan `PATCH /api/v1/comms/:id` hanya untuk `OWNER`/`ADMIN`. Respons GET menyertakan nama, MIME, ukuran, waktu unggah asli, dan path privat untuk lampiran bila tersedia. Maksimal satu lampiran PDF/Word/Excel maks. 5 MB (`BR-35`).

#### Export PDF — Owner/Admin (`US-21`, `BR-37`, `BR-38`)
- `GET /api/v1/exports/monthly-report-pdf?projectId=...&month=YYYY-MM` membuat PDF satu project/bulan dengan empat metrik per area: hari wajib lapor, tepat waktu, terlambat, belum lapor. Tidak ada persentase kepatuhan atau narasi tambahan.
- `GET /api/v1/exports/daily-report-range-pdf?projectId=...&fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD` membuat PDF laporan lengkap beserta foto untuk maksimum 7 hari kalender; area/tanggal kosong ditandai “Belum lapor”. Rentang lebih panjang menghasilkan `400 DATE_RANGE_TOO_LONG`.
- Supervisor ditolak `403 FORBIDDEN`; PDF dibuat saat diminta dan tidak disimpan permanen.

#### Upload file fase 2
- `POST /api/v1/office/uploads/sessions` menerima salah satu body berikut:
  - `{ purpose: "payment-proof", payeeId, file: { fileName, contentType, fileSizeBytes } }`
  - `{ purpose: "drawing", projectId, file: { fileName, contentType, fileSizeBytes } }`
  - `{ purpose: "project-document", projectId, type: "QUOTATION" | "BAST" | "INVOICE", file: { fileName, contentType, fileSizeBytes } }`
  - `{ purpose: "comms-attachment", projectId, file: { fileName, contentType, fileSizeBytes } }`
- Untuk purpose Fase 2, `OWNER`/`ADMIN` dapat membuat sesi lampiran Comms; purpose lain tetap mengikuti role yang ditetapkan modulnya. Backend memastikan penerima/project tersedia dan project belum selesai/diarsipkan, menolak MIME yang tidak didukung (`400 UNSUPPORTED_FILE_TYPE`), serta menerapkan batas ukuran: bukti pembayaran 2 MB JPG/PNG, Drawing 4 MB JPG/PNG/WebP, dokumen dan lampiran Comms 5 MB PDF/Word/Excel (`413 FILE_TOO_LARGE`). Lampiran Comms tetap dibatasi oleh scope project untuk role field.
- Response `201`: `{ storedFileId, uploadSessionId, chunkSizeBytes: 4194304, expiresAt, fileName, contentType, fileSizeBytes }`. FE mengirim chunk ke endpoint sesi; backend tidak mengembalikan Drive file ID, OAuth token, atau URI resumable. `StoredFile` baru dapat dikaitkan ke data domain setelah completion terverifikasi dan statusnya `READY`.

---

### 3.5 Modul: Area & Penugasan Supervisor (`/api/v1/projects/:projectId/areas` & `/api/v1/areas`)
- **File BE**: `src/features/area/area.route.ts` | **File FE**: `src/lib/api/area.api.ts`, `src/types/api/area.types.ts`

1. `GET /api/v1/projects/:projectId/areas` (`US-05`, `BR-03`, `BR-08`) — **Role: `OWNER`, `ADMIN`, `SUPERVISOR`**
   - Mengembalikan daftar area dalam project beserta `activeAssignment` saat ini. `SUPERVISOR` difilter hanya areanya (`BR-03`).
2. `POST /api/v1/projects/:projectId/areas` (`US-05`, `AC-05.1`, `BR-08`, `BR-13`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ code: string, name: string, initialSupervisorId: string, startDate: "YYYY-MM-DD" }`
   - Transaksi atomik membuat `Area` + `AreaAssignment` aktif awal (`endDate = null`).
   - Supervisor yang sudah aktif di area/project lain dapat ditugaskan lagi; `AreaAssignment` memisahkan setiap penugasan. Backend memastikan tiap area tetap maksimal memiliki satu supervisor aktif (`BR-08`, `BR-09`).
3. `PATCH /api/v1/areas/:areaId` (`US-05`, `BR-13`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ code?, name? }`
4. `POST /api/v1/areas/:areaId/assignments` (`US-24`, `AC-24.1`, `BR-08`, `BR-09`, `BR-10`) — **Role: `OWNER`, `ADMIN`**
   - **Fungsi**: Menugaskan atau mengganti supervisor aktif suatu area. Supervisor yang sama boleh memegang beberapa area/project.
   - Body: `{ supervisorId: string, effectiveStartDate: "YYYY-MM-DD" }`
   - Transaksi Atomik:
     1. Jika ada penugasan aktif (`endDate IS NULL`), tutup dengan `endDate = effectiveStartDate - 1 hari` (atau tanggal berhenti sesuai aturan `BR-10`).
     2. Buat record `AreaAssignment` baru dengan `startDate = effectiveStartDate`, `endDate = null`.
     3. Laporan lama tetap terikat pada `supervisorId` sebelumnya (`BR-10`).
5. `GET /api/v1/areas/:areaId/assignments` (`US-06`, `BR-10`) — **Role: `OWNER`, `ADMIN`**
   - Response `200`: Riwayat kronologis penugasan supervisor pada area tersebut.

---

### 3.6 Modul: Google Drive Resumable Upload & Private File Content
- **File BE**: `src/features/upload/upload.route.ts` | **File FE**: `src/lib/api/upload.api.ts`, `src/types/api/upload.types.ts`

1. `POST /api/v1/field/uploads/sessions` (`US-08`, `US-09`, `BR-03`, `BR-10`, `BR-16`, `BR-41`) — **Role: `SUPERVISOR`**
   - Body: `{ reportSessionId: string (uuid), areaId: string, reportDate: "YYYY-MM-DD", file: { fileName, contentType, fileSizeBytes } }`. `reportSessionId` berasal dari `POST /reports/upload-sessions`; satu sesi aplikasi dapat memuat hingga 10 foto.
   - Guard: verifikasi kepemilikan user, area, tanggal, dan status sesi; validasi jumlah `1..10`, tipe gambar, signature aktual, dan ukuran maksimal 5 MB.
   - Response `201`: `{ storedFileId, uploadSessionId, chunkSizeBytes: 4194304, expiresAt }`. Masa berlaku sesi aplikasi mengikuti batas 24 jam; URI Drive resumable dienkripsi dan tidak dikirim ke FE.
2. `POST /api/v1/office/uploads/sessions` (`US-31`, `BR-32`..`BR-36`, `BR-41`) — **Role: `OWNER`**
   - Body: `{ purpose, payeeId? | projectId?, type? | direction?, file: { fileName, contentType, fileSizeBytes } }` untuk `payment-proof`, `drawing`, `project-document`, atau `comms-attachment`.
   - Guard: validasi role, tujuan domain, MIME, ukuran, serta signature aktual sesuai batas tiap modul. Response memakai bentuk yang sama dengan endpoint Field.
3. `PUT /api/v1/{field|office}/uploads/sessions/:uploadSessionId/chunks` (`BR-41`) — **Role: pemilik sesi yang berwenang**
   - Header: `Content-Type: application/octet-stream`, `Content-Range: bytes {start}-{end}/{total}`; Body: chunk biner mentah, maksimal 4 MiB. Chunk non-final berukuran kelipatan 256 KiB; chunk terakhir boleh lebih kecil.
   - Backend memeriksa `storedFileId`, purpose, pemilik, offset aktual, dan masa berlaku, lalu meneruskan chunk ke URI resumable Drive yang didekripsi hanya di memori. Response `200`: `{ nextOffsetBytes, status }`.
4. `GET /api/v1/{field|office}/uploads/sessions/:uploadSessionId` (`BR-41`) — **Role: pemilik sesi**
   - Mengembalikan `{ status, nextOffsetBytes, totalBytes, expiresAt }`; digunakan untuk resume setelah timeout atau reload. FE tetap meminta ulang file lokal bila browser tidak lagi memiliki objek file.
5. `POST /api/v1/{field|office}/uploads/sessions/:uploadSessionId/complete` (`BR-41`) — **Role: pemilik sesi**
   - Backend meminta status sesi Drive, memeriksa file ID, parent folder, MIME, dan ukuran terhadap metadata yang disahkan saat init. Hanya jika valid, satu transaksi DB mengubah `StoredFile` menjadi `READY` dan sesi menjadi `COMPLETED`.
   - Response `200`: `{ storedFileId, fileName, contentType, fileSizeBytes, uploadedAt }`.
6. `DELETE /api/v1/{field|office}/uploads/sessions/:uploadSessionId` (`BR-41`) — **Role: pemilik sesi / role modul**
   - Membatalkan sesi, menjadwalkan hapus file sementara bila Drive sudah membuatnya, dan menandai cleanup untuk retry jika provider gagal. Operasi idempoten.
7. `GET /api/v1/files/:storedFileId/content` (`US-31`, `BR-03`, `BR-34`..`BR-36`, `BR-41`) — **Role sesuai pemilik entitas dan scope**
   - Backend menemukan referensi domain, mengevaluasi RBAC/scope, lalu men-stream `files.get(alt=media)` dari Google Drive. Response biner mengatur `Content-Type`, `Content-Disposition`, dan `X-Content-Type-Options: nosniff`; tidak ada `webViewLink`/URL Drive pada response.
   - FE meminta konten menggunakan Axios dengan Bearer token dan membuat Blob URL untuk preview/unduh. URL sementara tersebut dicabut setelah komponen/unduhan selesai.

---

### 3.7 Modul: Laporan Harian & Kunci Bertahap (`/api/v1/reports`) — kontrak sebelum Paket A

> Bagian ini menyimpan spesifikasi historis kunci laporan. Untuk Paket A gunakan kontrak Laporan Harian dan Revisi pada Addendum API di awal dokumen; endpoint unlock dan error kunci tidak digunakan.
- **File BE**: `src/features/report/report.route.ts` | **File FE**: `src/lib/api/report.api.ts`, `src/types/api/report.types.ts`

1. `GET /api/v1/reports/my-areas-status` (`US-07`, `US-10`, `AC-07.1`, `AC-10.1`, `BR-11`, `BR-20`) — **Role: `SUPERVISOR`**
   - Mengembalikan setiap area yang dipegang supervisor saat ini beserta kalkulasi *derived state*:
     - `pendingDates`: daftar tanggal wajib lapor (setelah mengecualikan `routineHolidays` & memperhitungkan `ReportUnlock`) berurutan **dari tanggal terlama ke terbaru** (`BR-20`).
     - `nextRequiredDate`: tanggal paling awal yang wajib diisi sebelum tanggal berikutnya terbuka.
     - `todayDate`: tanggal hari ini menurut `project.timezone`.
     - `isTodayLocked`: `boolean` (`true` jika masih ada tanggal wajib lapor `< todayDate` yang belum `SUBMITTED`).
     - Tidak ada `draftReportId`; tanggal yang belum memiliki laporan terkirim direpresentasikan sebagai kewajiban yang belum selesai.
2. `GET /api/v1/reports` (`US-12`, `US-13`, `BR-02`, `BR-03`) — **Role: `OWNER`, `ADMIN`, `SUPERVISOR`**
   - Query: `page?`, `pageSize?`, `projectId?`, `areaId?`, `supervisorId?`, `reportDate?`, `dateFrom?`, `dateTo?`, `status?` (`SUBMITTED`), `reportType?` (`WORK|NO_WORK`), `isLate?`, `sortBy?`, `sortOrder?`. Semua laporan yang tersimpan berstatus `SUBMITTED`; tidak ada filter/status draft. Filter `isLate` diterapkan backend dengan membandingkan `submittedAt` terhadap cutoff pukul 17:00 pada `reportDate` di zona project; kolom flag tidak disimpan.
   - Scope: Jika `SUPERVISOR`, backend selalu menetapkan `supervisorId` ke ID akun aktif dan mengabaikan override query. Area juga harus memiliki rekam penugasan Supervisor tersebut. Dengan begitu, Riwayat berisi semua laporan yang ia buat, termasuk laporan dari penugasan yang telah berakhir; laporan Supervisor lain tidak tampil (`BR-03`, `US-29`).
   - Sebelum merespons, backend secara idempoten mengisi `archivedAt` untuk laporan `SUBMITTED` yang tanggal bisnisnya telah lewat menurut zona waktu project, pada scope request. `isLate` dihitung dari `submittedAt` terhadap cutoff project dan tidak dibaca dari flag database. Jika terlambat, response memuat `lateLabel: "Diunggah terlambat"` (`BR-23`, `BR-25`).
   - Response `200`: `PaginatedResponse<DailyReportListItem>` termasuk `isLate`, `lateLabel`, dan `archivedAt`.
3. `GET /api/v1/reports/:id` (`US-13`, `AC-07.1`, `BR-03`, `BR-26`..`BR-28`) — **Role: `OWNER`, `ADMIN`, `SUPERVISOR`**
   - Scope: `SUPERVISOR` boleh membaca laporan yang dibuat oleh akun sendiri, termasuk setelah penugasan berakhir, atau laporan pada area yang masih/ pernah ditugaskan kepadanya. Laporan area lain ditolak `403 AREA_SCOPE_FORBIDDEN` (`BR-03`).
    - Response `200`: Detail lengkap laporan (foto dengan `{ storedFileId, contentPath, fileName, contentType, fileSizeBytes, caption, takenAt, uploadedAt }`; `contentPath` menunjuk ke `GET /api/v1/files/:storedFileId/content`, bukan URL Drive; paraf `signedByName` + `signedByTitle` + `submittedAt` tanpa kolom `"Diketahui"`; `isLate`, `lateLabel: "Diunggah terlambat" | null`, `isRevised`, dan daftar `revisions`). `uploadedAt` berasal dari completion yang diverifikasi backend. Backend menjalankan pemrosesan arsip lazy untuk laporan dalam scope terkait (`BR-23`, `BR-25`).
4. `POST /api/v1/reports/submit` (`US-08`, `US-09`, `AC-08.1`..`AC-10.1`, `BR-13`..`BR-21`, `BR-26`) — **Role: `SUPERVISOR`**
   - Membuat laporan langsung berstatus `SUBMITTED`; tidak ada endpoint simpan/perbarui draft atau transisi dari `DRAFT`.
    - Body: `{ sessionId, areaId, reportDate: "YYYY-MM-DD", reportType: "WORK" | "NO_WORK", progressText?, obstaclesText?, tomorrowPlanText?, weather?, workerCount?, noWorkReason?, locationText?, photos: Array<{ storedFileId, caption?, sortOrder, takenAt? }> }`. Foto wajib 1–10, sudah berstatus `READY`, dan terikat ke sesi upload laporan milik Supervisor/area/tanggal yang sama; `takenAt` dapat kosong jika EXIF tidak tersedia/valid (`BR-16`, `BR-23`, `BR-41`).
   - Guard: verifikasi kepemilikan/scope upload session, penugasan aktif (`BR-10`), kunci bertahap (`BR-20` → `423 PREVIOUS_DATE_REPORT_LOCKED`), jumlah dan kelengkapan field menurut tipe laporan (`BR-15`, `BR-16`, `BR-19`), serta keunikan area/tanggal (`409 REPORT_ALREADY_EXISTS`).
   - Proses server atomik: buat laporan `SUBMITTED`, nomor unik (`BR-13`), metadata foto termasuk waktu unggah, `submittedAt`, label keterlambatan menurut cutoff zona project (`BR-18`, `BR-21`, `BR-23`), paraf otomatis (`BR-26`), dan `archivedAt` bila tanggal bisnis sudah lampau (`BR-25`).
   - Pengiriman ulang untuk area/tanggal yang sudah terkirim oleh Supervisor yang sama mengembalikan detail laporan yang sudah ada; duplikat lain ditolak.
   - Response `201`: `DailyReportDetail` dengan status `SUBMITTED`.
5. `POST /api/v1/reports/upload-sessions` (`US-08`, `US-09`, `BR-10`, `BR-16`) — **Role: `SUPERVISOR`**
   - Body: `{ areaId, reportDate: "YYYY-MM-DD" }`; membuat sesi unggah sementara yang dibatasi ke Supervisor, area, dan tanggal tersebut.
    - Response `201`: `{ sessionId, expiresAt }`. `sessionId` diteruskan saat membuat sesi file pada `/api/v1/field/uploads/sessions` dan saat final submit. Sesi yang kedaluwarsa dibersihkan melalui proses cleanup.
6. `POST /api/v1/reports/:id/submit` — **Dihapus dari kontrak Supervisor**. Laporan baru selalu dibuat melalui `POST /api/v1/reports/submit` dan tidak memakai ID draft.
7. `PATCH /api/v1/reports/:id/revise` (`US-14`, `AC-14.1`, `BR-02`, `BR-24`, `ADR-05`) — **Role: `OWNER` SAJA**
   - Guard: `ADMIN` dan `SUPERVISOR` ditolak `403 REPORT_LOCKED_AFTER_SUBMIT` (`BR-02`, `BR-24`). Laporan harus berstatus `SUBMITTED`.
   - Body: `{ changeSummary: string (min 3), progressText?, obstaclesText?, tomorrowPlanText?, weather?, workerCount?, noWorkReason?, locationText?, photos?: [...] }`
   - Proses Server Atomik (`$transaction`):
     1. Ambil state laporan + daftar `ReportPhoto` saat ini dan simpan sebagai `previousSnapshotJson` pada baris baru `ReportRevision` dengan `revisionNo = report.revisionNo + 1` (`ADR-05`).
     2. Perbarui isi laporan, set `isRevised = true`, `revisionNo + 1`, `revisedAt = now()`, `revisedById = ownerId`.
   - Response `200`: `DailyReportDetail` (beserta riwayat `revisions` terbaru).
8. `POST /api/v1/reports/areas/:areaId/unlock` (`US-25`, `AC-25.1`, `BR-22`) — **Role: `OWNER`, `ADMIN`**
   - Body: `{ unlockedThroughDate: "YYYY-MM-DD" }`; alasan tidak diwajibkan.
   - Backend menghitung tunggakan dari tanggal wajib lapor (mengabaikan hari libur rutin) dan hanya mengizinkan aksi bila tunggakan melewati 3 hari kerja wajib. Sebelum ambang, kembalikan `409 UNLOCK_THRESHOLD_NOT_REACHED`; supervisor mendapat `403 FORBIDDEN`.
   - Simpan batas tanggal pada `ReportUnlock`; supervisor tetap harus mengisi tanggal tertua lebih dahulu sampai `unlockedThroughDate` (`BR-20`, `BR-22`). UI hanya menampilkan status/hasil API.
   - Response `201`: `ReportUnlockRecord`

9. `GET /api/v1/reports/archive` (`US-26`, `AC-26.1`, `BR-25`) — **Role: `OWNER`, `ADMIN`**
   - Query: `page?`, `pageSize?`, `projectId?`, `areaId?`, `dateFrom?`, `dateTo?`, `sortBy?`, `sortOrder?`.
   - Backend menjalankan update idempoten terbatas scope: laporan `SUBMITTED` yang `reportDate`-nya telah lewat menurut zona waktu project mendapat `archivedAt` bila belum ada. Tanggal tanpa laporan tidak pernah diarsipkan. Tidak ada cron job.
   - Response `200`: `PaginatedResponse<ArchivedDailyReportListItem>`; detail laporan dibuka melalui `GET /api/v1/reports/:id`.
   - Akses role lain ditolak `403 FORBIDDEN`; penghapusan permanen laporan tidak tersedia (`BR-25`).

---

### 3.8 Modul: Dashboard Monitoring (`/api/v1/dashboard`)
- **File BE**: `src/features/dashboard/dashboard.route.ts` | **File FE**: `src/lib/api/dashboard.api.ts`, `src/types/api/dashboard.types.ts`

1. `GET /api/v1/dashboard/summary` (`US-12`, `AC-11.1`, `BR-11`, `BR-18`, `BR-20`, `BR-22`) — **Role: `OWNER`, `ADMIN`**
   - Query: `projectId?`, `date?: "YYYY-MM-DD"`, `statusFilter?: "ALL" | "UNREPORTED" | "LATE" | "OVERDUE_GT_3_DAYS"`
   - Response `200`: Ringkasan metrik + daftar status per area pada tanggal target (status `TERKIRIM`, `TERLAMBAT`, `BELUM_LAPOR`, `LIBUR_RUTIN`), `overdueBusinessDaysCount`, `isOverdueMoreThan3Days`, `oldestOverdueDate`, serta identitas supervisor aktif.
2. `GET /api/v1/dashboard/supervisor-lateness` (`US-12`, `BR-21`) — **Role: `OWNER`, `ADMIN`**
   - Query: `dateFrom?`, `dateTo?`, `projectId?`
   - Response `200`: Rekap jumlah laporan tepat waktu vs terlambat (`isLate = true`) per `supervisorId` (`BR-21`).

---

### 3.9 Modul: Export PDF On-Demand (`/api/v1/exports`)
- **File BE**: `src/features/pdf-export/pdf-export.route.ts` | **File FE**: `src/lib/api/pdf-export.api.ts`

1. `GET /api/v1/exports/daily-report-pdf` (`US-27`, `AC-27.1`, `AC-27.2`, `BR-27`..`BR-31`, `ADR-03`) — **Role: `OWNER`, `ADMIN`**
   - Guard: `SUPERVISOR` ditolak `403 FORBIDDEN` (`BR-29`).
   - Query (Zod): `{ projectId: string (uuid), date: "YYYY-MM-DD" }`
   - Proses:
     1. Proses pengarsipan lazy untuk laporan eligible pada project/tanggal tersebut; ambil seluruh area aktif yang wajib lapor pada tanggal itu beserta laporannya, termasuk laporan yang sudah terarsip (`BR-25`, `BR-30`). Hari libur rutin tidak termasuk tanggal wajib lapor (`BR-11`).
     2. Jika sedikitnya satu area wajib belum memiliki laporan `SUBMITTED`, kembalikan `409 DAILY_REPORTS_INCOMPLETE` dengan daftar area yang belum lengkap; PDF tidak dibuat dan tidak ada placeholder area kosong.
     3. Setelah pemeriksaan kelengkapan lolos, lakukan dynamic import `pdfmake` dan font di backend. Dependency tidak masuk bundle frontend dan tidak dimuat untuk request lain atau sebelum guard lolos.
      4. Unduh & resize foto bertahap melalui Google Drive adapter setelah scope laporan lolos, lalu render halaman laporan lengkap menggunakan Template Opsi A (A4, kepala biru), tanpa kolom `"Diketahui"`, header tetap `ARCHISTUDIO`. PDF hanya keluaran opsional dan tidak disimpan permanen (`BR-27`..`BR-31`).
   - Response `200`: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="LH-{PROJECT_CODE}-{YYYYMMDD}.pdf"`.

## 4. Addendum — Canonical API Namespace Office/Field dan Cutover Storage Google Drive (26 November 2026)

> Bagian 3 mempertahankan kontrak domain yang ada serta mendefinisikan API storage Google Drive yang baru. Path Office/Field kanonis ada di tabel ini; path domain tanpa namespace pada Bagian 3 dapat menjadi alias kompatibilitas sementara dengan payload dan guard yang sama. Endpoint storage lama bertanda tangan dihapus saat cutover.

### 4.1 Endpoint Bersama
| Method / Path | Akses |
| :--- | :--- |
| `GET /api/v1/health` | Publik |
| `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh` | Publik |
| `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` | Authenticated user |
| `GET /api/v1/files/:storedFileId/content` | Authenticated user; RBAC dan scope domain diperiksa sebelum konten di-stream |

### 4.2 Office API — `OWNER` dan `ADMIN`
| Domain | Path kanonis | Scope role |
| :--- | :--- | :--- |
| Anggota | `/api/v1/office/users/**` | Owner/Admin; batas pengelolaan Admin tetap sesuai `BR-01` dan `BR-02` |
| Project | `/api/v1/office/projects`, `/options`, `/:id`, `/archive`, `/:id/complete`, `/:id/archive`, `/:id/restore` | Owner/Admin untuk baca dan kelola; lifecycle sesuai aturan Owner-only |
| Area | `/api/v1/office/projects/:projectId/areas/**`, `/api/v1/office/areas/:areaId/**` | Owner/Admin; assignment dan riwayat tetap mengikuti `BR-08`..`BR-10` |
| Laporan | `/api/v1/office/reports`, `/archive`, `/:id`, `/:id/revise`, `/areas/:areaId/unlock` | Owner/Admin; revisi terkirim tetap khusus Owner (`BR-24`) |
| Dashboard | `/api/v1/office/dashboard/summary`, `/supervisor-lateness` | Owner/Admin |
| Export PDF | `/api/v1/office/exports/**` | Owner/Admin (`BR-29`) |
| Drawing | `/api/v1/office/projects/:projectId/drawings`, `/api/v1/office/drawings/:id/archive` | Baca mengikuti project scope; tulis/arsip Owner |
| Dokumen dan Comms | `/api/v1/office/projects/:projectId/documents/**`, `/api/v1/office/documents/:id`, `/api/v1/office/projects/:projectId/comms/**`, `/api/v1/office/comms/:id` | Dokumen Owner-only; Comms dapat dibaca semua role dalam project scope dan hanya Owner/Admin yang dapat membuat atau mengubah |
| Pembayaran dan upload bisnis | `/api/v1/office/payments/**`, `/api/v1/office/uploads/sessions/**` | Owner-only untuk purpose Fase 2; tujuan, tipe, ukuran, dan sesi upload divalidasi backend (`BR-41`) |

Semua suffix method, query, dan body pada path di atas mengikuti kontrak modul Bagian 3. Route adapter Office tidak boleh melewati guard yang lebih ketat di feature router/service.

### 4.3 Field API — Supervisor dan Site Manager
| Domain | Path kanonis | Scope role |
| :--- | :--- | :--- |
| Project | `GET /api/v1/field/projects`, `/options`, `/:id` | Project dengan penugasan aktif pengguna; Site Manager juga dapat ditugaskan langsung pada project (`BR-03`, `BR-40`) |
| Area | `GET /api/v1/field/projects/:projectId/areas` | Hanya area pada scope tugas pengguna |
| Drawing | `GET /api/v1/field/projects/:projectId/drawings` | Baca hanya pada project yang boleh diakses |
| Kewajiban laporan | `GET /api/v1/field/reports/my-areas-status` | Area dan penugasan pengguna aktif |
| Laporan | `GET /api/v1/field/reports`, `GET /:id`, `POST /submit`, `POST /upload-sessions` | Supervisor dan Site Manager memakai scope laporan yang sama; laporan dan foto hanya dalam project/area yang ditugaskan. Submit hanya pada area dan tanggal penugasan (`BR-03`, `BR-10`) |
| Upload laporan | `/api/v1/field/uploads/sessions/**` | Sesi hanya untuk foto milik Supervisor/Site Manager, area, dan tanggal yang sama; chunk diteruskan backend ke Google Drive (`BR-41`) |
| Comms Project | `/api/v1/field/projects/:projectId/comms/**`, `/api/v1/field/comms/:id` | Semua role dapat membaca dalam scope project; hanya Owner/Admin dapat membuat atau mengubah Comms |

Field tidak menyediakan Archive Office, unlock, revisi Owner, dashboard monitoring Office, atau export PDF. Comms tersedia baca saja sesuai scope project.

### 4.4 Router Composition dan Kompatibilitas
- `src/routes/index.ts` memasang `officeApiRouter` dan `fieldApiRouter` pada prefix masing-masing. Router permukaan memiliki guard role, lalu memasang adapter route domain yang tipis.
- Adapter route memakai controller/service/repository domain yang ada. Logika bisnis, validasi, transaksi, envelope, dan error codes tidak diduplikasi atau diubah.
- Path domain tanpa namespace pada Bagian 3 dapat dipertahankan sebagai alias sementara selama cutover Office/Field; alias tidak mengurangi atau memperluas role/scope. FE baru hanya memakai path kanonis Bagian 4.
- Endpoint upload langsung bertanda tangan (`/uploads/sign`, `/view-urls`, dan direct object-storage `PUT`) dihapus saat cutover. Seluruh upload memakai sesi Field/Office dan chunk ke backend; konten file hanya diakses melalui endpoint konten terautentikasi. Tidak ada URL Drive atau token OAuth yang dikirim ke FE.
- Hapus alias domain setelah deployment FE memakai path baru dan log akses menunjukkan tidak ada pemanggilan lama. Endpoint storage tidak memiliki alias signed URL.
- `/api/v1/auth/**` dan endpoint konten file berada pada router bersama di luar namespace Office/Field; endpoint konten selalu memeriksa RBAC dan scope entitas.

Site Manager kini role produk dengan hak dan scope pada Addendum API Paket A; pernyataan provisional pada kontrak lama ini tidak berlaku.

Traceability: `US-04`, `US-05`, `US-06`, `US-23`, `AC-04.1`, `AC-05.1`, `AC-06.1`, `AC-23.1`, `BR-03`, `BR-08`..`BR-10`, `BR-24`, `BR-29`, `BR-32`..`BR-40`, `NFR-03`.
