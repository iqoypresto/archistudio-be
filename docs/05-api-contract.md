# 05 — Kontrak API yang dimount

Base `/api/v1`; respons JSON umumnya `ResponseHelper` dengan `success`, `message`, `data` dan `meta` bila paginasi. Endpoint file, CSV dan PDF mengirim konten biner/teks. Detail payload, validasi, status dan error harus dibaca dari `*.validation.ts`, controller dan `core/errors/errors.ts`; tabel ini memetakan **route aktif**, bukan seluruh DTO lama.

| Namespace | Endpoint aktif utama | Akses |
| --- | --- | --- |
| `/health` | GET | publik |
| `/auth` | GET `csrf`, POST `login`, POST `refresh`, POST `logout`, GET `me` | `me` butuh sesi |
| `/files` | GET `/:storedFileId/content` | sesi dan izin target file |
| `/uploads` | POST `sessions`, GET `sessions/:id`, PUT `sessions/:id/chunks`, POST `sessions/:id/complete`, DELETE `sessions/:id` | sesi dan izin target |
| `/uploads` | POST `cleanup` | secret job internal; pengecualian CSRF browser |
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

Kesalahan penting: `401` untuk sesi tak sah/expired, `403 CSRF_INVALID` atau larangan role/scope, `409 PREVIOUS_REPORT_REQUIRED` bila melompati tanggal laporan tertua. Kode error rinci tetap ditentukan katalog BE. Tabel ini tidak menjanjikan endpoint revisi laporan atau file Excel `.xlsx`.
