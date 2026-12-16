# 08 — Audit Flow Aplikasi, Use Case 4 Role & Activity Diagrams (Revisi Klien)

> **Basis Audit**: Branch `feat/supervisor-mobile-revisions` → Branch Revisi Baru `feat/client-audit-revisions` (pada `archistudio-backend` & `archistudio-frontend`).
> **Tanggal Penyelarasan**: 24 November 2026.
> **Status**: **FINAL & DISETUJUI** — Tersinkronisasi dengan `02-prd.md`, `03-system-design.md`, `04-database-erd.md`, `05-api-contract.md`, `06-ui-design.md`, dan `07-development-plan.md`.

---

## 1. Rekapitulasi Seluruh Keputusan Terkunci

| Kode | Topik | Keputusan Final |
| :--- | :--- | :--- |
| **Masukan 1** | **Fitur `Drawing`** | Hapus konsep `In`/`Out` — cukup **`Drawing`** (1 galeri dokumen hasil desain arsitektur dari Owner ke client, dibaca semua role internal sesuai scope project; upload/arsip tetap eksklusif `OWNER`). |
| **Masukan 2** | **Pemisahan `Comms In` & `Comms Out`** | Dipisah secara eksplisit menjadi **2 halaman berbeda**: `Comms In` (`INBOUND`) dan `Comms Out` (`OUTBOUND`). |
| **`D-01`** | **Relasi `SITE_MANAGER` ↔ `SUPERVISOR`** | Di-assign **per Project** oleh Owner (1 `SITE_MANAGER` per Project membawahi seluruh Supervisor pada area-area di project tersebut; 1 `SITE_MANAGER` boleh memegang beberapa Project). |
| **`D-02`** | **Wewenang `OWNER` vs `ADMIN` pada Area/Plotting** | **Tidak disentuh dulu** — pertahankan implementasi eksisting (`OWNER` & `ADMIN` masih sama). `SITE_MANAGER` & `SUPERVISOR` tidak memiliki wewenang plotting area/supervisor. |
| **`D-03`** | **Jobdesk & UI `SITE_MANAGER`** | Menggunakan pendekatan **Mobile-First (`FieldAppShell`)** seperti `SUPERVISOR`. Pembatasan lanjutan (eksklusivitas Comms, Export PDF, Buka Kunci) akan ditinjau lebih lanjut bersama Mas Archi. |
| **`D-04`** | **Batas Wewenang `OWNER` vs `ADMIN`** | Sementara masih **shared / pertahankan eksisting** sampai ada konfirmasi eksplisit dari Mas Archi. |
| **`D-05`** | **Akses Edit & Hapus `Comms In` / `Comms Out`** | **Create & Read**: semua role yang diizinkan (sesuai scope project). **Edit**: hanya **pembuat sendiri (`createdById`) + `OWNER`**. **Delete**: **ditahan dulu** (backlog eksklusif `OWNER`). |
| **`D-06`** | **Struktur Menu & URL `Comms In` / `Comms Out`** | **Opsi A — Grup menu terpisah `Comms`** berisi 2 halaman: `Comms In` (`/projects/[projectId]/comms/in`) dan `Comms Out` (`/projects/[projectId]/comms/out`). |
| **`D-07`** | **Label Role di UI** | **`Site Manager`** (enum DB & API: `SITE_MANAGER`, mapping label terpusat di frontend). |
| **`K-01`** | **Pelaporan Harian oleh `SITE_MANAGER`** | **`SITE_MANAGER` juga perlu mengisi laporan harian** (di-plot ke Area melalui `AreaAssignment` yang sama dengan `SUPERVISOR`, sekaligus memantau laporan tim di project yang dipegangnya). |
| **`K-02`** | **Status Awal Akses Comms untuk `SUPERVISOR`** | **Tetap dibuka untuk keempat role** (`OWNER`, `ADMIN`, `SITE_MANAGER`, `SUPERVISOR`) melalui satu policy terpusat (`COMMS_ALLOWED_ROLES`) agar mudah dikunci jika Mas Archi berubah keputusan. |
| **`K-03`** | **Model Data Assign `SITE_MANAGER` di Project** | Cukup **1 kolom `siteManagerId` (nullable)** pada tabel `Project` yang dapat diisi/diganti kapan saja. |

---

## 2. Arsitektur Shell & Navigasi 4 Role (Office vs Mobile-First)

