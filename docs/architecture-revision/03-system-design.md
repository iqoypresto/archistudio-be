> **Arsip rancangan, bukan kontrak kerja aktif.** Cocokkan dengan `be/docs/README.md`, `02-prd.md` dan `AUDIT-E2E-2026-12-08.md`; fitur revisi laporan telah dibatalkan oleh keputusan tim dan tidak ada pada route aktif.

# 03 — System Design & Architecture: ArchiStudio Internal Office

> **Revisi implementasi 8 Desember 2026:** Keputusan terbaru dan kontrak aktif ada pada [Rancangan Revisi 2](RANCANGAN-PERBAIKAN-ARSITEKTUR-BE.md) dan [Catatan implementasi](IMPLEMENTASI-REVISI-ARSITEKTUR.md). Ketentuan lama tentang Bearer/localStorage, SPV multi-area, kalender bisnis per timezone proyek, dan kebebasan melompati tanggal telah digantikan. Bagian historis di bawah perlu dibaca dengan revisi ini.


> Dokumen hasil **Phase 4 (System Design)** oleh skill `system-design`.
> Disimpan sebagai `docs/03-system-design.md`. Menjelaskan arsitektur sistem, desain autentikasi & otorisasi (RBAC), integrasi Google Drive privat, PDF on-demand, kebijakan dependency `@latest`, dan Technical Decision Records (`ADR-01` s/d `ADR-14`).

---

## Addendum System Design — Paket A

> Berlaku untuk `US-32`–`US-37`, `BR-42`–`BR-56`, dan `NFR-11`–`NFR-15`. Jika matriks lama bertentangan, addendum ini berlaku. Scope role non-Supervisor mengikuti least privilege: Owner/Admin lintas project; Site Manager hanya area penugasan aktif.

### Arsitektur end-to-end

```mermaid
flowchart LR
  subgraph FE[Next.js Browser]
    AUTH[Auth bootstrap + role router]
    SUP[Supervisor shell: Home / Laporan / Riwayat / Project / Keuangan]
    SM[Site Manager shell: Home / Laporan / Riwayat / Project]
    OFFICE[Office shell: Owner / Admin]
    API[Axios + TanStack Query]
    AUTH --> SUP
    AUTH --> SM
    AUTH --> OFFICE
    SUP --> API
    SM --> API
    OFFICE --> API
  end
  API -->|HTTPS Bearer JSON| EDGE[Express API v1]
  EDGE --> GUARD[Authentication + RBAC + assignment scope]
  GUARD --> FIELD[Field feature routes]
  GUARD --> OFFICEAPI[Office feature routes]
  FIELD --> SERVICE[Feature services]
  OFFICEAPI --> SERVICE
  SERVICE --> REPO[Scoped repositories and aggregates]
  REPO --> PRISMA[Prisma 6 + PrismaPg]
  PRISMA --> POOL[pg Pool singleton / bounded]
  POOL -->|TLS transaction pooler| DB[(Supabase PostgreSQL)]
  SERVICE --> FILES[Private file service]
```

- **Frontend**: Pisahkan route group, layout/shell, navigation, landing page, feature components, API module, query keys, dan route guard untuk Supervisor dan Site Manager. Komponen UI primitif, API client, upload queue, serta formatter boleh dipakai bersama; jangan memakai satu form laporan yang bercabang role. Owner/Admin tetap di Office shell.
- **API surface**: tulis Field di `/api/v1/field/**`, baca/export Office di `/api/v1/office/**`, auth di `/api/v1/auth/**`, file content privat di `/api/v1/files/**`. Router hanya memasang middleware/feature router; business logic tetap di service.
- **Request flow**: authenticate → cek status akun/role → resolve assignment dari database → cek resource + purpose file → validasi → query ter-scope → DTO minimum. Jangan mengambil data lintas area lalu menyaring di FE.
- **Report flow**: Supervisor submit langsung tanpa approval. Site Manager dan Supervisor dapat meminta revisi laporan harian; Supervisor mengedit setelah request aktif. Owner tetap mendapat visibilitas penuh dan mempertahankan edit langsung yang sudah ada. Site Manager report tidak menunggu approval.
- **Finance flow**: server mengambil area/proyek dari satu active assignment Supervisor, bukan menerima owner/area bebas dari body. Bukti foto harus `READY`, purpose dan target-nya cocok. Chart menggunakan aggregate query database.
- **Laporan Site Manager**: kewajiban response satu row per area tanpa search/filter/pagination; tampilkan kewajiban minggu berjalan jika belum dikirim, dengan deadline Sabtu 18.00 WIB, serta aksi laporan mendesak. Urgent tidak memenuhi slot rutin.

### Matriks RBAC × scope

`R` baca, `C` buat, `U` ubah dalam alur yang ditetapkan, `XLSX` ekspor. API memeriksa semua izin, UI hanya mempresentasikan izin tersebut.

| Modul | Owner | Admin | Site Manager | Supervisor | Cakupan data |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Field shell/assignment | — | — | R | R | Supervisor tepat satu area aktif; Site Manager dapat banyak area (`BR-43`). |
| Laporan harian Supervisor | R/U existing | R | R + request revisi | C/R + U bila ada request revisi | SM sesuai area assignment; Supervisor laporan sendiri; Owner/Admin semua (`BR-48`, `BR-49`). |
| Laporan Site Manager | R | R | C/R | — | Author hanya SM aktif yang ditugaskan; Owner/Admin dapat membaca (`BR-46`–`BR-48`). |
| Laporan Keuangan | R/XLSX | R/XLSX | R/XLSX + request revisi | C/R sendiri; U saat request SM aktif; no export | Owner/Admin lintas project; SM sesuai area; Supervisor hanya miliknya (`BR-50`–`BR-55`). |
| File content | R | R | R sesuai scope | R file dari record yang dapat dibaca | Periksa role + resource + file purpose setiap request (`NFR-11`). |
| HR/Pembayaran Agent | Aturan lama | Aturan lama | — | — | Terpisah dari finance field; istilah HR tidak berubah. |

