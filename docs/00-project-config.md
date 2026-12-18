# 00 — Konfigurasi proyek aktif

**Pembaruan eksekusi 18 Desember 2026:** generate dan satu migrasi pending berhasil dijalankan setelah persetujuan pengguna. Seluruh 33 folder siap, 115 file dipindahkan dan 115 di-rename; verifikasi akhir bersih, dicatat pada [laporan eksekusi database dan Drive](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md). Bagian gate awal di bawah merupakan riwayat sebelum persetujuan. Worker persisten hosting dan role Developer tetap belum diaktifkan.

## Worker storage — implementasi lokal 18 Desember 2026

`storage:worker` / `storage:worker:start` adalah proses provisioning terpisah dari API, memakai env BE yang sama; tidak ada secret frontend baru. Host persisten atau scheduler drain otomatis harus disiapkan sebelum aktivasi. Prisma generate/migrate menunggu persetujuan pengguna. Lihat [runbook](runbooks/drive-folders-and-naming.md).

## Paket laporan SM/SPV - 14 Desember 2026

Perubahan ini tidak menambah package, kolom, migrasi atau seed. FE memakai `lottie-web` existing melalui dynamic import dan asset lokal `/animations/sm-report-upload.json`; animasi upload SM terpisah dari splash login Fields. Backend memakai Prisma untuk filter batch dengan SQL row lock existing.

Verifikasi dari masing-masing repo: `npm run typecheck`; FE `npm test`; BE `npx vitest run --maxWorkers=4` dan `npm run typecheck:scripts`. Lint file terkait dan `git diff --check` juga wajib bersih. Worker BE dibatasi untuk menghindari timeout render PDF akibat persaingan resource; ekspektasi/timeout tes tidak dilonggarkan.

Uji browser FE memakai server development port 3000, Chrome Windows pada lokasi standar dan `puppeteer-core` yang sudah tersedia di lingkungan uji: jalankan `node tests/browser/sm-upload-browser-check.mjs`, lalu `node tests/browser/sm-upload-advanced-check.mjs`. Script pertama menghasilkan screenshot yang dipakai sebagai file foto valid oleh script kedua. Semua API browser dicegat fixture; hasil berada di workspace `../output/sm-upload-flow/` dan bukan data aplikasi nyata.

Status source 9 Desember 2026, perubahan unggah/laporan pada branch `fix/upload-report-hardening`. Repositori Git terpisah berada di `be/` (Express 5, TypeScript, Prisma 6, PostgreSQL) dan `fe/` (Next.js 16 App Router, React 19, TypeScript). Workspace induk dan `docs/` di induk bukan bagian dari kedua repo Git. `package-lock.json` adalah acuan versi terpasang; klaim lama bahwa seluruh dependency `latest` tidak berlaku.

## Struktur dan aturan

- BE: `src/core` (infrastruktur), `src/shared` (auth, files, uploads, policy dan baca bersama), `src/workspaces/office`, `src/workspaces/fields/supervisor`, `src/workspaces/fields/site-manager`.
- FE: `src/app` (route/layout), `src/core` (HTTP/auth/tipe dasar), `src/shared` (UI/presentasi), `src/workspaces` (fitur per role). Kontrak tipe dan controller tiap workspace sengaja tetap terpisah.
- BE memutuskan otorisasi, filter, urutan, kewajiban, status, cutoff dan agregasi. FE menangani interaksi, presentasi, validasi awal, dan draf lokal. Server memvalidasi ulang seluruh input.
- API publik melalui `/api/v1`. Untuk satu origin publik: FE `NEXT_PUBLIC_API_URL=/api/v1`, `API_PROXY_TARGET` hanya di server Next; BE `CORS_ORIGIN` sesuai origin FE. Produksi memerlukan HTTPS.

## Menjalankan dan memeriksa

Gunakan `.env.example` masing-masing repo untuk daftar variabel tanpa menyalin kredensial ke dokumentasi. Jalankan `npm ci`, kemudian dari `be/`: `npm run prisma:generate`, `npm run dev`, `npm test`, `npm run typecheck`, `npm run typecheck:scripts`, `npm run lint`, `npm run audit:boundaries`, `npm run build`. Dari `fe/`: `npm run dev`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. `prisma:migrate` mengubah database dan memiliki gate tersendiri pada [07](07-development-plan.md).

Folder `scripts/` digunakan untuk development/audit; baca README folder tersebut sebelum menjalankan skrip yang menyentuh database atau penyimpanan. Audit keamanan dan data demo perlu ditinjau ulang sebelum production. Jangan commit `.env`, output build, atau kredensial. Update docs lintas repo dalam dua commit yang berkaitan agar tim tidak menerima kontrak berbeda.

