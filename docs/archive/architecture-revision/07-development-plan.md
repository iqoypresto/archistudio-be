> **Arsip rancangan, bukan kontrak kerja aktif.** Cocokkan dengan `be/docs/README.md`, `02-prd.md` dan `AUDIT-E2E-2026-12-08.md`; fitur revisi laporan telah dibatalkan oleh keputusan tim dan tidak ada pada route aktif.

# 07 — Development Plan & Task Traceability Matrix: ArchiStudio Internal Office

> **Revisi implementasi 8 Desember 2026:** Keputusan terbaru dan kontrak aktif ada pada [Rancangan Revisi 2](RANCANGAN-PERBAIKAN-ARSITEKTUR-BE.md) dan [Catatan implementasi](IMPLEMENTASI-REVISI-ARSITEKTUR.md). Ketentuan lama tentang Bearer/localStorage, SPV multi-area, kalender bisnis per timezone proyek, dan kebebasan melompati tanggal telah digantikan. Bagian historis di bawah perlu dibaca dengan revisi ini.


> Dokumen hasil **Phase 5 (Development Planning)** oleh skill `development-planning`.
> Disimpan sebagai `docs/07-development-plan.md`. Memecah PRD (`02-prd.md`) dan System Design (`03`–`06`) menjadi strategi eksekusi tim 2 Fullstack Developer dan matriks keterlacakan. Riwayat task Fase Produk 1 dipertahankan. Fase Produk 2 berisi satu shared gate (`TASK-10`) dan sepuluh task prioritas (`TASK-11`–`TASK-20`) yang disetujui pengguna.

---

## 1. Strategi Eksekusi & Topologi Tim (Multi-Repo — 2 Fullstack Vertical Slice)

- **Topologi Repositori**: **Multi-Repository (2 Repositori Git Terpisah)**. Workspace saat ini berisi repo Backend di `be/` dan repo Frontend di `fe/`. Setiap `TASK-*` fullstack menggunakan branch dengan scope yang sama di kedua repo; perubahan tiap task tetap terisolasi pada modulnya.
- **Mode Eksekusi**: `Team — Fullstack Vertical Slice (End-to-End BE + FE + Test per Modul)`
- **Jumlah Developer & Komposisi**: **2 Orang Fullstack Developer (`Dev A` & `Dev B`)**
- **Kesepakatan Pembagian Kerja Sesi Aktif**:
  - **`M0 — Shared Foundation` (`TASK-01` BE & `TASK-02` FE)**: Di-handle langsung oleh **User (`Dev B`)** sebagai penanggung jawab setup awal kedua repositori hingga ter-merge ke `develop`.
  - **Jalur Aktif User Setelah `M0`**: **`Track 2 (Dev B)`** (`TASK-06`, `TASK-07`, `TASK-09`).
  - **Jalur Rekan Tim Setelah `M0`**: **`Track 1 (Dev A)`** (`TASK-03`, `TASK-04`, `TASK-05`, `TASK-08`).
  - **Fase Produk 2**: `TASK-10` adalah gerbang bersama milik Dev A. Setelah merge ke `develop` di BE dan FE, Dev A mengerjakan jalur laporan/PDF (`TASK-12`, `TASK-13`, `TASK-14`, `TASK-15`, `TASK-18`) dan Dev B mengerjakan jalur project/operasional (`TASK-11`, `TASK-17`, `TASK-16`, `TASK-19`, `TASK-20`). Kedua jalur memiliki prioritas yang sama dan tidak bergantung pada hasil jalur lain.
- **Aturan Synchronization Gate (`M0 Foundation`)**:
  - `M0` (`TASK-01` Backend Foundation & `TASK-02` Frontend Foundation) **wajib diselesaikan dan di-merge ke branch `develop`** pada kedua repositori sebelum `Track 1` dan `Track 2` dimulai.
  - Karena `TASK-01` sudah menyertakan **Prisma Schema lengkap (9 tabel Fase 1)** beserta **Database Seed awal** (akun `OWNER`/`ADMIN`/`SUPERVISOR`, 1 Project sampel, 2 Area sampel, dan `AreaAssignment` aktif), maka begitu `M0` masuk ke `develop`, **Track 1 (`Dev A`) dan Track 2 (`Dev B`) dapat langsung bekerja 100% paralel tanpa saling menunggu**.

### 1.1 Peta Pembagian Modul Vertikal (Workstream Ownership — Bebas Konflik Git)

