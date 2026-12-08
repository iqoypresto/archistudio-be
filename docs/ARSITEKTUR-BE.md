# Peta arsitektur BE aktif

Snapshot 8 Desember 2026; [versi sebelum refactor](history/ARSITEKTUR-BE-2026-12-07.md) disimpan sebagai arsip dan memuat route/struktur lama.

```text
be/
├── src/app.ts, server.ts
├── src/core/           # config, errors, http, security, time, storage, pdf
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
