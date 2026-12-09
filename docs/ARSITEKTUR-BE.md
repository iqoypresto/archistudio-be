# Peta arsitektur BE aktif

Snapshot diperbarui 9 Desember 2026; [versi sebelum refactor](history/ARSITEKTUR-BE-2026-12-07.md) disimpan sebagai arsip dan memuat route/struktur lama.

```text
be/
├── src/app.ts, server.ts
├── src/core/           # config, database, errors, http, security, time, storage, pdf
├── src/shared/         # auth, files, uploads, reporting, finance, guards, projects
├── src/workspaces/
│   ├── router.ts        # /api/v1/health, auth, files, uploads, office, fields
│   ├── office/          # dashboard, project/area, reports, member, finance, payment, export
│   └── fields/
│       ├── supervisor/  # home, project/read, daily report, expense
│       └── site-manager/# home, project/read, weekly/urgent, SPV read, expense
├── prisma/schema.prisma, migrations/
├── scripts/            # utilitas development/audit, lihat README
└── tests/              # Vitest
```

`app.ts` memasang HTTP middleware dan `csrfProtection`; `workspaces/router.ts` memasang route bersama serta router per role. Router Office memerlukan akun Owner/Admin. Router Field masing-masing memerlukan SPV/SM. Service/repository memeriksa scope area/proyek sebelum data dibaca/diubah. Banyak service baca bersama berada di `shared`, sementara tindakan khusus role berada di workspace. Jangan menggabungkan controller antar-workspace tanpa rancangan yang disetujui.

Auth ada di `shared/auth`, cookie/JWT di `core/security`. Sesi tersimpan di `RefreshToken` sebagai hash refresh; setiap request authenticated membaca sesi dan akun aktif. CSRF wajib untuk mutasi browser. Perhitungan waktu laporan ada di `core/time/business-date.ts` dan `shared/reporting`; WIB menjadi batas bisnis. File privat dan upload berada di `shared/files` dan `shared/uploads`, adapter Drive di `core/storage`. Data disimpan dengan Prisma adapter pg; perubahan schema melalui migrasi bertahap.

Kontrak route yang dimount ada pada [05](05-api-contract.md), relasi data pada [04](04-database-erd.md), dan hasil audit pada [AUDIT-E2E](AUDIT-E2E-2026-12-08.md). `ReportUnlock` hanya residu schema. Folder `src/features` dan route `/field` yang ada pada snapshot lama sudah tidak menjadi arsitektur aktif.

## Peta dependensi dan startup

`src/server.ts` membuka listener serta menangani shutdown. `src/app.ts` membuat aplikasi Express tanpa membuka port sehingga test dapat mengimpor instance. Urutan middleware: trust proxy dari konfigurasi, Helmet, CORS credentials untuk origin yang didaftarkan, JSON body limit, Morgan, lalu `csrfProtection` pada `/api/v1`. Sesudah router, 404 dan global error handler menutup request.

```text
HTTP /api/v1
  -> workspaces/router.ts
     -> shared/auth, shared/files, shared/uploads
     -> workspaces/office/office.router.ts
     -> workspaces/fields/fields.router.ts
        -> supervisor/supervisor.router.ts
        -> site-manager/site-manager.router.ts
  -> route/guard -> controller/validate -> service/policy -> repository -> Prisma/Drive
  -> ResponseHelper atau error handler
```

Aturan impor dijaga ESLint dan `scripts/check-boundaries.cjs`: `core` adalah infrastruktur, `shared` berisi kemampuan yang benar-benar dipakai bersama, dan workspace menyimpan use case role. Kemiripan controller atau tipe antar-role tidak cukup untuk menggabungkannya; keputusan pengguna meminta rancangan eksplisit sebelum deduplikasi tersebut.

## Modul inti dan shared

| Folder | Tanggung jawab | Konsumen utama |
| --- | --- | --- |
| `core/config`, `core/http`, `core/errors` | Env, pool, validasi, pagination, respons/error, rate limit, logger | Semua route dan service. |
| `core/security`, `core/time` | JWT/cookie, bcrypt, WIB dan utilitas tanggal DATE | Auth, report, assignment, finance. |
| `core/storage`, `core/pdf` | Adapter Google Drive privat dan pemuatan PDF | Upload/file, export laporan. |
| `shared/auth` | Login, refresh, logout, CSRF, auth middleware dan session repository | Semua workspace. |
| `shared/projects`, `shared/guards` | Baca project/area, assignment helper, scope dan role policy | Office, SPV, SM. |
| `shared/reporting`, `shared/site-manager-reports` | Policy kewajiban SPV, report read, upload-session teknis, read laporan SM | Router lapangan dan Office. |
| `shared/finance` | Expense, agregasi, CSV, validasi dan repository | Finance SPV, SM, Office. |
| `shared/uploads`, `shared/files` | Upload bersama, otorisasi target, cleanup dan konten file privat | Seluruh role yang memiliki hak. |