Assignment invariants: setiap area memiliki satu Supervisor dan satu Site Manager aktif; satu Supervisor tidak boleh aktif pada area lain; Site Manager dapat ditugaskan pada banyak area. Assignment historis tidak mengubah ownership report/expense lama. Mutasi pergantian assignment ditransaksikan.

### Auth, file security, dan audit

- Pertahankan JWT Bearer + refresh yang sudah digunakan. JWT tidak menjadi sumber kebenaran assignment karena assignment bisa berubah selama token masih valid.
- File ID bukan credential. Download/preview memakai content endpoint terautentikasi; cek `StoredFile.status=READY`, purpose, target record, assignment actor, dan akses role sebelum stream. Tidak membuat Google Drive file publik atau mengirim URL Drive/OAuth ke FE.
- Session upload memiliki expiry dan target yang tidak dapat diganti client. Validasi signature/MIME, size, count, owner, purpose, dan completion server-side. Pembuatan record dan linkage `storedFileId` harus atomik; file orphan dapat dibersihkan idempoten.
- Gunakan satu bukti foto wajib per Expense pada desain awal agar form sederhana. Laporan Site Manager mempertahankan kumpulan foto berketerangan, dengan batas file memakai kebijakan upload privat aplikasi.
- Revision request memiliki requester, reason, timestamps, status OPEN/COMPLETED/CANCELLED. Simpan snapshot sebelum edit, actor editor, dan revision number. Submit report pertama tidak memiliki approval state.
- FE query cache key menyertakan user ID dan scope; clear cache/blob URL saat logout atau pergantian akun. Ini menghindari data pengguna sebelumnya tampil sesaat.

### Database connection dan query performance

- Baseline backend adalah Prisma `6.19.3`. `prisma`, `@prisma/client`, dan `@prisma/adapter-pg` dikunci ke versi patch yang kompatibel; satu `PrismaClient` + `PrismaPg` adapter singleton mengelola satu `pg.Pool` per process warm, dengan konfigurasi pool eksplisit.
- Runtime `DATABASE_URL` menggunakan Supabase **Transaction Pooler** (host/username diambil dari dashboard, port `6543`), TLS `sslmode=require`, dan `pgbouncer=true` untuk kompatibilitas shared transaction mode. `DIRECT_URL` hanya untuk Prisma CLI/migration. Jangan masukkan `DIRECT_URL` ke adapter/runtime.
- Mulai konservatif dengan `PG_POOL_MAX=1` per serverless instance; total koneksi = maksimum instance × pool max ditambah koneksi admin/migration/worker. Telemetri pool acquire/wait menunjukkan bila perlu dinaikkan menjadi `2`. Jangan menaikkan pool hanya untuk mengejar latency tanpa mengukur antrean dan budget Supabase. Set `connectionTimeoutMillis` dan `idleTimeoutMillis` eksplisit, serta TLS fail-closed.
- Hindari transaksi interaktif lama dan jangan memegang koneksi saat upload/stream file/Excel. Semua transaksi multi-row singkat; gunakan parameterized raw SQL bila Prisma tidak dapat mengekspresikan partial index/aggregate yang dibutuhkan.
- Report lists memakai server pagination, select DTO, sort stabil `(reportDate DESC,id DESC)`, tanpa file bytes/snapshot. Finance summary memakai satu query ter-scope `GROUP BY category` dan total; history dipaginasi. SM obligations memakai query assignment + left join batch, bukan satu query per area.
- Index ditambah untuk query terbukti: report `(areaId,reportDate DESC,id DESC)`; expense `(supervisorId,expenseDate DESC,id DESC)` serta `(areaId,expenseDate,category)`; assignments dan weekly uniqueness memakai partial unique indexes. Validasi query plan memakai `EXPLAIN (ANALYZE, BUFFERS)` di dataset representatif.
- Logging mencatat request ID, endpoint, role, status, total latency, pool acquisition, dan repository duration; jangan log SQL bind values, token, password, nominal detail, maupun isi laporan.

### Kalender, status, dan agregasi

- Timestamp teknis disimpan UTC; tanggal bisnis `reportDate`, `expenseDate`, `routineWeekStart` bertipe `DATE`.
- Deadline Supervisor = `reportDate` pukul 17.00 `Asia/Jakarta`; tepat 17.00 tepat waktu, setelahnya terlambat. `isLate` dihitung dari `submittedAt` terhadap deadline; jangan terima nilai status dari FE atau simpan flag yang dapat menyimpang.
- Tidak ada progressive lock, unlock, atau status Tertunggak non-HR. `Belum Lapor` berarti belum ada record; `Terlambat` berarti record terkirim sesudah cutoff.
- `routineWeekStart` = Senin pada minggu kalender kewajiban Sabtu. Deadline laporan rutin Site Manager Sabtu 18.00 WIB. Cakupan isi report tidak dibatasi sistem dan ditentukan Site Manager.
- Rekap Expense mengelompokkan `expenseDate` Senin–Minggu. `weekStart` harus Senin, `weekEnd=weekStart+6`; chart dan export memakai filter tanggal yang sama. Tidak ada cron atau stored weekly totals.

### Integrasi dan ADR Paket A

| ADR | Keputusan | Alasan / trade-off |
| :--- | :--- | :--- |
| `ADR-15` | Pemisahan Supervisor/Site Manager pada route groups, shell, nav, views, query keys, dan API namespace. | Peran dan form berbeda; shared UI hanya untuk komponen netral (`BR-42`). |
| `ADR-16` | Assignment area terpisah per role dan partial unique indexes aktif. | Menegakkan tepat satu Supervisor/SM per area serta satu area per Supervisor (`BR-43`). |
| `ADR-17` | Deadline report dihitung server-side WIB dari `DATE + 17:00`. | Proyek dapat berbeda zona; cutoff Owner selalu WIB (`BR-44`). |
| `ADR-18` | SM reports bertipe `WEEKLY`/`URGENT`, unique per area+week untuk weekly. | Urgent tidak memenuhi kewajiban rutin (`BR-46`). |
| `ADR-19` | Expense adalah transaksi tunggal; chart/summary aggregate di DB; tidak ada transfer/saldo/payment status. | Sistem menyimpan bukti penggunaan uang yang dikirim di luar app (`BR-50`–`BR-55`). |
| `ADR-20` | Prisma v6 `pg` adapter + pool singleton kecil + transaction pooler; direct URL khusus migrate. | Pool aplikasi harus dibatasi per serverless instance (`BR-56`). |
| `ADR-21` | Revisi merupakan request + edit teraudit, bukan approval untuk submit. | Pengirim tetap Supervisor; Site Manager dapat request; Owner tetap dapat melihat/mengedit sesuai hak yang ada (`BR-48`, `BR-49`). |