```mermaid
flowchart LR
    LOGIN["Login (/login)"] --> ROLE{"Role User"}

    ROLE -- "OWNER / ADMIN" --> OFFICE["OfficeAppShell\n(Desktop & Mobile Responsif)"]
    ROLE -- "SITE_MANAGER" --> FIELD_SM["FieldAppShell — Mode Site Manager\n(Mobile-First)"]
    ROLE -- "SUPERVISOR" --> FIELD_SUP["FieldAppShell — Mode Supervisor\n(Mobile-First)"]

    subgraph OFFICE_NAV["Navigasi Office (OWNER & ADMIN)"]
        O1["Global:\nDashboard, Laporan Harian,\nAnggota Tim, Archive Project\n+ HR Payment (OWNER)"]
        O2["Konteks Project (/projects/[id]):\n1. Project: Overview & Area, Drawing\n2. Comms: Comms In, Comms Out\n3. Document Out: Quotation/BAST/Invoice (OWNER)\n4. Document In: Daily Report, Monthly Report"]
    end

    subgraph SM_NAV["Navigasi Mobile-First SITE_MANAGER"]
        S1["Bottom Nav (4 Tab):\n- Home (/field/home): Tugas Saya + Ringkasan Tim\n- Laporan (/field/reports): Tab Tugas Saya & Tab Laporan Tim\n- Riwayat (/field/history): Filter Milik Saya / Semua Tim\n- Project (/projects): Project Dipegang / Assigned"]
        S2["Detail Project (/projects/[id]):\n- Semua Area & Penanggung Jawabnya\n- Kartu: Drawing (Read-Only)\n- Kartu: Comms In (Akses Penuh)\n- Kartu: Comms Out (Akses Penuh)"]
    end

    subgraph SUP_NAV["Navigasi Mobile-First SUPERVISOR"]
        U1["Bottom Nav (4 Tab):\n- Home (/field/home): Tugas Area Saya\n- Laporan (/field/reports): Isi & Kirim Laporan\n- Riwayat (/field/history): Riwayat Area Saya\n- Project (/projects): Project Assigned Aktif"]
        U2["Detail Project (/projects/[id]):\n- Area Saya\n- Kartu: Drawing (Read-Only)\n- Kartu: Comms In (Akses Penuh*)\n- Kartu: Comms Out (Akses Penuh*)"]
    end

    OFFICE --> O1
    OFFICE --> O2
    FIELD_SM --> S1
    FIELD_SM --> S2
    FIELD_SUP --> U1
    FIELD_SUP --> U2
```

---

## 3. Activity Diagrams Final (End-to-End)

### 3.1 Setup Project, Assign `siteManagerId` & Plotting Area

```mermaid
flowchart TD
    A0(["Mulai: Setup Project"]) --> A1["OWNER / ADMIN:\nBuat atau Edit Master Project\n(Kode, Jadwal, Timezone, Hari Libur)\n+ Opsional pilih siteManagerId (Role SITE_MANAGER)"]
    A1 --> A2["OWNER / ADMIN (D-02 sementara):\nBuat Area di Project &\nPlot 1 Penanggung Jawab Aktif per Area\n(Role SUPERVISOR atau SITE_MANAGER, K-01)"]
    A2 --> A3{"Perlu ganti Site Manager\natau ganti Penanggung Jawab Area?"}
    A3 -- "Ganti Site Manager Project" --> A4["Update Project.siteManagerId (K-03)\nSM baru otomatis memantau seluruh\nlaporan & area pada project tersebut"]
    A3 -- "Ganti Penanggung Jawab Area" --> A5["Buat AreaAssignment baru (BR-10):\nTutup endDate lama H-1, buka startDate baru\nLaporan historis tetap atas nama pengirim lama"]
    A3 -- "Selesai Setup" --> A6["Project Siap Operasional:\n- 1 Project -> 0..1 Site Manager\n- 1 Area -> 1 Penanggung Jawab Aktif (SUP / SM)"]
    A4 --> A6
    A5 --> A6
    A6 --> A7(["Selesai"])
```

### 3.2 Alur Pelaporan Harian (`SUPERVISOR` & `SITE_MANAGER` → `SITE_MANAGER`, CC `OWNER`)

```mermaid
flowchart TD
    R0(["Mulai: Hari Kerja Proyek"]) --> R1["SUPERVISOR atau SITE_MANAGER (Mobile-First):\nBuka tab Laporan -> Tugas Saya\nCek area assigned & status progressive lock"]
    R1 --> R2{"Ada tanggal kerja\nsebelumnya belum terisi?\n(BR-20)"}
    R2 -- "Ya" --> R3{"Sudah dibuka kunci manual\nsetelah > 3 hari? (BR-22)"}
    R3 -- "Belum" --> R4["Hari ini terkunci;\nWajib isi tanggal tertunggak terlama dulu"]
    R3 -- "Sudah dibuka\n(OWNER / ADMIN)" --> R4B["Isi berurutan sampai\nunlockedThroughDate"]
    R2 -- "Tidak" --> R5["Pilih tanggal hari ini &\ntipe WORK atau NO_WORK"]
    R4 --> R5
    R4B --> R5

    R5 --> R6["Buat Upload Session &\nUnggah 1-10 Foto terkompresi\n(Baca EXIF -> Direct PUT Storage)"]
    R6 --> R7["Lengkapi form & tekan Kirim Laporan"]
    R7 --> R8["BACKEND (Transaksi Atomik):\n1. Validasi scope area, masa tugas, & upload session\n2. Generate nomor LH/PROJ/AREA/TGL (BR-13)\n3. Hitung isLate vs cutoff 17:00 zona project (BR-18)\n4. Isi paraf otomatis: user.name + user.jobTitle\n   (Supervisor atau Site Manager, BR-26)\n5. Set status SUBMITTED (+ archivedAt jika lampau)"]

    R8 --> R9["SITE_MANAGER Project (Mobile-First):\nLaporan tim otomatis tampil di\ntab Laporan -> Laporan Tim\n(Tanpa penerusan manual ke Owner)"]
    R8 --> R10["OWNER (Office — CC / Read-All):\nLangsung memantau semua laporan\n(baik dari Supervisor maupun Site Manager)\nsecara real-time lintas semua project"]
    R8 --> R11["ADMIN (Office):\nMemantau kelengkapan harian &\nExport PDF saat semua area lengkap (BR-30)"]

    R10 --> R12{"Perlu revisi setelah\nSUBMITTED? (BR-24)"}
    R12 -- "Ya (Hanya OWNER)" --> R13["OWNER revisi laporan:\nSimpan snapshot JSON lama & tandai Direvisi"]
    R12 -- "Tidak" --> R14["Otomatis masuk Arsip Harian\nsetelah tanggal bisnis lewat (BR-25)"]
    R13 --> R14
    R9 --> R15(["Selesai Siklus Harian"])
    R11 --> R15
    R14 --> R15
```