## Konfigurasi lingkungan yang relevan

| Repo | Variabel | Fungsi dan batas |
| --- | --- | --- |
| BE | `NODE_ENV`, `PORT`, `TRUST_PROXY`, `CORS_ORIGIN` | Mode server, listener, proxy tepercaya, daftar origin browser yang diizinkan. |
| BE | `DATABASE_URL`, `DIRECT_URL` | Koneksi runtime dan koneksi langsung migrasi; jangan diekspos melalui variabel `NEXT_PUBLIC_*`. |
| BE | `PG_POOL_MAX`, `PG_POOL_IDLE_TIMEOUT_MS`, `PG_POOL_CONNECTION_TIMEOUT_MS` | Pool pg singleton per proses; nilai default runtime ada di `src/core/config/env.config.ts`. |
| BE | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_DAYS` | Tanda tangan dan umur token. Produksi menolak secret default, secret sama, atau secret kurang dari 32 karakter. Default source: access 15 menit, refresh 30 hari. |
| BE | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`, `FILE_SESSION_ENCRYPTION_KEY` | Akses server ke Drive privat dan enkripsi URI sesi upload. |
| BE | `UPLOAD_CLEANUP_TOKEN` | Secret server-to-server legacy untuk `POST /api/v1/uploads/cleanup`, bukan credential browser. Maintenance Owner memakai cookie + CSRF; tidak memerlukan cron baru. |
| FE | `NEXT_PUBLIC_API_URL`, `API_PROXY_TARGET` | URL API yang dipakai browser (disarankan relatif `/api/v1`) dan tujuan proxy hanya di server Next.js. |

Nilai pada `.env.example` adalah contoh development. Source BE memiliki default lokal agar tes bisa berjalan, tetapi mode production menolak default penting; jangan memakai contoh sebagai kredensial production. Jangan menyalin `.env.local` atau hasil output audit yang berisi token ke dokumen.

## Perintah per repositori

| BE | Tujuan | FE | Tujuan |
| --- | --- | --- | --- |
| `npm run dev` | Server watch | `npm run dev` | Server Next development |
| `npm run prisma:generate` | Generate Prisma Client setelah schema berubah | `npm run build` | Build production Next |
| `npm run typecheck` | Typecheck source dan test | `npm run typecheck` | Typecheck FE |
| `npm run typecheck:scripts` | Typecheck script manual | `npm run lint` | Lint FE |
| `npm run lint` | Lint source, test, Prisma, scripts | `npm test` | Test Node bawaan |
| `npm run audit:boundaries` | Verifikasi batas layer/workspace | `npm run audit:knip` | Cari file/export tidak dipakai |
| `npm test` | Tes Vitest | `npm run start` | Jalankan output build |
| `npm run build` | Bersihkan `dist/`, lalu compile |  |  |

`npm run prisma:migrate` melakukan perubahan database dan tidak dijalankan hanya untuk pemeriksaan source. Lihat gate migrasi [04](04-database-erd.md) dan [07](07-development-plan.md). BE dan FE tidak berbagi package manager workspace; jalankan perintah dari folder repo masing-masing.

## Tata kelola dokumen dan Git

`be/docs` dan `fe/docs` adalah dokumen tim yang ikut Git. Folder `docs` pada workspace induk berada di luar kedua repo dan berperan sebagai arsip kerja. Setiap perubahan keputusan produk harus menyebut tanggal/sumber keputusan, mengubah PRD, desain, kontrak dan skenario uji yang relevan, lalu disalin ke kedua repo bila lintas sistem. Riwayat lama dipertahankan untuk penelusuran, tetapi diberi label arsip agar tidak diperlakukan sebagai pekerjaan aktif.

## Pembaruan unggah/laporan — 9 Desember 2026

Dependency gambar BE: `sharp` dan `heic-decode`, sudah tercatat di package/lockfile. Host harus mendukung worker_threads dan binary sharp yang sesuai platform; tidak memasang dependency ini di FE. Konfigurasi baru tidak memerlukan env production tambahan. `UPLOAD_TEST_DATABASE_URL` hanya untuk script PostgreSQL uji lokal, bukan konfigurasi runtime.

Migrasi integritas `202612090001_upload_integrity` diperlukan sebelum menjalankan kode baru. `prisma:migrate` menerapkan **semua** migrasi tertunda; periksa status dan migrasi UTC lama sebelum memilih target. Agen hanya menguji PostgreSQL lokal sementara; status migrasi operasional belum diverifikasi. Pengujian manual ditunda oleh pengguna. Lihat [implementasi](IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md) dan [rencana uji tim](UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md).