Supabase Transaction Pooler mode tidak mendukung beberapa perilaku session-level dan shared mode memerlukan prepared statements dinonaktifkan. Konfigurasi `pgbouncer=true`, pool dan timeout harus disesuaikan dengan versi Prisma/adapter yang dikunci. Sumber resmi: [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [Prisma ORM v6 connection pool](https://www.prisma.io/docs/orm/v6/prisma-client/setup-and-configuration/databases-connections/connection-pool), [Prisma ORM v6 PostgreSQL adapter](https://www.prisma.io/docs/orm/v6/overview/databases/postgresql).

## 1. Gambaran Arsitektur Sistem (High-Level Architecture)

```mermaid
flowchart LR
    Client["Frontend App\n(Next.js App Router + React 19\nBrowser HP Android/iPhone & Laptop)"] -- "HTTPS + Authorization: Bearer\nJSON atau chunk biner ≤ 4 MiB" --> API["Backend API\n(Express 5 Serverless Handler)"]
    API -- "OAuth server-side\nResumable upload & content stream" --> DRIVE["Google Drive API v3\nFolder privat khusus ArchiStudio"]
    API -- "Prisma Client\n(?pgbouncer=true)" --> DB[("Supabase PostgreSQL\nPooler + DIRECT_URL Migrate")]
    API -- "Lazy import saat export\n(pdfmake, backend only)" --> PDF["PDF Generator Opsi A\n(Tanpa Chromium)"]
```

- **Pola Arsitektur Backend**: Feature-Based Layered Architecture (`Route` → `Controller` → `Service` → `Repository`), diekspor sebagai handler Express serverless (`app.ts` tanpa `app.listen` di produksi, tanpa `node-cron`, tanpa penyimpanan state di memori proses).
- **Pola Arsitektur Frontend**: 4-Layer Domain-Grouped Architecture (`App Router Pages` → `Components + <AsyncStateView> + <ServerDataTable>` → `Custom Hooks (TanStack Query v5)` → `API Client (Axios)`).
- **Alur Supervisor Mobile (`US-07`..`US-10`, `US-23`, `US-28`, `US-29`)**: `FieldAppShell` menyediakan tab Home, Laporan, Riwayat, dan Project. Isian tiga langkah dipulihkan melalui `sessionStorage` per tab dan area/tanggal; file foto lokal tidak diserialisasi, sedangkan metadata foto dan upload session dipulihkan selama session masih berlaku. Laporan baru baru dibuat oleh `POST /reports/submit` setelah konfirmasi. `ReportUploadSession` hanya mengelola unggahan sementara dan cleanup foto yang belum terikat ke laporan; entitas ini bukan laporan draf.
- **Konfirmasi berhasil (`AC-08.6`, `AC-08.7`)**: State submit frontend mengikuti `idle → submitting → success` atau `idle → submitting → error`. Tombol Kirim dikunci selama `submitting` dan `success`; error membuka retry tanpa membuang state form. Hanya respons berhasil yang memicu Motion (`motion/react`). Langkah konfirmasi memakai satu dialog tengah. Overlay sukses memakai checkmark SVG, teks status, dan tombol kembali; setelah submit terkonfirmasi FE segera menginvalidasi daftar kewajiban termasuk cache tidak aktif, lalu route kembali ke Laporan tanpa kartu hijau untuk laporan baru. Query meneruskan refetch di background. Reduced motion mengganti gerak menjadi feedback statis/fade ringan.
- **Splash Login Mobile (`US-30`)**: Route `/login` membungkus form yang sudah dirender dengan `LoginSplashLayer` untuk semua role internal pada viewport mobile. Script same-origin `/login-splash-guard.js` menjalankan pemeriksaan pra-paint terhadap marker sesi, reduced motion, dan payload auth yang tersimpan; CSS menyembunyikan lapisan saat perlu dilewati. `LoginSplashLayer` mengulang pemeriksaan client-side untuk navigasi dalam aplikasi dan menjalankan satu overlay brand dengan logo SVG lalu wipe vertikal. AuthBootstrap tetap memvalidasi sesi dan mengarahkan role aktif; script hanya mengatur presentasi. Login tidak menunggu API/data untuk animasi.
- **Motion Bersama**: Splash login dan konfirmasi sukses laporan memakai `motion/react` serta token easing/durasi dari `src/lib/motion/animation.config.ts`. Reduced motion untuk splash melewati animasi sepenuhnya; report success menampilkan status dan centang tanpa gerak besar.
- **Batas tanggung jawab bisnis**: seluruh aturan bisnis, kalkulasi status, validasi kewenangan, ambang keterlambatan, dan keputusan kelengkapan laporan dijalankan serta ditegakkan di Backend. Frontend hanya mengirim aksi/data dan menampilkan hasil/error dari API; validasi UI hanya untuk kemudahan input dan tidak menjadi otoritas (`BR-22`).
- **Kebijakan Versi Dependency (`@latest`)**: Seluruh package Backend maupun Frontend pada tahap setup proyek (Phase 6) wajib diinstal menggunakan versi stabil terbaru (`@latest`) yang kompatibel dengan TypeScript `strict: true` (Node.js LTS, Express 5, Prisma terbaru, Zod terbaru, Next.js App Router terbaru, React 19, Tailwind CSS v4, shadcn/ui, TanStack Query v5, Zustand terbaru, Google Drive API/OAuth client yang sesuai, serta library PDF ringan terbaru).

---

## 2. Desain Autentikasi, Sesi & Otorisasi (Auth & RBAC Design)

### 2.1 Mekanisme Autentikasi & Token (`BR-04`, `BR-05`)
- **Tabel Mandiri (Tanpa Supabase Auth & Tanpa Email)**: Pengguna disimpan di tabel `User` internal dengan kredensial login berupa `identifier` (`username` atau `phone` unik) + `passwordHash` (`bcrypt`). Tidak ada fitur registrasi publik maupun reset sandi via email; akun dibuat dan kata sandi di-reset manual oleh `OWNER` atau `ADMIN` (`BR-04`).
- **Pengiriman Token via HTTP Header (`ADR-01`)**:
  - `accessToken`: JWT berumur pendek (`15 menit`), memuat klaim `{ sub: userId, role, name, jobTitle }`, dikirim pada setiap request melalui header `Authorization: Bearer <accessToken>`.
  - `refreshToken`: Token berumur panjang (`30 hari`) agar pengguna lapangan berusia ≥ 30 tahun tidak sering login ulang di browser HP. Token mentah disimpan di `localStorage` klien bersama Zustand `useAuthStore`, sedangkan hash SHA-256-nya (`tokenHash`) dicatat di tabel `RefreshToken` untuk mendukung rotasi token serta revokasi instan saat logout atau saat `isActive = false` (`BR-05`).
- **Alur Auto-Refresh di Frontend**:
  - Axios instance terpusat (`withCredentials: false`) mencegat respons `401 ACCESS_TOKEN_EXPIRED` menggunakan *shared promise lock* (hanya memanggil `POST /api/v1/auth/refresh` satu kali meskipun ada beberapa request paralel), menyimpan pasangan token baru, lalu mengulang request awal secara transparan.
  - Jika akun dinonaktifkan (`isActive = false` atau `deletedAt != null`), middleware auth di Backend langsung menolak akses maupun refresh token dengan `403 ACCOUNT_INACTIVE` (`BR-05`).

### 2.2 Matriks Hak Akses (Role-Based Access Control & Scope Isolation)
> Matriks Paket A yang berlaku adalah **Matriks RBAC × scope** pada Addendum System Design di awal dokumen ini. Tabel lama di bawah mendokumentasikan desain sebelum hierarchy field disetujui.
> Aturan bisnis pada [02-prd.md](02-prd.md) yang berstatus `Disepakati` menjadi sumber otoritatif. Keputusan yang dirangkum di bawah ini telah disetujui untuk rancangan Fase 2 bagian awal.

**Matriks Modul × Peran × Scope (Fase Produk 1 dan backlog Fase 2):**

| Modul / Data | `OWNER` | `ADMIN` | `SUPERVISOR` | Aturan Scope & Referensi `BR-*` |
| :--- | :---: | :---: | :---: | :--- |
| **Auth (`/api/v1/auth/*`)** | R/W | R/W | R/W | Ditolak (`403 ACCOUNT_INACTIVE`) jika akun nonaktif (`BR-05`). |
| **Manajemen Anggota (`/api/v1/users/*`)** | R/W *(Semua Role)* | R/W *(`SUPERVISOR` saja)* | - | `OWNER` satu-satunya yang mengelola `ADMIN` (`BR-01`). `ADMIN` dilarang kelola `OWNER`/`ADMIN` lain (`BR-02`). Soft-state `isActive`, tanpa hard delete (`BR-05`, `BR-06`). |
| **Project (`/api/v1/projects/*`)** | R/W | R/W | R *(Assigned only)* | `SUPERVISOR`/`SITE_MANAGER` hanya melihat project penugasannya (`BR-03`, `BR-40`). Hanya `OWNER` menandai selesai, arsip manual, dan pulihkan (`BR-39`). Project selesai/arsip bersifat baca saja (`BR-12`, `BR-39`). |
| **Area & Penugasan (`/api/v1/areas/*`, `/assignments`)** | R/W | R/W | R *(Assigned only)* | Owner/Admin dapat menugaskan supervisor ke area project; satu supervisor dapat memegang beberapa area/project dan tiap area hanya satu supervisor aktif (`BR-08`, `BR-09`). Riwayat `startDate`/`endDate` membatasi pengiriman pada masa tugas (`BR-10`). |
| **Upload & File (`/api/v1/{office,field}/uploads/*`, `/api/v1/files/*`)** | R / W *(sesuai modul)* | R / W *(sesuai modul)* | W laporan & R file sesuai area aktif | Setiap pembuatan sesi, chunk, completion, unduh, dan hapus memeriksa role, kepemilikan sesi, tujuan, dan scope file (`BR-03`, `BR-16`, `BR-34`..`BR-36`, `BR-41`). Frontend tidak menerima OAuth token atau URL Drive. |
| **Laporan Harian (`/api/v1/reports/*`)** | R / W *(Revisi `SUBMITTED`)* | R *(Semua Area)* | R/W *(Area penugasan & masa tugas)* | `SUPERVISOR` dan `SITE_MANAGER` mengikuti alur laporan yang sama: melihat/mengisi sesuai penugasan area dan rentang tugas (`BR-03`, `BR-10`, `BR-14`..`BR-21`), tanpa approval terpisah saat ini. Otomatis paraf (`BR-26`), kunci bertahap (`BR-20`), EXIF valid dan label keterlambatan (`BR-23`); `OWNER` dapat merevisi laporan terkirim (`BR-24`); laporan diarsipkan otomatis secara lazy (`BR-25`). |
| **Dashboard, Arsip Harian & Buka Kunci** | R / W | R / W | - | Owner/Admin melihat status dan arsip laporan. Backend menghitung status belum lapor/terlambat/tunggakan; Owner/Admin dapat membuka kunci jika tunggakan melewati 3 hari kerja wajib lapor (`BR-21`, `BR-22`, `BR-25`). |
| **Export PDF Opsi A (`/api/v1/exports/*`)** | R/W | R/W | - | `SUPERVISOR` ditolak (`BR-29`). Owner/Admin dapat mengekspor satu project/tanggal hanya bila semua area aktif wajib lapor sudah `SUBMITTED`; tidak ada halaman placeholder. PDF berisi halaman laporan yang tersimpan, berjudul `ARCHISTUDIO` (`BR-27`..`BR-31`). |
| **Pembayaran (`/api/v1/payments/*`)** | R/W | - | - | Catatan Freelance/Agent global tanpa project; bukti opsional, Owner saja (`BR-36`). |
| **Drawing (`/api/v1/projects/:projectId/drawings`)** | R/W | R | R *(Project assigned)* | Semua role internal dapat melihat; hanya Owner upload/arsip. Maks. 4 MB setelah kompresi, JPG/PNG/WebP (`BR-32`, `BR-33`). |
| **Dokumen Keluar (`/api/v1/projects/:projectId/documents`)** | R/W | - | - | Owner saja, PDF/Word/Excel, maks. 5 MB/file; hapus permanen (`BR-34`). |
| **Comms (`/api/v1/projects/:projectId/comms`)** | R/W | R/W | R *(Assigned only)* | Semua role dapat membaca dalam scope project; hanya `OWNER`/`ADMIN` membuat atau mengubah. `SITE_MANAGER`/`SUPERVISOR` dibatasi ke project penugasannya; lampiran PDF/Word/Excel maks. 5 MB/file (`BR-35`). |
| **Archive Project (`/api/v1/projects/*/{complete,archive,restore}`)** | R/W | R | - | Owner menandai selesai, mengarsipkan manual, atau memulihkan; Owner/Admin membaca Archive; project archived read-only (`BR-12`, `BR-39`). |
| **PDF Fase 2 (`/api/v1/exports/*`)** | R | R | - | Bulanan satu project/bulan; rentang harian maks. 7 hari; Supervisor ditolak (`BR-29`, `BR-37`, `BR-38`). |
| **Navigasi Project** | R | R | R *(Assigned only)* | Menu dan daftar project mengikuti hak akses; project Supervisor harus memiliki area aktif (`BR-40`). |

**Peta Prefix Route & Isolasi Data:**

| Role | Prefix Route FE | Prefix Endpoint BE | Aturan Isolasi Data (Scope Rule) |
| :--- | :--- | :--- | :--- |
| `OWNER` | `/(office)/*`, `/(project)/*` | `/api/v1/*` | Akses penuh lintas seluruh project dan area. |
| `ADMIN` | `/(office)/*`, `/(project)/*` | `/api/v1/projects`, `/areas` (assignment), `/reports` (read, archive, unlock), `/dashboard`, `/exports`, `/users` (supervisor only), `/comms` (read/write) | Lintas seluruh project/area; diblokir dari revisi laporan terkirim (`BR-24`), pembayaran/dokumen, dan mutasi akun `OWNER`/`ADMIN` (`BR-01`, `BR-02`). |
| `SUPERVISOR` | `/(field)/*` (Home, Laporan, Riwayat), `/(project)/*` (tab Project) | `/api/v1/auth`, `/uploads`, `/reports` (scoped), `/projects` (assigned only), `/drawings` (read), `/comms` (read) | Hanya project dengan area penugasan aktif; Comms dan file project ikut scope tersebut. Laporan hanya dapat dikirim pada area/tanggal penugasan (`BR-03`, `BR-10`, `BR-40`); jika scope tidak cocok, lempar `AREA_SCOPE_FORBIDDEN` (`403`). |
| `SITE_MANAGER` | `/(field)/*`, `/(project)/*` | `/api/v1/auth`, `/uploads`, `/reports` (scoped, sama seperti Supervisor), `/projects` (assigned only), `/drawings` (read), `/comms` (read) | Hanya project yang ditugaskan langsung atau melalui area assignment; Comms dan file project mengikuti scope itu. Pelaporan mengikuti alur Supervisor tanpa approval terpisah hingga keputusan Owner (`BR-03`, `BR-10`, `BR-40`). |

---

## 3. Desain Integrasi Eksternal & Strategi Serverless

| Layanan / Komponen | Tujuan | Mekanisme & Config Manageability (Portabilitas) | Terkait `BR-*` |
| :--- | :--- | :--- | :--- |
| **Google Drive API v3 via Storage Adapter** | Menyimpan semua file aplikasi secara privat di folder khusus ArchiStudio, terpisah dari folder CIRA dan database | Backend memakai OAuth refresh token dan menyimpan `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_DRIVE_FOLDER_ID`, serta `FILE_SESSION_ENCRYPTION_KEY` hanya di secret store backend. Pengguna menyetujui akun miliknya untuk development pada 26 November 2026; akun/ownership produksi belum ditetapkan. Gunakan scope OAuth sekecil mungkin (`drive.file` bila folder root dibuat/diotorisasi oleh aplikasi). File disusun lewat metadata database; tidak memakai permission `Anyone with the link`. | `BR-41`, `NFR-03`, `NFR-10` |
| **Backend-Proxied Resumable Upload + Kompresi Browser + EXIF** | Menjaga OAuth dan URI sesi Drive tetap di backend serta menyesuaikan upload dengan batas serverless | Browser membaca EXIF sebelum kompresi, lalu mengirim chunk `application/octet-stream` maksimal 4 MiB ke API. Backend mengotorisasi sesi, meneruskan chunk ke Drive, menyimpan offset/status, memverifikasi MIME/signature, ukuran dan folder setelah completion, lalu mencatat `uploadedAt` backend. 4 MiB adalah kelipatan 256 KiB yang disyaratkan Google dan berada di bawah batas payload standar 4,5 MB Vercel. URI resumable dienkripsi; unduh/preview di-stream melalui backend setelah pemeriksaan scope. | `BR-16`, `BR-23`, `BR-41`, `NFR-02`, `NFR-03`, `NFR-10` |
| **On-Demand PDF Generator (`pdfmake`, backend only)** | Ekspor PDF laporan halaman ke dokumen cetak/share tanpa menjadikan PDF sebagai format laporan utama | Setelah role, tanggal, dan kelengkapan seluruh area aktif wajib lapor lolos pemeriksaan backend, handler melakukan dynamic import `pdfmake` dan font hanya saat diminta. Render in-memory dengan header `ARCHISTUDIO`; tidak membuat placeholder area, tidak menyimpan PDF permanen, tidak memakai Chromium/Puppeteer. Foto diunduh/resized bertahap untuk menjaga batas RAM serverless. Dependency PDF tidak masuk bundle Frontend dan tidak dimuat jika guard gagal. | `BR-27`..`BR-31`, `NFR-06` |
| **Arsip Laporan Harian Tanpa Cron** | Menyediakan arsip laporan selesai/bertanggal lampau tanpa proses terjadwal | Tidak ada `node-cron` maupun cron eksternal. Pada request daftar/detail arsip atau ekspor, backend menjalankan update idempoten dalam scope project/area/tanggal untuk menandai laporan `SUBMITTED` yang tanggal bisnisnya sudah lewat (`archivedAt`). Pengiriman laporan terlambat untuk tanggal lampau langsung diberi `archivedAt` setelah submit. Tanggal yang belum memiliki laporan tidak diarsipkan. | `BR-17`, `BR-25`, `NFR-04` |
| **Upload File Fase 2** | Menjaga semua file bisnis privat dengan aturan yang sama seperti foto laporan | Payment proof, Drawing, dokumen, dan Comms memakai purpose policy yang sama pada adapter Drive. Backend memvalidasi target dan role sebelum membuat sesi; file hanya tertaut ke entitas setelah status `StoredFile.READY`. | `BR-33`..`BR-36`, `BR-41`, `NFR-02`, `NFR-03` |
| **PDF Fase 2** | Membuat laporan bulanan dan laporan harian rentang tanggal saat diminta | Generator mengambil data per project/periode dan foto secara bertahap; PDF tidak disimpan sebagai sumber data permanen. PDF bulanan hanya berisi empat metrik per area (`BR-37`); PDF rentang berisi laporan lengkap dan foto (`BR-38`). | `BR-37`, `BR-38`, `ADR-03`, `NFR-06` |
| **Mesin Zona Waktu Project & Status Turunan** | Menghitung cutoff, keterlambatan, kunci, dan tunggakan | Timestamp disimpan dalam UTC; `reportDate` & penugasan memakai `@db.Date`. Helper kalender memakai zona IANA project. Status terlambat dihitung backend dengan membandingkan `submittedAt` terhadap cutoff pukul 17:00 pada `reportDate` di zona project; EXIF hanya menunjukkan waktu pengambilan foto dan tidak menentukan keterlambatan. Status terkunci/tunggakan juga dihitung dari kalender wajib lapor, `DailyReport` `SUBMITTED`, dan `ReportUnlock`, tanpa flag turunan yang basi. | `BR-11`, `BR-14`, `BR-18`, `BR-20`..`BR-23`, `NFR-04` |

---

## 4. Technical Decision Records (ADR)

| ID | Keputusan Teknis | Alasan (Rationale) | Konsekuensi / Trade-off |
| :--- | :--- | :--- | :--- |
| `ADR-01` | **Token JWT di Header `Authorization: Bearer` + `localStorage` (bukan HTTP-only Cookie)** | FE dan BE dapat berjalan di domain/subdomain berbeda saat di Vercel maupun setelah migrasi; browser iOS Safari (iPhone) memblokir cookie lintas situs (*cross-site cookie*) sehingga berisiko memutus sesi supervisor lapangan. | Token di `localStorage` memiliki risiko XSS: dimitigasi wajib dengan Content-Security-Policy (CSP) ketat, HTTPS, larangan `dangerouslySetInnerHTML`, dan rotasi + revokasi `RefreshToken` di DB. |
| `ADR-02` | **Google Drive API v3, Folder Privat Aplikasi, dan Upload Resumable melalui Backend** | Google Drive sudah disetujui sebagai storage aplikasi. OAuth server-side dan folder root khusus ArchiStudio memisahkan file dari folder CIRA; file tidak dibuat publik. Upload melalui backend menjaga URI sesi dan token OAuth tetap rahasia. Google Drive mengharuskan chunk resumable non-final dalam kelipatan 256 KiB; chunk biner 4 MiB memenuhi syarat sekaligus berada di bawah batas payload standar Vercel 4,5 MB. | Browser mengompres foto, membuat `ReportUploadSession`, lalu membuat `DriveUploadSession` per file. Browser mengirim chunk mentah ke backend; backend meneruskan ke Drive, memeriksa status/metadata, lalu mengembalikan ID file aplikasi. Konten dibaca melalui API backend setelah cek RBAC dan diubah menjadi Blob URL di FE. URI sesi disimpan terenkripsi dengan kunci unik aplikasi; file orphan ditandai dan dibersihkan dengan retry. Tidak ada backfill karena pengguna menyatakan belum ada file produksi. Trade-off: upload dan download melewati bandwidth serta runtime backend, dan operasi Drive tunduk pada kuota/rate limit. |
| `ADR-03` | **PDF server-side dengan `pdfmake` lazy-loaded saat ekspor** | Laporan utama adalah halaman aplikasi; PDF hanya keluaran opsional saat Owner/Admin meminta cetak/share. Dynamic import dilakukan setelah pemeriksaan hak akses dan kelengkapan seluruh area wajib, sehingga beban PDF tidak masuk bundle Frontend dan tidak dimuat untuk request biasa atau ekspor yang ditolak (`BR-27`..`BR-31`). | PDF dirender di memory, tidak disimpan sebagai data sumber. Layout deklaratif tanpa Chromium; foto perlu di-resize bertahap. Waktu cold-start ekspor dapat bertambah saat pustaka pertama kali dimuat. |
| `ADR-04` | **Tanggal Bisnis (`@db.Date`) per Zona Waktu Project & Status Kunci Turunan (`Derived State`)** | Menghindari bug pergeseran tanggal di tengah malam atau beda zona waktu antara server (UTC), browser HP, dan lokasi proyek (WIB/WITA/WIT). Menghitung status kunci/tunggakan langsung dari data mencegah inkonsistensi flag bila `routineHolidays`, `endDate`, atau `AreaAssignment` diubah admin. | Setiap query status tugas/dashboard memerlukan helper kalender (`date.helper.ts`) yang efisien pada rentang tanggal penugasan aktif; diindeks oleh `(areaId, reportDate)`. |
| `ADR-05` | **Audit Trail Revisi Laporan Menyimpan Snapshot JSON Utuh (`previousSnapshotJson`)** | Sesuai keputusan pemilik sistem pada PRD §13 & `BR-24`, menyimpan snapshot lengkap isi laporan dan foto versi sebelum diubah menjamin histori audit konsisten meskipun laporan direvisi berkali-kali oleh Owner. | Ukuran baris tabel `ReportRevision` sedikit lebih besar dibanding penanda teks biasa, namun volumenya kecil (hanya tercipta saat Owner merevisi laporan terkirim) dan jauh lebih akurat untuk audit. |
| `ADR-06` | **Arsitektur Deployment Portabel, Kebijakan Dependency `@latest`, & Pemicu Migrasi Hosting** | Vercel memiliki batas payload dan runtime serverless. FE/BE memakai standar web, Express, dan PostgreSQL agar deployment dapat dipindah. Integrasi Google Drive tetap vendor-specific tetapi terisolasi di storage adapter; mengganti provider memerlukan implementasi adapter, bukan sekadar mengganti `.env`. **Pemicu Migrasi:** pindahkan FE/BE dari Vercel saat aplikasi dipakai komersial aktif atau mendekati batas kuota/timeout serverless. | Upload chunk tetap melewati fungsi backend, sehingga perlu mengukur durasi, bandwidth, dan rate limit Drive. Dependency Google API/OAuth dan versi `@latest` diverifikasi saat implementasi. |
| `ADR-07` | **Arsip laporan secara lazy tanpa cron** | Laporan hanya menjadi arsip setelah tanggal laporan lewat, dan owner/admin perlu melihat arsip terbaru. Request arsip/ekspor memicu update idempoten pada data yang relevan; submit laporan bertanggal lampau langsung mengarsipkannya. Ini menghindari proses terjadwal dan biaya/operasional cron (`BR-25`). | Status arsip bisa diperbarui pada request pertama setelah pergantian tanggal; query harus dibatasi scope dan memakai indeks parsial agar kerja DB tetap ringan. |
| `ADR-08` | **Backend sebagai otoritas tunggal aturan bisnis** | Menjaga hasil konsisten di semua client dan mencegah perubahan UI melewati batas role, scope, tenggat, atau kelengkapan laporan (`BR-22`). | Frontend tidak menghitung keputusan final; API harus mengembalikan status, label, dan kode error yang cukup untuk ditampilkan dengan jelas. |
| `ADR-09` | **EXIF untuk waktu pengambilan, backend timestamp untuk waktu unggah** | Pembaca EXIF dimuat hanya pada alur unggah foto dan membaca metadata sebelum foto dikompresi; backend menormalisasi tanggal EXIF dan memakai zona waktu project bila metadata tidak mencantumkan offset. `uploadedAt` dicatat UTC saat backend memverifikasi completion dan metadata Drive. Label `Diunggah terlambat` tetap ditentukan dari `submittedAt` terhadap cutoff project, bukan EXIF (`BR-23`). | EXIF dapat hilang saat file diedit atau format tidak mendukungnya; `takenAt` nullable. `uploadedAt` mencerminkan completion terverifikasi oleh aplikasi, bukan waktu file Drive diubah kemudian. |
| `ADR-10` | **Laporan Supervisor tanpa draft server; pemulihan metadata upload di `sessionStorage`** | Sesuai `BR-17`, laporan dibuat atomik sebagai `SUBMITTED` setelah validasi dan konfirmasi. Tidak ada record atau endpoint draft laporan. Isian, langkah, `storedFileId`, dan ID sesi aplikasi disimpan di `sessionStorage` agar dapat dipulihkan setelah reload; file lokal tidak diserialisasi. `beforeunload` memperingatkan sebelum reload/menutup tab, dan item foto yang file-nya hilang menyediakan aksi pilih ulang. URI Google Drive tetap terenkripsi dan hanya disimpan backend. | Data form sementara dihapus setelah submit berhasil dan berakhir saat sesi tab ditutup. Foto lokal yang belum diunggah perlu dipilih ulang; sesi aplikasi/Drive yang kedaluwarsa harus dibuat ulang. Report upload session tetap bukan draft laporan. |
| `ADR-11` | **Animasi sukses laporan memakai Motion** | Motion sudah menjadi dependency FE. Konfirmasi sukses mulai hanya setelah backend menyimpan laporan; choreography sekitar 1,8 detik memakai `motion/react`, lalu tersedia tombol kembali dan pengalihan otomatis. Submit segera menginvalidasi query kewajiban sebelum route kembali ke Laporan; laporan baru tidak ditampilkan sebagai kartu hijau (`AC-08.6`). | Efek animasi tetap singkat dan aksesibel. Reduced motion mengganti gerak dengan checkmark/status statis atau fade sederhana; error submit hanya memberi shake ringan dan retry, tanpa overlay sukses (`AC-08.7`). |
| `ADR-12` | **Splash login mobile sekali per sesi dan konfigurasi Motion bersama** | Login mobile perlu terlihat cepat tanpa menahan pengguna berulang kali. `LoginSplashLayer` menampilkan mark ArchiStudio putih di atas brand `#161719`, lalu keluar dengan wipe. Guard pra-paint berbasis `sessionStorage` mencegah flash pada sesi yang sudah melihat splash; AuthBootstrap memastikan sesi aktif tidak merender splash. Token easing/durasi splash dan report success dipusatkan pada `src/lib/motion/animation.config.ts` dan memakai dependency Motion yang sudah ada (`US-30`, `NFR-09`). | Splash hanya ada di `/login` pada mobile dan tidak menunggu data. SVG inline kecil menghindari keterlambatan aset logo; reduced motion melewati splash. Guard wajib SSR-safe, dibatasi ke auth route, overlay tidak fokusable/menjebak fokus, dan login langsung dapat digunakan setelah lapisan terlepas. |
| `ADR-14` | **ID File Aplikasi, Registry `StoredFile`, dan Sesi Drive Terenkripsi** | ID file domain tidak boleh bergantung pada key atau URL provider storage. `StoredFile` menjadi ID stabil internal yang memetakan purpose, metadata, status, Drive file ID, folder ID, dan uploader. `DriveUploadSession` menyimpan URI resumable terenkripsi, offset dan expiry. Domain records hanya mengaitkan file berstatus `READY`; otorisasi berasal dari relasi domain dan sesi, bukan prefix storage key. | Ada migrasi schema untuk mengganti referensi provider storage dengan FK `storedFileId`; tidak ada backfill binary. Sesi Drive memiliki masa berlaku vendor; backend menerapkan retry/backoff untuk rate limit dan cleanup kompensasi bila operasi Drive dan transaksi DB tidak sinkron. |

## 5. Addendum — Pemisahan Surface Office dan Field (25 November 2026)

> Addendum ini disetujui pengguna dan menjadi acuan route baru. Detail route lama pada bagian sebelumnya dianggap kontrak kompatibilitas sementara selama migrasi.

### 5.1 Batas Arsitektur
- **Frontend:** seluruh halaman Office memakai prefix URL `/office`; halaman operasional Field memakai `/field`. Route group Next.js tetap dipakai untuk isolasi layout, tetapi segmen publik `office/` atau `field/` harus menjadi folder nyata di bawah route group karena tanda kurung route group tidak muncul di URL.
- **Backend:** API permukaan Office dimount pada `/api/v1/office/*`, sedangkan API Field pada `/api/v1/field/*`. `/api/v1/auth/*` dan `/api/v1/health` tetap bersama.
- Ini pemisahan permukaan route dan akses, bukan pemisahan database atau duplikasi domain service. Controller/service/repository domain tetap menjadi sumber aturan bisnis yang sama.

### 5.2 Layout dan Guard Frontend
| Permukaan | Route tree | Shell | Role utama |
| :--- | :--- | :--- | :--- |
| Office | `src/app/(office)/office/**` → `/office/**` | `OfficeAppShell` melalui `AuthBootstrap scope="office"` | `OWNER`, `ADMIN` |
| Field | `src/app/(field)/field/**` → `/field/**` | `FieldAppShell` melalui `AuthBootstrap scope="field"` | `SUPERVISOR` |
| Auth | `src/app/(auth)/login/**` → `/login` | `AuthCardShell` | Semua role internal |

Project tidak lagi memakai `ProjectRoleShell` untuk menggabungkan dua shell. Daftar Project Office dan Field memiliki entry route terpisah; halaman Project Supervisor yang telah direvisi dipertahankan sebagai presentasi Field. Komponen dan API client boleh berbagi tipe respons atau helper murni, tetapi route, navigasi, query cache, dan akses per permukaan dibedakan.

### 5.3 API Gateway dan RBAC
- `apiRouter` mendaftarkan router Office dan Field terpisah. Masing-masing menjalankan autentikasi dan guard role pada batas namespace sebelum memanggil route domain.
- Office membatasi role permukaan ke `OWNER`/`ADMIN`; pemeriksaan role tetap berlaku pada pembayaran, dokumen keluar, lifecycle project, dan revisi laporan. Comms dapat dibaca semua role dalam scope project, tetapi mutasi hanya `OWNER`/`ADMIN`.
- Field membatasi role permukaan ke `SUPERVISOR`/`SITE_MANAGER` serta mempertahankan pembatasan area, tanggal penugasan, dan project aktif di service (`BR-03`, `BR-10`, `BR-40`). Frontend shell bukan batas keamanan.
- Endpoint baca yang diperlukan kedua permukaan memiliki route adapter masing-masing tetapi memakai controller/service/repository yang sama jika kontrak dan aturan domainnya sama. Jangan menggandakan kalkulasi atau akses Prisma.
- Query key FE menggunakan namespace permukaan (`office` / `field`) dan cache dibersihkan saat logout atau perubahan akun agar data lama tidak tampil pada sesi lain.

### 5.4 Site Manager (rancangan sebelum Paket A)
> Bagian historis ini digantikan Addendum System Design Paket A. Site Manager kini role produk dengan assignment per Area dan flow laporan berbeda; jangan memakai `Project.siteManagerId` sebagai sumber scope.

### 5.5 Kompatibilitas dan Cutover
1. Tambahkan namespace API baru dengan respons dan aturan bisnis yang sama; route lama tetap menjadi alias sementara dan memakai guard yang sama.
2. Pindahkan FE ke route `/office/**` dan `/field/**`, ubah semua tautan/navigasi dan client API ke namespace baru.
3. URL halaman lama diarahkan ke tujuan baru berdasarkan role untuk route Project bersama; route Office lama diarahkan ke path `/office/**`. Pengguna yang belum login tetap masuk ke `/login`.
4. Setelah FE dan BE baru terpasang serta pemanggilan route lama berhenti, hapus alias API dan halaman lama. Token dan sesi tidak perlu dimigrasikan.

Tidak ada perubahan schema Prisma, data, atau migrasi database untuk pemisahan ini.

### 5.6 ADR-13 — Namespace Route Terpisah per Surface
| Keputusan | Alasan | Dampak |
| :--- | :--- | :--- |
| Semua halaman Office memakai `/office/**`, halaman Supervisor memakai `/field/**`, dan API memakai `/api/v1/office/**` atau `/api/v1/field/**`. Auth/health tetap shared. Domain services dan database tetap shared. | URL, layout, navigation, API client, dan guard yang terpisah memudahkan penelusuran dan pengembangan per surface tanpa mengubah kepemilikan aturan bisnis. | Ada perubahan tautan, route entry, query keys, dan API clients. Alias sementara diperlukan saat rollout. Tidak ada migrasi DB. Site Manager tetap provisional mengikuti pemetaan Field yang sudah ada. |

Traceability: `US-23`, `AC-23.1`, `BR-03`, `BR-40`, `NFR-03`.