### 3.3 Alur Dokumen Proyek (`Drawing`, `Comms In`, `Comms Out`, `Document Out`)

```mermaid
flowchart TD
    C0(["User Membuka Project\n/projects/[projectId]"]) --> C1{"Pilih Modul Project"}

    C1 -- "Drawing\n(/projects/[id]/drawings)" --> DR0{"Role User?"}
    DR0 -- "OWNER" --> DR1["Lihat Galeri Drawing (tanpa In/Out)\nUnggah Gambar Desain (JPG/PNG/WebP <= 4MB)\natau Arsipkan Drawing"]
    DR0 -- "ADMIN / SITE_MANAGER /\nSUPERVISOR" --> DR2["Lihat & Pratinjau Galeri Drawing\n(Read-Only sesuai scope project)"]

    C1 -- "Comms In\n(/projects/[id]/comms/in)" --> CI0["Daftar Comms Masuk (direction = INBOUND)\nTampilkan badge pencatat (Nama & Role)"]
    C1 -- "Comms Out\n(/projects/[id]/comms/out)" --> CO0["Daftar Comms Keluar (direction = OUTBOUND)\nTampilkan badge pencatat (Nama & Role)"]

    CI0 --> CM1{"Project aktif\n(bukan Archive)?"}
    CO0 --> CM1
    CM1 -- "Tidak" --> CM_RO["Mode Baca Saja (BR-12, BR-39)"]
    CM1 -- "Ya" --> CM2{"Aksi User\n(COMMS_ALLOWED_ROLES)"}
    CM2 -- "Tambah Catatan" --> CM3["Isi tanggal, subjek, catatan &\nopsional upload lampiran (PDF/Word/Excel <= 5MB)\nvia /uploads/sign -> Simpan (createdById = actor)"]
    CM2 -- "Edit Catatan" --> CM4{"Cek Otorisasi Edit (D-05):\ncreatedById == actor.id\nATAU actor.role == OWNER?"}
    CM4 -- "Ya" --> CM5["Simpan perubahan &\ncatat updatedById = actor.id"]
    CM4 -- "Tidak" --> CM6["Tombol Edit disembunyikan &\nBackend tolak 403 FORBIDDEN"]

    C1 -- "Document Out\n(Quotation, BAST, Invoice)" --> DO0{"Role == OWNER?"}
    DO0 -- "Ya" --> DO1["Kelola penuh dokumen komersial project"]
    DO0 -- "Tidak" --> DO2["Disembunyikan & ditolak 403 FORBIDDEN"]
```

---

## 4. Agenda Konfirmasi Lanjutan untuk Mas Archi (Non-Blocking)

1. **Eksklusivitas `Comms In`/`Comms Out`**: Apakah akses `SUPERVISOR` tetap dibuka atau nantinya dibatasi khusus `OWNER`, `ADMIN`, dan `SITE_MANAGER`? *(Sudah dikontrol 1 konstanta `COMMS_ALLOWED_ROLES`.)*
2. **Wewenang Tambahan `SITE_MANAGER`**: Apakah `SITE_MANAGER` ke depannya perlu hak **Export PDF** atau **Buka Kunci tunggakan > 3 hari** (`BR-22`) untuk project yang ia pimpin?
3. **Batas Eksplisit `OWNER` vs `ADMIN`**: Fitur mana saja yang akhirnya dicabut dari `ADMIN` (plotting area/supervisor `BR-09`, assign `siteManagerId`, manajemen akun `SITE_MANAGER`, atau buka kunci `BR-22`)?
4. **Hapus Entri `Comms`**: Apakah fitur hapus entri `Comms In`/`Comms Out` khusus `OWNER` (yang saat ini ditahan) perlu diaktifkan pada iterasi berikutnya?