| Track / PIC | Peran | Modul Vertikal yang Dipegang (End-to-End: BE + FE + Tests) | Isolasi Direktori Kerja (BE & FE) | Prasyarat / Cross-Track Dependency |
| :--- | :--- | :--- | :--- | :--- |
| **`Sync Gate (M0)`**<br>*(Dev B — Setup Owner)* | Fullstack | • **BE (`TASK-01` di `archistudio-backend`)**: Prisma Schema & Seed, `AppErrors`, `ResponseHelper`, `date.helper.ts`, `storage.adapter.ts` (R2), `AuthMiddleware`, Modul `auth`<br>• **FE (`TASK-02` di `archistudio-frontend`)**: Design Tokens, Axios Interceptor, `useAuthStore`, `OfficeAppShell`, `FieldAppShell`, `<AsyncStateView>`, `<ServerDataTable>`, Halaman `/login` | **BE:** `prisma/`, `src/configs/`, `src/helpers/`, `src/middlewares/`, `src/utils/`, `src/features/auth/`<br>**FE:** `src/app/(auth)/`, `src/components/ui/`, `src/components/shared/`, `src/lib/`, `src/stores/` | Dokumen `00` s/d `06` disetujui |
| **`Track 1 (Dev A)`**<br>*Scope Back-Office, Master Data, Dashboard & PDF* | Fullstack | 1. **Manajemen Anggota (`TASK-03`)**: `users` API + `/members` UI<br>2. **Manajemen Project (`TASK-04`)**: `projects` API + `/projects` UI<br>3. **Manajemen Area & Riwayat Penugasan (`TASK-05`)**: `areas` & `assignments` API + `/projects/[projectId]` UI<br>4. **Dashboard, Buka Kunci > 3 Hari & Export PDF Opsi A (`TASK-08`)**: `dashboard` & `pdf-export` API + `/dashboard` UI | **BE:** `src/features/user/`, `src/features/project/`, `src/features/area/`, `src/features/dashboard/`, `src/features/pdf-export/`, `src/utils/pdf/`<br>**FE:** `src/app/(office)/members/`, `src/app/(office)/projects/`, `src/app/(office)/dashboard/`, `src/components/office/member/`, `project/`, `dashboard/` | `M0` selesai di `develop` (untuk `TASK-08` menggunakan tabel `DailyReport` & helper kunci bertahap) |
| **`Track 2 (Dev B)`**<br>*Scope Field Operations, Upload R2, Kunci Bertahap & Laporan Harian* | Fullstack | 1. **Direct Upload R2 & Mesin Kunci Bertahap Tugas Supervisor (`TASK-06`)**: `uploads` & `my-areas-status` API + `/field/tasks` & `PhotoUploadQueue` UI<br>2. **Form Laporan Harian (Kerja & Tanpa Kerja), Paraf Otomatis & Auto-Backup (`TASK-07`)**: `reports` Draft/Submit API + `/field/reports/new` & `/field/history` UI<br>3. **Daftar/Detail Laporan Penuh & Revisi Owner Snapshot JSON (`TASK-09`)**: `reports` Read/Revise API + `/reports` & `/reports/[reportId]` UI | **BE:** `src/features/upload/`, `src/features/report/`<br>**FE:** `src/app/(field)/`, `src/app/(office)/reports/`, `src/components/field/task/`, `src/components/field/report/`, `src/components/office/report/` | `M0` selesai di `develop` (memakai data Project/Area dari seed `M0` selama `Track 1` membangun UI CRUD Project/Area) |

```mermaid
flowchart LR
    subgraph M0["🛑 M0: Shared Foundation (Sync Gate)"]
        T01["TASK-01: BE Core, Prisma + Seed,\nR2 Adapter, Date Helper & Auth API"]
        T02["TASK-02: FE Core, Design Tokens,\nAppShells, Primitives & /login"]
    end

    subgraph TRACK1["👨‍💻 Jalur Track 1 (Dev A — Back-Office, Master & Output)"]
        T03["TASK-03: Manajemen Anggota\n(users BE + /members FE)"]
        T04["TASK-04: Manajemen Project\n(projects BE + /projects FE)"]
        T05["TASK-05: Area & Riwayat Penugasan\n(areas BE + /projects/[id] FE)"]
        T08["TASK-08: Dashboard, Unlock > 3 Hari\n& Export PDF Opsi A"]
        T03 --> T04 --> T05 --> T08
    end

    subgraph TRACK2["👨‍💻 Jalur Track 2 (Dev B — Field Ops, Upload R2 & Reports)"]
        T06["TASK-06: Direct Upload R2 &\nKunci Bertahap (/field/tasks)"]
        T07["TASK-07: Form Laporan Harian,\nParaf Otomatis & /field/history"]
        T09["TASK-09: Detail Laporan Penuh &\nRevisi Owner Snapshot (/reports)"]
        T06 --> T07 --> T09
    end

    M0 -- "Merge ke develop" --> TRACK1
    M0 -- "Merge ke develop" --> TRACK2
```

### 1.2 Jalur Paralel Fase Produk 2

Semua task fitur `TASK-11`–`TASK-20` berstatus **prioritas Fase 2**. Setelah `TASK-10` di-merge ke `develop` di kedua repo, kedua jalur dimulai paralel. Urutan di dalam jalur menghindari dua task dari developer yang sama mengedit file/modul bersama pada saat bersamaan; urutan itu bukan dependensi antar-Developer.

```mermaid
flowchart LR
    G["TASK-10: Shared Sync Gate<br/>merge BE + FE"]
    subgraph A["Dev A — Laporan & PDF"]
        A12["TASK-12: Admin Unlock"] --> A13["TASK-13: EXIF & Label"]
        A13 --> A14["TASK-14: Arsip Laporan"]
        A14 --> A15["TASK-15: PDF Harian"]
        A15 --> A18["TASK-18: PDF Periode"]
    end
    subgraph B["Dev B — Project & Operasional"]
        B11["TASK-11: Penugasan Multi-Area"] --> B17["TASK-17: Archive Project"]
        B17 --> B16["TASK-16: Pembayaran"]
        B16 --> B19["TASK-19: Drawing & Dokumen"]
        B19 --> B20["TASK-20: Comms"]
    end
    G --> A12
    G --> B11
```

**Tidak ada dependensi lintas jalur setelah `TASK-10`.** Tiap task memakai kontrak API/schema yang sudah disepakati dan dapat dikembangkan tanpa menunggu task milik developer lain.