## Modul workspace dan batas hak

- `workspaces/office`: dashboard, proyek/area, drawing, document, comms, laporan SPV/SM, finance baca/CSV, PDF, member, Freelance dan Agent payment. Parent router hanya Owner/Admin; beberapa route turun menjadi Owner saja.
- `workspaces/fields/supervisor`: home, proyek/area/drawing/comms baca, kewajiban dan submit laporan harian, expense SPV. Scope area ditentukan penugasan.
- `workspaces/fields/site-manager`: home, proyek/area baca, weekly/urgent, pembaca laporan SPV, expense baca/CSV. Beberapa area boleh aktif serentak.

Router menjadi pagar role awal. Service/repository dan guard file harus tetap memeriksa scope record. Misalnya, `GET /files/:id/content` tidak boleh hanya bergantung pada fakta user login; target file dan project/area juga dicek.

## Operasi kritis dan konsistensi

`shared/auth/auth.middleware.ts` memverifikasi access cookie lalu mencari sesi aktif dan akun DB; role dalam JWT bukan satu-satunya sumber izin. Refresh merotasi hash pada sesi yang sama; disable/reset/perubahan role mencabut sesi. CSRF dan Origin dicek sebelum mutasi. FE dapat meminta CSRF baru tetapi tidak menerima token auth mentah dalam JSON.

`shared/reporting/report-submission.policy.ts` memilih kewajiban SPV tertua dari kalender WIB dan rentang penugasan. `report-direct` mengecek lagi saat finalisasi transaksi agar klik UI atau request langsung tidak dapat melewati urutan. Keterlambatan dicatat; cutoff tidak mengunci pembuatan laporan. Weekly SM memiliki pembeda jenis, minggu Senin–Sabtu dan unique area/minggu. Assignment SPV memakai pemeriksaan overlap dan lock/recheck transaksi; SM assignment juga diserialkan per area.

`shared/uploads` mengelola create/chunk/complete/cancel untuk target berizin. Metadata tersimpan di `StoredFile`, URI sesi Drive dienkripsi, dan file tetap dibaca melalui route privat. Maintenance Owner ber-cookie/CSRF dipicu Dashboard terpisah; route secret legacy tetap tersedia, tanpa cron baru. Script pada `scripts/` tidak dijalankan otomatis oleh server; lihat README script sebelum menjalankan utilitas yang mungkin menulis DB.

## Sumber verifikasi

Tes BE menggunakan Vitest pada `tests/` dan pemeriksaan typecheck/lint/build/boundary. Verifikasi terbaru mencatat 38 file/164 tes lulus, ditambah race PostgreSQL lokal terisolasi. Ini bukan bukti koneksi PostgreSQL atau Drive production; gate E2E dijelaskan dalam [07](07-development-plan.md). Migrasi UTC tersedia namun belum diterapkan pada target DB audit.

## Modul baru perbaikan unggah/laporan

- `core/database`: runtime lease berbasis row/token/waktu DB dan retry transaksi aborted; tidak menggunakan advisory lock level sesi.
- `core/storage/image-capacity.ts`, `image-normalizer.ts`, `drive-write.adapter.ts`: decoder worker terbatas dan media PATCH pada Drive ID yang sama.
- `shared/uploads/upload-reservation.repository.ts`, `upload-init.service.ts`, `upload-complete.service.ts`, `upload-image.repository.ts`: reservasi sebelum Drive, intent checksum, READY sesudah normalisasi serta rekonsiliasi kegagalan acknowledgement.
- `shared/uploads/upload-lock.repository.ts`, `upload-cleaner.repository.ts`, `drive-storage-cleanup.service.ts`, `owner-maintenance.*`: parent/file lock, pemeriksaan referensi sebelum klaim dan cleaner batch terpisah dari Dashboard.
- `shared/reporting/report-scope-lock.repository.ts`, `report-schedule.repository.ts`, `report-finalize.repository.ts`: scope lock dan konteks tanggal/SQL kewajiban tertua sebelum commit atomik ReadCommitted.
- `workspaces/fields/supervisor/reports/report-work-item.repository.ts`, `report-area-status.repository.ts`: filter/count/paging dan kalender kewajiban di DB.
- `core/pdf/pdf-artifact.*`, `pdf-renderer.ts`, `workspaces/office/pdf-export/pdf-photo.helper.ts`: registry cache privat, worker renderer serta unduhan/normalisasi terbatas.

Trigger/constraint berada di migrasi SQL, lihat [ERD/integritas](04-database-erd.md). Pengujian Google Drive/staging belum dilakukan; jangan menafsirkan diagram modul sebagai bukti deployment.
