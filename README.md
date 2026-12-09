# ArchiStudio Backend API (Express 5 + Prisma + PostgreSQL)

> Layanan RESTful API backend untuk sistem pelaporan proyek konstruksi ArchiStudio Internal Office, dioptimalkan untuk serverless environment (Node.js 20+ / Vercel Serverless / Railway).

Lihat [implementasi revisi arsitektur](docs/IMPLEMENTASI-REVISI-ARSITEKTUR.md) untuk kontrak cookie, namespace API, konfigurasi proxy dan gate migrasi.

---

## 🛠️ Stack Teknologi

- **Runtime**: Node.js 20+ (CommonJS mode)
- **Framework**: Express 5.x
- **Bahasa**: TypeScript 5.x (Strict mode, no `any`, no `@ts-ignore`)
- **Database & ORM**: PostgreSQL via Supabase Pooler + Prisma ORM 6.x
- **Autentikasi**: JWT Access Token (15 menit) + Refresh Token rotasi di database via cookie HttpOnly + CSRF, dengan pemeriksaan sesi DB setiap request
- **File Storage**: Google Drive API v3 melalui OAuth server-side dan resumable upload backend
- **PDF Generation**: `pdfmake` murni (Template Opsi A Klasik, Kepala Laporan Biru)
- **Validasi & Sanitasi**: Zod schemas
- **Logging**: Winston logger terpusat & Morgan HTTP logger

---

## 🏗️ Arsitektur 4-Layer Backend

Backend menerapkan pemisahan tanggung jawab yang ketat pada setiap modul fitur:

```text
src/
├── core/                         # Config, HTTP, errors, security, time, storage, PDF
├── shared/                       # Auth, files, uploads, guards, reporting, projects, finance
└── workspaces/
    ├── office/                   # Use case dan router Office
    └── fields/
        ├── supervisor/           # Use case dan router SPV
        └── site-manager/         # Use case dan router SM
```

1. **Route (`*.route.ts`)**: Mendaftarkan endpoint URL dan memasang middleware autentikasi serta guard RBAC (`AuthMiddleware.authorizeRoles`).
2. **Controller (`*.controller.ts`)**: Menerima request HTTP, memvalidasi input via Zod (`validate()`), memanggil Service, dan membungkus hasil dengan `ResponseHelper`.
3. **Service (`*.service.ts`)**: Menjalankan logika bisnis, mengevaluasi Business Rules (`BR-*`), melempar `ResponseError` berbasis katalog `AppErrors`, dan **tidak pernah memanggil `prisma.*` secara langsung**.
4. **Repository (`*.repository.ts`)**: Menangani interaksi langsung dengan database PostgreSQL menggunakan `prisma` client, membungkus mutasi multi-tabel dalam `prisma.$transaction`.

## Konfigurasi Google Drive

Isi `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan `GOOGLE_REFRESH_TOKEN` pada `.env` backend. Gunakan OAuth scope `https://www.googleapis.com/auth/drive.file`, lalu jalankan `npm run drive:setup-folder` untuk membuat folder privat aplikasi dan salin ID yang dicetak ke `GOOGLE_DRIVE_FOLDER_ID`. Buat `FILE_SESSION_ENCRYPTION_KEY` sebagai 32 byte acak dalam bentuk 64 karakter hex. Jangan kirim OAuth token ke frontend.

---

## ⚙️ Variabel Lingkungan (`.env`)

Salin file `.env.example` ke `.env` dan lengkapi variabel berikut:

```env
NODE_ENV="development"
PORT=4000
CORS_ORIGIN="http://localhost:3000"

# Supabase PostgreSQL (Transaction Pooler + Direct connection)
DATABASE_URL="postgresql://postgres.[REF]:[PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
DIRECT_URL="postgresql://postgres:[PASSWORD]@db.[REF].supabase.co:5432/postgres"

# Autentikasi JWT (cookie HttpOnly + CSRF)
JWT_ACCESS_SECRET="ganti-dengan-secret-acak-minimal-32-karakter-access"
JWT_REFRESH_SECRET="ganti-dengan-secret-acak-minimal-32-karakter-refresh"
JWT_ACCESS_EXPIRES_IN="15m"
JWT_REFRESH_EXPIRES_DAYS=30

# Google Drive (OAuth server-side)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REFRESH_TOKEN=
GOOGLE_DRIVE_FOLDER_ID=
FILE_SESSION_ENCRYPTION_KEY=<64-hex-characters>
UPLOAD_CLEANUP_TOKEN=
```

Aktifkan Google Drive API dan buat refresh token dengan scope `https://www.googleapis.com/auth/drive.file`. Jalankan `npm run drive:setup-folder`, lalu salin ID folder yang dicetak ke `GOOGLE_DRIVE_FOLDER_ID`. Buat `FILE_SESSION_ENCRYPTION_KEY` sebagai 32 byte acak dalam 64 karakter hex. `UPLOAD_CLEANUP_TOKEN` hanya untuk caller server-to-server lama. Browser Owner memanggil POST `/api/v1/uploads/maintenance/cleanup` dengan cookie + CSRF; tidak perlu membuat cron baru. Inventaris cron eksternal lama saat cutover.