### 1.3 Shared File Touchpoints & Gate Pemilihan Track di Phase 7
- **🛑 Human Gate Pemilihan Track (Pintu Masuk Phase 7)**: Saat memulai sesi Phase 7, manusia wajib memilih scope yang akan dikerjakan. Untuk task Fase 1 pilih M0/Track 1/Track 2 atau `TASK-XX`; untuk Fase 2 pilih gerbang `TASK-10`, Track A (Dev A), Track B (Dev B), atau task spesifik `TASK-11`–`TASK-20`.
- **File Bersama (*Shared Touchpoints*) yang Dijaga Saat Merge**:
  1. `be/prisma/schema.prisma` dan `be/src/utils/errors/errors.ts`: TASK-10 menyiapkan model/field serta kode error yang diperlukan seluruh cakupan Fase 2. Task fitur tidak mengubah schema bersama; repository/service fitur memakai model final dari gerbang.
  2. `be/src/routes/index.ts`: TASK-10 menyiapkan mount router modular untuk semua fitur Fase 2. Setelah gerbang, task hanya mengubah file router fitur masing-masing, bukan registry pusat.
  3. `be/src/features/upload/`: TASK-10 menyiapkan dispatch/policy upload per purpose. Foto laporan, bukti pembayaran, Drawing/dokumen, dan lampiran Comms memakai file policy terpisah agar Dev A dan Dev B tidak mengedit service/validation pusat yang sama.
  4. `fe/src/app/globals.css`, layout, dan navigasi: TASK-10 menyelaraskan token warna dengan Login dan menyiapkan titik ekstensi per fitur. Task fitur mengubah halaman/komponen masing-masing; tidak mengubah shell dan konfigurasi navigasi bersama.
  5. Detail project disentuh TASK-11 dan TASK-17 pada jalur Dev B secara berurutan. Halaman/modul laporan dan PDF dikerjakan berurutan pada jalur Dev A. Penugasan pemilik ini mencegah konflik pada komponen detail dan layanan yang dipakai bersama.
  6. Setiap task fullstack memakai branch berscope sama di repo `be` dan `fe`. Perubahan route, tipe API, dan komponen berada pada file domain task; integrasi tidak memerlukan Dev A mendaftarkan ulang router milik Dev B.

---

## 2. Fase & Milestone Pembangunan (Development Milestones — Fase Produk 1)

| Milestone | Fokus & Tujuan | Task yang Dicakup | Prasyarat (Dependencies) |
| :--- | :--- | :--- | :--- |
| **M0 — Foundation & Core Auth** *(Sync Gate)* | Setup BE/FE (`@latest`), Prisma schema 9 tabel + SQL partial index + seed, `AppErrors`, `date.helper`, `storage.adapter` (R2), Auth JWT Header Bearer + `/login` | `TASK-01`, `TASK-02` | Dokumen `00` s/d `06` disetujui |
| **M1 — Master Data & Area Assignment** *(Track 1)* | Manajemen Anggota (`OWNER`/`ADMIN`), Project (`timezone` & `routineHolidays`), Area & Riwayat Penugasan Supervisor (`startDate`/`endDate`) | `TASK-03`, `TASK-04`, `TASK-05` | `M0` ter-merge ke `develop` |
| **M2 — Field Upload, Progressive Lock & Daily Report** *(Track 2)* | Presigned Upload Cloudflare R2 + kompresi browser, Mesin Kunci Bertahap (`/field/tasks`), Form Laporan Kerja & Tanpa Kerja + Paraf Otomatis + Auto-backup `localStorage` | `TASK-06`, `TASK-07` | `M0` ter-merge ke `develop` *(berjalan paralel dengan M1)* |
| **M3 — Monitoring, Revision Changelog & PDF Export** *(Track 1 & Track 2)* | Detail laporan penuh + Revisi Owner ber-snapshot JSON (`Track 2`), serta Dashboard keterlambatan, Buka Kunci > 3 Hari, & Export PDF Opsi A (`Track 1`) | `TASK-08`, `TASK-09` | `M1` & `M2` selesai |

### 2.1 Scope Prioritas Fase Produk 2

Seluruh cakupan berikut menjadi prioritas setelah `TASK-10`. Lima keputusan laporan harian yang baru disepakati berada di `TASK-11`–`TASK-15`. Fitur lain Fase 2 yang sebelumnya tercatat sebagai backlog juga masuk prioritas: pembayaran, Archive Project, PDF bulanan/rentang, Drawing, dokumen keluar, dan Comms (`TASK-16`–`TASK-20`).

#### Rencana Task Fase 2 (semua task prioritas)

`TASK-10` adalah synchronization gate bersama milik Dev A. Setelah merge, Track A dan Track B bekerja paralel sesuai urutan anti-konflik di Bagian 1.2.

| Task ID | Urutan / Track | PIC | Cakupan Layer & Isolasi File | Nama Fitur / Branch | Jejak `US-*` / `AC-*` / `BR-*` | Endpoint API (`05`) & Halaman UI (`06`) | Dependensi / Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `TASK-10` | Fase2-M0 — Shared Sync Gate | **Dev A** | BE: schema lengkap Fase 2 di `be/prisma/schema.prisma`; error catalog; mount router modul; fondasi policy upload per purpose dan lazy loader PDF server-only. FE: token global diselaraskan dengan palet Login persis seperti `docs/06-ui-design.md`, shell/layout/navigasi modular, serta route slots untuk fitur. Menyiapkan field `DailyReport.archivedAt`, `ReportPhoto.takenAt/uploadedAt` dan seluruh model Fase 2 agar task fitur tidak berebut schema/registry. | Shared contracts & foundation<br>`feat/phase2-shared-shell-contracts` | `US-23`; `AC-23.1`; `BR-03`, `BR-32`..`BR-40` | `POST /api/v1/uploads/sign`; `/projects` dan route fitur Fase 2; navigasi global/project/HR/Archive. | **Shared gate**; wajib merge ke `develop` di BE dan FE sebelum TASK-11–20. |
| `TASK-11` | Fase2-M1 — Track B, urutan 1 | **Dev B** | BE: `be/src/features/area/area.*`. FE: tipe/API/hooks area dan `fe/src/components/office/project/AssignSupervisorModal.tsx`, `AssignmentHistoryDrawer.tsx`, `ProjectDetailContent.tsx`. Supervisor yang sama dapat ditugaskan ke beberapa area/project; scope data supervisor tetap dibatasi backend. | Penugasan Multi-Area<br>`feat/phase2-multi-area-assignment` | `US-24`; `AC-24.1`, `AC-24.2`; `BR-09` | `POST/GET /api/v1/areas/:areaId/assignments` ↔ detail `/projects/[projectId]`. | Setelah TASK-10; `ProjectDetailContent.tsx` dipakai berurutan lagi oleh TASK-17. **Prioritas** |
| `TASK-12` | Fase2-M1 — Track A, urutan 1 | **Dev A** | BE: `be/src/features/report/report-unlock.*`, `report-lock.*`, dan dashboard service/controller/repository. FE: report-lock API/hooks/types serta `fe/src/components/office/dashboard/AreaUnlockModal.tsx`, `DashboardAreaTable.tsx`, `DashboardContent.tsx`. Backend menghitung ambang >3 hari kerja dan memeriksa role; UI menampilkan hasil API. | Admin Unlock Laporan<br>`feat/phase2-admin-report-unlock` | `US-25`; `AC-25.1`, `AC-25.2`; `BR-22` | `POST /api/v1/reports/areas/:areaId/unlock`, `GET /api/v1/dashboard/summary`, `GET /api/v1/dashboard/supervisor-lateness` ↔ `/dashboard`. | Setelah TASK-10; urutan awal jalur A. **Prioritas** |
| `TASK-13` | Fase2-M1 — Track A, urutan 2 | **Dev A** | BE: policy foto laporan di `be/src/features/upload/` dan metadata pada modul `report`. FE: upload queue/form/detail pada `fe/src/components/field/report/PhotoUploadQueue.tsx`, `DailyReportEditor.tsx`, `fe/src/components/office/report/ReportDetailContent.tsx` serta tipe/API khusus. FE membaca EXIF sebelum kompresi melalui reader yang dimuat hanya pada alur upload. Backend menyimpan `takenAt/uploadedAt` dan menetapkan label keterlambatan; EXIF tidak wajib. | EXIF & Label Terlambat<br>`feat/phase2-report-exif-label` | `US-16`; `AC-16.1`, `AC-16.2`; `BR-18`, `BR-23` | Alur upload foto serta `POST /api/v1/reports/draft`, `PUT /:id/draft`, `POST /:id/submit` ↔ form lapangan dan detail laporan. | Setelah TASK-10; setelah TASK-12 pada jalur A untuk mengisolasi modul laporan. **Prioritas** |
| `TASK-14` | Fase2-M1 — Track A, urutan 3 | **Dev A** | BE: archive query/helper di `be/src/features/report/report.repository.ts` dan `report.service.ts`. FE: `fe/src/app/(office)/reports/page.tsx`, `OfficeReportListContent.tsx`, serta komponen baru `ArchivedReportList.tsx`. Backend menjalankan archive lazy dan idempoten tanpa cron; laporan lampau yang berhasil dikirim langsung diarsipkan. Draft/tanggal tanpa laporan tetap tunggakan. | Arsip Laporan Harian<br>`feat/phase2-daily-report-archive` | `US-26`; `AC-26.1`, `AC-26.2`; `BR-25` | `GET /api/v1/reports/archive`, daftar/detail laporan ↔ `/reports?view=archive` dan `/reports/[reportId]`. | Setelah TASK-10; berurutan setelah TASK-13 pada jalur laporan. **Prioritas** |
| `TASK-15` | Fase2-M1 — Track A, urutan 4 | **Dev A** | BE: daily endpoint/template pada `be/src/features/pdf-export/` dan loader server-only di `be/src/utils/pdf/`. FE: `fe/src/lib/api/pdf-export.api.ts` dan export control laporan. Role, tanggal, dan kelengkapan semua area diperiksa sebelum dynamic import `pdfmake`/font; PDF dibuat atas permintaan, memuat arsip historis, dan tanpa placeholder. | PDF Harian On-Demand<br>`feat/phase2-daily-pdf-efficiency` | `US-27`; `AC-27.1`, `AC-27.2`; `BR-29`, `BR-30` | `GET /api/v1/exports/daily-report-pdf` ↔ export dari halaman laporan. | Setelah TASK-10; jalur A mengikuti task laporan sebelumnya agar penggunaan data arsip konsisten. **Prioritas** |
| `TASK-16` | Fase2-M1 — Track B, urutan 3 | **Dev B** | BE: modul baru `be/src/features/payment/` dan policy `payment-proof`. FE: `fe/src/app/(office)/hr/` dan `fe/src/components/office/payment/`. Bukti JPG/PNG opsional maks. 2 MB; data global tanpa relasi project; akses Owner saja ditegakkan backend. | Pembayaran Freelance/Agent<br>`feat/phase2-global-payments` | `US-17`; `AC-17.1`; `BR-36` | `GET/POST /api/v1/payments/people`, `GET/POST /api/v1/payments/people/:personId/records`, `PATCH /api/v1/payments/records/:id` ↔ halaman HR Freelance/Agent. | Setelah TASK-10; urutan lokal Track B setelah task detail project. **Prioritas** |
| `TASK-17` | Fase2-M1 — Track B, urutan 2 | **Dev B** | BE: `be/src/features/project/project.*`. FE: halaman baru `fe/src/app/(office)/archive/page.tsx`, `fe/src/components/office/project/ProjectDetailContent.tsx`, dan `ConfirmArchiveProjectDialog.tsx`. Hanya Owner complete/archive/restore; Owner/Admin membaca Archive; project arsip baca saja. | Archive Project<br>`feat/phase2-project-archive` | `US-22`; `AC-22.1`; `BR-12`, `BR-39` | `POST /api/v1/projects/:id/complete`, `POST /:id/archive`, `POST /:id/restore`, `GET /api/v1/projects/archive` ↔ `/archive`, detail project. | Setelah TASK-10; urutan lokal setelah TASK-11 karena panel detail project dipakai bersama. **Prioritas** |
| `TASK-18` | Fase2-M1 — Track A, urutan 5 | **Dev A** | BE: file layanan/validasi khusus periode di `be/src/features/pdf-export/`. FE: route anak `fe/src/app/(project)/projects/[projectId]/document-in/reports/monthly` dan `daily` beserta komponen periodik. Bulanan hanya empat metrik per area; rentang maksimal 7 hari dan berisi laporan/foto lengkap. Memakai runtime PDF lazy server-only dari TASK-10. | PDF Bulanan & Rentang Harian<br>`feat/phase2-period-report-pdf` | `US-21`; `AC-21.1`, `AC-21.2`; `BR-29`, `BR-37`, `BR-38` | `GET /api/v1/exports/monthly-report-pdf`, `GET /api/v1/exports/daily-report-range-pdf` ↔ halaman report periodik per project. | Setelah TASK-10; urutan lokal setelah TASK-15 agar modul PDF bersama tidak diedit bersamaan. **Prioritas** |
| `TASK-19` | Fase2-M1 — Track B, urutan 4 | **Dev B** | BE: `be/src/features/drawing/`, `be/src/features/project-document/`, policy upload masing-masing. FE: route anak project `drawings` dan `document-out` beserta komponen domain. Drawing: semua role internal dapat melihat, Owner unggah/arsip, JPG/PNG/WebP maks. 4 MB. Dokumen: Owner saja, PDF/Word/Excel maks. 5 MB/file, dapat dihapus. | Drawing & Dokumen Keluar<br>`feat/phase2-project-drawings-documents` | `US-18`, `US-19`; `AC-18.1`, `AC-19.1`; `BR-32`..`BR-34` | Drawing: `GET/POST /api/v1/projects/:projectId/drawings`, `POST /api/v1/drawings/:id/archive`. Dokumen: `GET/POST /api/v1/projects/:projectId/documents`, `DELETE /api/v1/documents/:id` ↔ route anak `drawings` dan `document-out`. | Setelah TASK-10; urutan lokal setelah TASK-16. **Prioritas** |
| `TASK-20` | Fase2-M1 — Track B, urutan 5 | **Dev B** | BE: modul `be/src/features/comms/` dan policy `comms-attachment`. FE: route anak Comms project dan komponen domain. Owner mencatat tanggal, arah, subjek, catatan singkat, dan lampiran opsional PDF/Word/Excel maks. 5 MB. | Comms Project<br>`feat/phase2-project-comms` | `US-20`; `AC-20.1`; `BR-35` | `GET/POST /api/v1/projects/:projectId/comms`, `PATCH /api/v1/comms/:id` ↔ route anak Comms project. | Setelah TASK-10; urutan lokal setelah TASK-19. **Prioritas** |