---

## 📜 Skrip Perintah (Scripts)

| Perintah | Deskripsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server development dengan hot reload (`tsx watch src/server.ts`). |
| `npm run build` | Membersihkan `dist/`, lalu mengompilasi source terbaru. |
| `npm run start` | Menjalankan build produksi dari `dist/src/server.js`. |
| `npm run clean` | Menghapus output build lokal `dist/` dengan pembatasan path. |
| `npm run typecheck:scripts` | Memeriksa tipe skrip manual beserta import source-nya, tanpa menjalankannya. |
| `npm run typecheck` | Menjalankan pemeriksaan tipe TypeScript murni (`tsc --noEmit`). |
| `npm run lint` | Menjalankan pemeriksaan ESLint pada source, tests, Prisma, dan scripts. |
| `npm run test` | Menjalankan seluruh test suite unit & integrasi menggunakan Vitest. |
| `npm run prisma:generate` | Menghasilkan TypeScript Prisma Client berdasarkan `prisma/schema.prisma`. |
| `npm run prisma:migrate` | Menerapkan migrasi yang sudah ada tanpa reset schema (`prisma migrate deploy`), termasuk untuk Supabase bersama. |
| `npm run prisma:migrate:dev` | Membuat dan menerapkan migrasi saat development lokal; Prisma dapat meminta reset database. |
| `npm run prisma:seed` | Menjalankan seeding akun pengguna (`owner`, `admin`, `supervisor1`, `supervisor2`) dan sample data. |
| `npm run drive:setup-folder` | Membuat folder privat aplikasi di Google Drive dan mencetak ID-nya. |

---

## 🧪 Pengujian Otomatis

Verifikasi terakhir: **46 file, 199 tes** (9 Desember 2026). Cakupan meliputi autentikasi cookie/CSRF, pencabutan sesi, aturan WIB, urutan laporan tertua, weekly susulan, otorisasi area, transaksi, upload dan ekspor PDF.

- `cookie-security.test.ts`: Cookie-only auth, Origin/CSRF, role terbaru dan sesi yang dicabut.
- `architecture-business-rules.test.ts`: Batas waktu milidetik, urutan tanggal, weekly susulan dan riwayat SM.
- `supervisor-assignment-scope.test.ts`: Batas satu area aktif SPV dan penolakan akses di luar scope.
- `report-upload-and-obligations.test.ts`: Upload foto, penugasan dan kewajiban laporan.
- `retired-report-endpoints.test.ts`: Endpoint unlock lama tetap tidak tersedia (404).
- `server-filtering.test.ts`: Filter, urutan, ringkasan dan arsip berasal dari BE.

Lihat [panduan scripts](scripts/README.md), [hasil pembersihan](docs/HASIL-PEMBERSIHAN-REFACTOR.md), dan [indeks dokumen revisi](docs/architecture-revision/README.md).

## Perbaikan unggah foto dan laporan — 9 Desember 2026

SPV maksimal **15 foto** JPG/JPEG/PNG/HEIC/HEIF; isi didekode sebelum READY dan dinormalisasi ke JPEG. Batas sumber 5 MiB/25 juta piksel, hasil maksimal 1 MiB/sisi 1600. Kuota SM tetap 20 dan upload Drawing/Comms/dokumen memakai policy tersendiri. Finalisasi memakai ReadCommitted, row lock, trigger integritas dan conditional update; PDF memakai worker/cache privat tujuh hari. Maintenance Owner terpisah dari dashboard, cooldown 15 menit, tanpa cron baru. Role Developer belum dibuat.

Untuk checkout baru: `npm ci`, periksa target serta **seluruh** migrasi pending (`npm exec prisma migrate status`), tinjau backup/gate UTC, lalu `npm run prisma:generate` dan `npm run prisma:migrate` pada target yang disepakati. Migrasi `202612090001_upload_integrity` harus terpasang sebelum kode baru dijalankan. Jangan seed/reset untuk pembaruan ini. Deploy host harus mendukung worker_threads dan binary sharp sesuai platform.

BE/FE typecheck, lint, build dan tes lulus; race PostgreSQL lokal juga lulus. **Manual browser/Drive staging belum dijalankan** dan status migrasi operasional belum diverifikasi. Baca [indeks tim](docs/README.md), [implementasi lengkap](docs/IMPLEMENTASI-PERBAIKAN-UPLOAD-DAN-LAPORAN-2026-12-09.md), [cleanup](docs/report-upload-cleanup.md) dan [checklist uji](docs/UJI-MANUAL-UPLOAD-LAPORAN-2026-12-09.md).

## Paket SPV — 9 Desember 2026

Baca [catatan rilis tim](docs/CATATAN-RILIS-SPV-2026-12-09.md) untuk Home, laporan/riwayat, keuangan, tiga picker DD/MM/YYYY, perlindungan Back, batas 10 bukti, hasil pengujian dan urutan deployment pasangan FE–BE. Migrasi/backfill database terhubung sudah terverifikasi; lingkungan lain tetap harus menjalankan migrasi yang diperlukan. Uji manual akun/perangkat nyata dicatat terpisah.