**Aturan pemisahan kerja Fase 2:**
- Setiap task fullstack mencakup BE 4-layer, FE sesuai 4-layer, validasi aturan/role/file di backend, empat state UI, dan automated tests untuk AC task tersebut.
- **Satu pemilik file bersama:** Dev A mengelola schema/error catalog, route registry, shared upload policy dispatcher, runtime lazy PDF, shell/navigasi, dan warna token hanya dalam TASK-10. Task fitur tidak mengubah file-file bersama itu.
- **Pemisahan jalur:** Dev A hanya mengerjakan report-lock, report photo metadata/status, archive report, dan PDF. Dev B mengerjakan assignment/project, pembayaran, Drawing, dokumen, dan Comms. Task project detail dan task upload yang memakai permukaan serupa dikerjakan berurutan oleh Dev B.
- **Kontrak & integrasi:** TASK-10 menyiapkan router modular dan policy upload per purpose sehingga tiap fitur hanya mengisi modulnya sendiri. Setiap task membuat branch berscope sama di repo BE dan FE. Tidak ada pendaftaran router oleh Dev A setelah pekerjaan Dev B selesai.
- **Urutan lintas developer:** Setelah TASK-10 merge di kedua repo, jalur A dan B berjalan paralel. Satu-satunya sinkronisasi lintas jalur adalah shared gate TASK-10; tidak ada task A yang menunggu output task B ataupun sebaliknya.

### 2.2 Blocker Keputusan

Tidak ada blocker keputusan bisnis untuk cakupan TASK-10–TASK-20. BR-09, BR-22, BR-23, BR-25, dan BR-30 telah berstatus `Disepakati` dan dipetakan ke TASK-11–TASK-15. Rincian teknis EXIF, arsip lazy tanpa cron, dan PDF lazy-load mengacu pada `docs/03-system-design.md`, `docs/04-database-erd.md`, dan `docs/05-api-contract.md`.

### 2.3 Addendum Revisi Mobile — Splash Login

Spesifikasi splash login lintas role dicatat sebagai task FE pada branch revisi mobile aktif. Task ini memakai dependency Motion yang sudah ada dan tidak membutuhkan perubahan API atau schema.

| Task ID | Repositori / Cakupan | Nama Fitur / Branch | Jejak Kebutuhan | Dependensi / Status |
| :--- | :--- | :--- | :--- | :--- |
| `TASK-21` | FE: `LoginSplashLayer`, script pra-paint, CSS skip, shared Motion config, reduced motion, serta aksesibilitas splash mobile | Splash Login Mobile & Motion Tokens<br>`feat/supervisor-mobile-revisions` | `US-30`; `AC-30.1`, `AC-30.2`; `NFR-09`; `ADR-12` | Mengikuti `docs/02-prd.md`, `docs/03-system-design.md`, `docs/06-ui-design.md`, dan `fe/docs/login-splash-motion.md`; spesifikasi telah dicatat. |

---

## 3. Peta Urutan Pengerjaan per Fitur (Layer Dependency Order)

Untuk setiap `TASK-*` yang dibangun pada Phase 7, pengerjaan wajib mengikuti urutan bebas-blokir dan batas Clean Code (**≤ 200 baris/file**, **≤ 15–25 baris/fungsi**, `strict: true`):
1. **Database & Migration**: Pastikan model/indeks di `prisma/schema.prisma` tersedia dari shared gate yang berlaku (`M0` untuk Fase 1, `TASK-10` untuk Fase 2).
2. **Backend 4-Layer**: `AppErrors` (`errors.ts`) → `*.validation.ts` & `*.type.ts` → `*.repository.ts` (`Prisma.validator` & `$transaction`) → `*.helper.ts` & `*.service.ts` (logika `BR-*`) → `*.controller.ts` (`ResponseHelper`) & `*.route.ts`. Router fitur Fase 2 didaftarkan melalui mount modular yang disiapkan TASK-10; task fitur tidak mengubah registry pusat.
3. **Frontend 4-Layer**: `src/types/api/*.types.ts` → `src/lib/validation/*.validation.ts` → `src/lib/api/*.api.ts` → `src/hooks/*.hooks.ts` (`useQuery`/`useMutation` + toast `sonner`) → `src/components/<domain>/<feature>/*.tsx` (`<AsyncStateView>`) → `src/app/**/page.tsx`.
4. **Verification**: Automated Tests (`write-tests`) + Typecheck (`npx tsc --noEmit`) + Lint (`npm run lint`) + Build (`npm run build`).

---

## 4. Matriks Task & Keterlacakan (Task Traceability Matrix — Fase 1)

| Task ID | Milestone | Track / PIC | Cakupan Layer | Nama Fitur / Modul | Branch Git (`<type>/<scope>-<slug>`) | Jejak `US-*` | Jejak `AC-*` | Jejak `BR-*` (`Disepakati`) | Endpoint API (`05`) & Halaman UI (`06`) | Status |
| :--- | :---: | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| `TASK-01` | M0 | `Sync Gate (Dev B)` | `BE Foundation + Auth` | Fondasi BE, Prisma Schema 9 Tabel + Seed, `AppErrors`, `date.helper`, `storage.adapter` (R2), & Modul Auth JWT Header | `feat/auth-backend-foundation` | `US-01` | `AC-01.1`, `AC-01.2` | `BR-04`, `BR-05`, `BR-06` | `POST /api/v1/auth/login`, `/refresh`, `/logout`, `GET /me` | `[x] Merged ke develop` |
| `TASK-02` | M0 | `Sync Gate (Dev B)` | `FE Foundation + Auth` | Fondasi FE, Design Tokens, Axios Auto-Refresh, `OfficeAppShell`, `FieldAppShell`, `<AsyncStateView>`, `<ServerDataTable>`, & Halaman `/login` | `feat/auth-frontend-foundation` | `US-01` | `AC-01.1`, `AC-01.2` | `BR-04`, `BR-05` | `/login`, `AuthBootstrap`, `OfficeAppShell`, `FieldAppShell` | `[x] Merged ke develop` |
| `TASK-03` | M1 | `Track 1 (Dev A)` | `Fullstack E2E` | Manajemen Anggota Berbasis Peran, Reset Sandi Manual & Soft Nonaktif (`user`) | `feat/user-member-management` | `US-02`, `US-03` | `AC-01.2`, `AC-02.1`, `AC-03.1` | `BR-01`, `BR-02`, `BR-04`, `BR-05`, `BR-06` | `GET/POST/PATCH /api/v1/users`, `PATCH /:id/reset-password`, `PATCH /:id/status` ↔ `/members` | `[x] Merged ke develop` |
| `TASK-04` | M1 | `Track 1 (Dev A)` | `Fullstack E2E` | Manajemen Project, Zona Waktu IANA & Hari Libur Rutin (`project`) | `feat/project-management` | `US-04` | `AC-04.1` | `BR-03`, `BR-07`, `BR-11`, `BR-13` | `GET/POST/PATCH /api/v1/projects`, `GET /:id`, `PATCH /:id/archive` ↔ `/projects` | `[x] Merged ke develop` |
| `TASK-05` | M1 | `Track 1 (Dev A)` | `Fullstack E2E` | Manajemen Area & Riwayat Penugasan Supervisor Ber-Tanggal (`area` & `assignment`) | `feat/area-supervisor-assignment` | `US-05`, `US-06` | `AC-05.1`, `AC-06.1` | `BR-03`, `BR-08`, `BR-10`, `BR-13` | `GET/POST /api/v1/projects/:projectId/areas`, `PATCH /api/v1/areas/:areaId`, `POST/GET /api/v1/areas/:areaId/assignments` ↔ `/projects/[projectId]` | `[x] Merged ke develop` |
| `TASK-06` | M2 | `Track 2 (Dev B)` | `Fullstack E2E` | Direct Upload Foto Cloudflare R2 (Kompresi & Retry) + Mesin Kunci Bertahap Tugas Supervisor (`upload` & `report-lock`) | `feat/upload-and-progressive-lock` | `US-07`, `US-08`, `US-10` | `AC-07.1`, `AC-08.2`, `AC-10.1` | `BR-03`, `BR-10`, `BR-11`, `BR-16`, `BR-20` | `POST /api/v1/uploads/sign`, `POST /uploads/view-urls`, `GET /api/v1/reports/my-areas-status` ↔ `/field/tasks`, `PhotoUploadQueue` | `[x] Merged ke develop` |
| `TASK-07` | M2 | `Track 2 (Dev B)` | `Fullstack E2E` | Formulir Laporan Harian (Kerja & Tanpa Kerja), Paraf Otomatis, Cutoff `17:00` & Auto-Backup `localStorage` (`report`) | `feat/daily-report-submission` | `US-08`, `US-09`, `US-10` | `AC-08.1`, `AC-08.2`, `AC-08.3`, `AC-09.1`, `AC-10.1` | `BR-13`..`BR-21`, `BR-26`, `BR-27` | `POST /api/v1/reports/draft`, `PUT /:id/draft`, `POST /:id/submit` ↔ `/field/reports/new`, `/field/history` | `[x] Merged ke develop` |
| `TASK-08` | M3 | `Track 1 (Dev A)` | `Fullstack E2E` | Dashboard Monitoring, Buka Kunci Tunggakan > 3 Hari & Export PDF Opsi A (`dashboard` & `pdf-export`) | `feat/dashboard-and-pdf-export` | `US-11`, `US-12`, `US-15` | `AC-11.1`, `AC-15.1` | `BR-11`, `BR-18`, `BR-21`, `BR-27`..`BR-29`, `BR-31` | `GET /api/v1/dashboard/summary`, `/supervisor-lateness`, `POST /api/v1/reports/areas/:areaId/unlock`, `GET /api/v1/exports/daily-report-pdf` ↔ `/dashboard`, `PdfExportPreviewDialog` | `[x] Verified (Siap Commit)` |
| `TASK-09` | M3 | `Track 2 (Dev B)` | `Fullstack E2E` | Daftar & Detail Laporan Penuh di Aplikasi + Revisi Owner Ber-Snapshot JSON (`report-revision`) | `feat/report-detail-and-owner-revision` | `US-13`, `US-14` | `AC-07.1`, `AC-14.1` | `BR-02`, `BR-03`, `BR-24`, `BR-26`, `BR-27`, `BR-28` | `GET /api/v1/reports`, `GET /api/v1/reports/:id`, `PATCH /api/v1/reports/:id/revise` ↔ `/reports`, `/reports/[reportId]`, `/field/reports/[reportId]` | `[x] Merged ke develop` |

## 5. Addendum — TASK-22: Pemisahan Route Office dan Field

| Task ID | Mode / Cakupan | Fitur | Jejak | Endpoint dan Route | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TASK-22` | Solo — Fullstack E2E; tanpa perubahan database | Route FE `/office/**` dan `/field/**`, API `/api/v1/office/**` dan `/api/v1/field/**`, redirect kompatibilitas, serta namespace query cache. Revisi Supervisor Project dipertahankan. | `US-23`, `AC-23.1`, `BR-03`, `BR-40`, `NFR-03` | Kontrak di Addendum `docs/05-api-contract.md` dan route map di Addendum `docs/06-ui-design.md`. | Implementasi selesai di branch aktif `feat/supervisor-mobile-revisions`; verifikasi build/typecheck belum dijalankan. |

### Cakupan file utama
- **FE:** route entries di `fe/src/app/(office)/office/**` dan `fe/src/app/(field)/field/**`; alias route lama; `AuthBootstrap`, `auth.store`, `OfficeAppShell`, `FieldAppShell`, Project Switcher, API clients/hooks dan query keys.
- **BE:** router permukaan di `be/src/routes/**`, adapter route domain per Office/Field, mount di `be/src/routes/index.ts`; service/repository yang sudah ada dipakai bersama.
- **Dokumen:** Addendum pada `docs/03-system-design.md`, `docs/05-api-contract.md`, dan `docs/06-ui-design.md`.
- **Tidak termasuk:** perubahan ERD/schema, migrasi DB, atau revisi styling.

## 6. Addendum Paket A — Urutan Implementasi E2E (2026-12-01)

> Addendum ini menjadi rencana aktif Paket A dan menggantikan task lama yang menyebut kunci laporan, `Tertunggak`, atau shell Field tunggal. Pengguna meminta pemisahan kerja berdasarkan paket E2E, bukan pemisahan horizontal BE/FE. Paket B tetap pekerjaan terpisah untuk HR/Agent/Owner notes.

### 6.1 Pemilik Paket dan Isolasi

| Pemilik | Worktree | Branch | E2E ownership |
|---|---|---|---|
| Developer A | `management-laporan/.worktrees/paket-a-be` + `management-laporan/.worktrees/paket-a-fe` | `feat/field-e2e-package-a` pada kedua repo | Semua Paket A: backend + frontend + integrasi field/office |
| Developer B | Paket B terpisah | Branch Paket B terpisah | HR Agent payment + catatan Owner, tidak mengubah model Expense atau alur field Paket A |

Schema, Prisma client/pool, auth bootstrap, role guard, route registry, dan upload infrastructure adalah shared touchpoints Paket A. Developer A mengubahnya satu kali. Developer B tidak bekerja bersamaan pada file shared tersebut; koordinasi kontrak schema/API dilakukan sebelum Paket B implementasi, tanpa mewajibkan Developer A menunggu seluruh fitur Paket B.

### 6.2 Urutan Vertical Slice E2E Paket A

| Task | Urutan / cakupan E2E | Backend | Frontend | Jejak PRD / kontrak | Dependensi |
|---|---|---|---|---|---|
| `PA-01` | Runtime database `pg` adapter dan query baseline | Satu Prisma client singleton melalui `PrismaPg` + satu pool `pg.Pool`; konfigurasi Supabase runtime/transaction pooler dan direct URL migration; shutdown lifecycle; pengamanan env/log. Jangan buat pool/request. | Tidak menambah request; instrumentasi observability FE hanya bila pola telemetry sudah tersedia. | `BR-56`, ADR-15..21 | Awal; package dependency install/generate/migrate mengikuti human gate skill |
| `PA-02` | Assignment multi-role + role-separated bootstrap | `AreaAssignment` menyimpan assignment Supervisor dan Site Manager, satu aktif masing-masing per area; validasi collision dan query scope; response bootstrap role-specific. | `SupervisorAppShell` dan `SiteManagerAppShell`, navigation config, protected route, role landing/redirect, cache isolation. | `US-32`, `BR-42`..`BR-45`, `AC-32.1`..`.2` | PA-01 schema + shared auth/route foundation |
| `PA-03` | Laporan Harian Supervisor tanpa approval/lock | Hapus operasi/guard unlock dan urutan tanggal; derive tepat waktu/terlambat dari cutoff 17:00 WIB, termasuk tepat waktu pada equality; simpan revisi request/audit. Role requestor Supervisor/SM, editor Supervisor; Owner edit existing tetap audit. | Pertahankan form existing; hapus UI lock/tertunggak, label `Terlambat`, revisi context/editor dan confirm ganda. | `US-08`..`US-14`, `US-37`, `BR-13`..`BR-27`, `BR-49` | PA-02 |
| `PA-04` | Laporan Site Manager rutin dan mendesak | `SiteManagerReport` per area, routine weekly unique per area/week, cutoff Sabtu 18:00 WIB, urgent anytime; structured long text/ordered points + image/caption, Owner read. | SM home/page khusus tanpa search/filter, kewajiban per area tampil langsung, form fleksibel panjang + poin/foto caption, urgent CTA; Office read/detail. | `US-33`, `BR-46`..`BR-48`, `AC-33.1`..`.3` | PA-02, upload infrastructure |
| `PA-05` | Laporan Keuangan Supervisor | Expense required category/description/expenseDate/amount/proof and active project/area ownership; weekly aggregate Monday-Sunday by expenseDate in WIB, grouped category, totals and percentages; safe paging and scope. Revision request by SM; Supervisor alone edits; Office read and XLSX export, no PDF. | Finance form/history/detail, weekly category donut and legend, SM/Office read-only summary, revision request context, XLSX action hidden/blocked for Supervisor. | `US-34`..`US-36`, `BR-50`..`BR-55`, `AC-34.1`..`AC-36.2`, `AC-53.1` | PA-02, file upload, schema finance |
| `PA-06` | Integrasi, cutover, dan code review | Verify authorization on direct endpoints, remove/deactivate stale lock paths, query count/scope, adapter lifecycle and migration reset strategy; compare contract. | Verify route redirects and role shells, stale terminology removal outside HR, cache clear/logout, mobile flows and failure states. | seluruh Paket A US/AC/BR, NFR | PA-01..05 complete |

Each PA task is vertical and contains route/controller/service/repository/validation/types plus FE API/hook/components/page when applicable. Files are divided by domain to keep changes isolated. Shared files to coordinate explicitly: `be/prisma/schema.prisma`, migration, `be/src/configs/prisma-client.config.ts`, `be/src/routes/{index,field-api.route,office-api.route}.ts`, role/auth bootstrap, upload purpose registry; `fe/src/app/globals.css`, field shells/navigation, root auth provider, API types barrel and shared query client. Do not split individual task into a separate BE-only and FE-only assignment.

### 6.3 Task Execution and Review Gates

1. Inspect existing behavior and contract in the two Paket A worktrees; preserve unrelated dirty changes in original checkouts.
2. Finish the least-conflicting foundation first (`PA-01`, `PA-02`) and keep API response DTOs synchronized with `docs/05-api-contract.md`.
3. Implement PA-03, PA-04, PA-05 as E2E slices. Update docs when implementation decisions change. Keep each vertical slice deployable and avoid duplicate DB clients or query patterns.
4. Finish with code review against AC/BR and manual review checklist. User performs manual test. Do not run automated tests/typecheck/build unless explicitly requested.
5. DB/package actions covered by the code-development skill’s human gate are presented as exact commands when reached; no automated package install, migration state change, or Git mutation.

### 6.4 Success Criteria for Package A Delivery

- Role-specific direct route and API access are enforced on server, scoped by active/historical area assignment as specified; no data leakage across Supervisor, Site Manager, Owner, or project.
- Daily reports submit directly; 17:00 WIB equality is on time, later submission is `Terlambat`; no date-order lock/unlock or `Tertunggak` outside HR.
- Site Manager can complete mandatory routine reports per area Saturday by 18:00 WIB, submit urgent reports anytime, attach captioned evidence, and Owner can read without approval.
- Expense form requires all five fields; an expense is scoped to Supervisor’s active project/area; weekly aggregate derives from expenseDate Monday–Sunday and chart totals/category percentage reconcile with transaction totals.
- Supervisor cannot export or edit without a revision request; Site Manager/Owner/allowed Office can read by scope and export Excel only; no transfer/balance tracking or PDF finance export.
- Prisma query operations reuse the singleton adapter pool, return only required columns/rows, use indexes/aggregation and bounded pagination; latency and pool telemetry are reviewable without secret leakage.
- Frontend provides distinct shells/pages/navigation for Supervisor and Site Manager, four async states on data pages, responsive form flow, and no stale cache across role/session change.

Traceability covers `US-32`..`US-37`, `AC-32.1`..`AC-37.2`, `AC-53.1`, `AC-56.1`, `BR-42`..`BR-56`, `NFR-01`, `NFR-03`, `NFR-04`, and `NFR-08`.
