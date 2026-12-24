# ArchiStudio — dokumentasi aplikasi existing secara E2E

Tanggal pemeriksaan: **21 Desember 2026**. Bahasa: Indonesia. Status: dokumentasi berdasarkan source aktual, bukan rancangan fitur baru.

Baseline source:

| Repository | Branch | Commit yang diperiksa |
| --- | --- | --- |
| `archistudio-be` | `develop` | `d4f81c4` — merge storage Drive dan penamaan file |
| `archistudio-fe` | `develop` | `1102615` — merge layar tunggu folder project |

Dokumen ini menyatukan penjelasan produk, fitur, alur pengguna, arsitektur, data, API, storage, keamanan, pengujian, dan operasional. Source BE dan FE dianalisis paralel, lalu temuan dicocokkan dengan route, service, schema, konfigurasi, dan tes. Instruksi/rencana dalam dokumen historis tidak dianggap sebagai fitur yang otomatis sudah tersedia.

**Cara membaca bukti:** “tersedia” berarti ada implementasi pada baseline source. “Lulus hari ini” berarti pemeriksaan lokal benar-benar dijalankan pada 21 Desember. Bukti rollout 18 Desember diberi tanggal tersendiri. Deployment, worker hosting, dan database operasional tidak diperiksa ulang pada audit dokumentasi ini.

## Daftar isi

1. [Ringkasan untuk pengguna dan pemilik](#1-ringkasan-untuk-pengguna-dan-pemilik)
2. [Role dan batas kewenangan](#2-role-dan-batas-kewenangan)
3. [Peta fitur aplikasi](#3-peta-fitur-aplikasi)
4. [Alur E2E yang benar-benar tersedia](#4-alur-e2e-yang-benar-benar-tersedia)
5. [Aturan bisnis dan batas penting](#5-aturan-bisnis-dan-batas-penting)
6. [Tech stack dan versi](#6-tech-stack-dan-versi)
7. [Arsitektur source dan komunikasi](#7-arsitektur-source-dan-komunikasi)
8. [Database dan integritas](#8-database-dan-integritas)
9. [Storage Drive, nama file, dan worker](#9-storage-drive-nama-file-dan-worker)
10. [Keamanan dan lifecycle sesi](#10-keamanan-dan-lifecycle-sesi)
11. [Frontend, draft, viewer, dan cache](#11-frontend-draft-viewer-dan-cache)
12. [API dan kontrak respons](#12-api-dan-kontrak-respons)
13. [Konfigurasi dan cara menjalankan](#13-konfigurasi-dan-cara-menjalankan)
14. [Pengujian dan bukti verifikasi](#14-pengujian-dan-bukti-verifikasi)
15. [Operasional, kegagalan, dan troubleshooting](#15-operasional-kegagalan-dan-troubleshooting)
16. [Hal yang belum tersedia dan catatan dokumentasi lama](#16-hal-yang-belum-tersedia-dan-catatan-dokumentasi-lama)
17. [Rujukan source utama](#17-rujukan-source-utama)
18. [Lampiran A — inventaris endpoint](#lampiran-a--inventaris-endpoint)
19. [Lampiran B — inventaris halaman](#lampiran-b--inventaris-halaman)
20. [Lampiran C — model dan enum database](#lampiran-c--model-dan-enum-database)

## 1. Ringkasan untuk pengguna dan pemilik

ArchiStudio adalah aplikasi web internal untuk mengelola pelaksanaan dan dokumentasi proyek konstruksi. Data yang biasanya tersebar di percakapan dan folder pribadi disusun menjadi project, area, penugasan, laporan, pengeluaran, pembayaran, gambar kerja, dan dokumen.

Empat peran aktif adalah **Owner, Admin, Site Manager, dan Supervisor**. Owner/Admin bekerja di Office; Supervisor dan Site Manager memakai workspace Fields yang mengutamakan layar ponsel. Aplikasi tetap berupa web, bukan aplikasi native Android/iOS.

Gambaran penggunaan:

1. Owner/Admin menyiapkan project dan menunggu seluruh folder Drive siap.
2. Area dibuat, Supervisor ditugaskan, dan Site Manager ditetapkan sesuai kebutuhan.
3. Supervisor mengirim laporan harian beserta foto dan mencatat pengeluaran dengan bukti.
4. Site Manager mengirim laporan mingguan/mendesak serta memantau laporan dan pengeluaran dalam lingkup penugasannya.
5. Office memantau keterlambatan, membaca laporan, meninjau pengeluaran, dan menghasilkan PDF/CSV/XLSX sesuai modul.
6. Owner menangani pembayaran eksternal Agent/Freelance serta dokumen keluar tertentu.

Tiga komponen operasional utama ialah **frontend**, **backend API**, dan **worker storage**. PostgreSQL menyimpan data bisnis dan registry file; Google Drive menyimpan file privat. Menjalankan API saja tidak otomatis menjalankan worker folder.

## 2. Role dan batas kewenangan

| Kemampuan | Owner | Admin | Site Manager | Supervisor |
| --- | --- | --- | --- | --- |
| Masuk Office | Ya | Ya | Tidak | Tidak |
| Membuat/mengedit project aktif | Ya | Ya | Tidak | Tidak |
| Menyelesaikan/membuka kembali project | Ya | Tidak | Tidak | Tidak |
| Mengelola area dan penugasan | Ya | Ya | Tidak | Tidak |
| Mengelola akun | Sesuai guard akun | Hanya akun Supervisor untuk mutasi | Tidak | Tidak |
| Mengirim laporan harian SPV | Tidak melalui alur SPV | Tidak melalui alur SPV | Tidak | Area/tanggal berwenang |
| Mengirim laporan SM | Tidak melalui alur SM | Tidak melalui alur SM | Weekly/Urgent sesuai aturan | Tidak |
| Membaca laporan lintas project Office | Ya | Ya | Hanya lingkup penugasan | Laporan milik sendiri sesuai scope |
| Mencatat expense lapangan | Tidak melalui alur SPV | Tidak melalui alur SPV | Memantau scope | Ya, sesuai konteks penugasan |
| Membaca expense | Office | Office | Scope area/tanggal | Data sendiri |
| HR Agent/Freelance | Ya | Tidak | Tidak | Tidak |
| Mengunggah/mengarsipkan drawing | Ya | Tidak | Tidak | Tidak |
| Membaca drawing aktif | Ya | Ya | Scope project | Scope project |
| Document Out | Ya | Tidak | Tidak | Tidak |
| Membuat comms | Ya | Ya | Baca sesuai scope | Baca sesuai scope |
| Maintenance cleanup upload | Ya | Tidak | Tidak | Tidak |

Matriks ini ringkasan, bukan pengganti guard per endpoint. Backend memeriksa role sekaligus kepemilikan/scope dan tanggal penugasan. Menyembunyikan tombol pada frontend bukan pengamanan akhir.

Admin hanya boleh membuat, mengubah, dan mereset password akun Supervisor; jangan menyamakannya dengan pengelola semua akun selain Owner. Owner juga memiliki pembatasan: peran akun Owner tidak dapat diubah, dan pengguna tidak bisa mengganti peran dirinya sendiri melalui alur update tersebut. Pengguna tidak boleh menonaktifkan akun sendiri. Reset password dan perubahan status akun mencabut sesi target.

Sumber: [`user.service.ts`](../src/workspaces/office/members/user.service.ts), [`office.router.ts`](../src/workspaces/office/office.router.ts), dan kebijakan FE `src/workspaces/office/policies/office-access.policy.ts`.

## 3. Peta fitur aplikasi

### 3.1 Office — Owner dan Admin

| Modul | Fitur yang tersedia | Hasil utama |
| --- | --- | --- |
| Dashboard | Status area, keterlambatan, ringkasan project/operasional, filter dan akses ekspor | Pemantauan pekerjaan dan kelengkapan laporan |
| Project | Daftar/filter/sort/paginasi, create/edit, status bisnis, tanggal, zona waktu, libur rutin | Master project dan detail project |
| Penyiapan folder | Status PREPARING/READY/ATTENTION, progres tujuh folder, cek ulang | Detail utama dibuka setelah folder siap |
| Area | Create/edit, Supervisor awal, pergantian SPV, histori penugasan, penugasan SM | Pembagian kerja berdasarkan area/tanggal |
| Anggota | Daftar/filter/ringkasan, create/edit, aktif/nonaktif, reset password | Akun internal dengan batas role |
| Laporan harian | Daftar/detail/arsip laporan, filter, foto, preview/download PDF | Dokumentasi laporan SPV |
| Laporan SM | Daftar/detail/filter laporan rutin/mendesak dan lampirannya | Dokumentasi laporan Site Manager |
| Keuangan lapangan | Daftar expense, ringkasan periode/kategori, bukti, CSV/XLSX | Rekap pengeluaran SPV |
| HR Agent | Penerima eksternal, kontrak, cicilan, saldo, bukti, void beralasan, catatan Owner | Administrasi pembayaran Agent |
| HR Freelance | Pola kontrak/cicilan serupa melalui PayeeType Freelance | Administrasi pembayaran Freelance |
| Drawing | Galeri/preview, upload dan arsip oleh Owner | Gambar kerja per project |
| Document Out | Quotation, BAST, Invoice; attach/lihat/hapus oleh Owner | Dokumen keluar project |
| Comms | Komunikasi masuk/keluar, tanggal, subjek, catatan, lampiran | Rekam komunikasi project |
| Export laporan | PDF individual/harian/bulanan/rentang, summary kelengkapan | Dokumen yang dapat diunduh |

API pembayaran lama `/office/payments` masih dimount untuk kompatibilitas. Model record `UNPAID/PAID` di sana berbeda dari kontrak/cicilan HR modern. Keberadaannya tidak berarti ada dua menu Office yang identik.

### 3.2 Supervisor — Fields

Navigasi bawah: **Beranda, Laporan, Riwayat, Project, Biaya**. Tersedia juga akun dan bantuan.

- Melihat konteks area, status kerja, dan kewajiban laporan yang belum dibuat.
- Mengisi laporan **WORK** atau **NO_WORK**, mengunggah foto, mengisi caption, lalu submit.
- Membaca riwayat dan detail laporan sendiri.
- Melihat project/area yang menjadi lingkup penugasan, drawing, dan comms yang diizinkan.
- Membuat expense dengan tanggal, kategori, nominal, keterangan, dan beberapa foto bukti.
- Memantau daftar/detail expense sendiri dan ringkasan yang tersedia.

### 3.3 Site Manager — Fields

Navigasi bawah: **Beranda, Laporan, Laporan SPV, Keuangan**. Halaman project, riwayat, akun, dan bantuan juga tersedia melalui alur workspace.

- Melihat konteks project/area penugasan dan kewajiban laporan mingguan.
- Menulis laporan **WEEKLY** atau **URGENT**, menggunakan blok isi dan foto.
- Membaca riwayat/detail laporan SM sendiri.
- Membaca laporan SPV dan PDF dalam lingkup yang diizinkan.
- Memantau expense per area/project/minggu/kategori, bukti, sort, dan ekspor XLSX.
- Membaca drawing dan comms pada project yang menjadi lingkupnya.

## 4. Alur E2E yang benar-benar tersedia

### 4.1 Login sampai workspace

```mermaid
sequenceDiagram
  participant U as Browser
  participant F as Frontend
  participant A as API
  participant DB as PostgreSQL
  U->>F: Buka aplikasi / login
  F->>A: GET auth/me atau GET auth/csrf
  F->>A: POST auth/login + CSRF
  A->>DB: Periksa akun dan buat sesi refresh
  A-->>F: Cookie sesi + profil
  F-->>U: Office / Supervisor / Site Manager
  F->>A: Request berikutnya dengan cookie
  Note over F,A: Access kedaluwarsa: refresh terkoordinasi, replay terbatas
```

Login menerima username/no HP dan password. Browser menyimpan cookie sesi, sedangkan state frontend menyimpan profil. Token autentikasi tidak disimpan di localStorage. Reload memulihkan profil dari server; logout membersihkan state privat dan mencabut sesi terkait.

### 4.2 Membuat project sampai seluruh folder siap

```mermaid
sequenceDiagram
  participant O as Owner/Admin FE
  participant A as Project API
  participant DB as PostgreSQL
  participant W as Worker storage
  participant D as Drive privat
  O->>A: POST office/projects
  A->>DB: Transaksi Project + PROJECT_SYNC
  A-->>O: 201, project tersimpan
  O->>O: Buka detail dengan layar penyiapan
  W->>DB: Klaim job
  W->>D: Buat/verifikasi folder project
  loop Enam subfolder, berurutan
    W->>D: Buat/verifikasi subfolder
    W->>DB: Catat READY
  end
  loop Selama PREPARING, interval 2 detik
    O->>A: GET projects/:id/storage-status
    A->>DB: Baca status, tanpa Drive I/O
    A-->>O: readyCount / totalCount
  end
  O->>O: 7/7 READY, tampilkan detail kerja
```

Project create tidak menahan satu request HTTP sampai Google Drive selesai. Yang menunggu ialah layar pengguna. Semua folder dibuat sejak awal; upload pertama tidak menjadi pemicu pembuatan folder.

Refresh/membuka ulang detail memakai project yang sama. Tombol **Cek lagi** hanya membaca status, bukan membuat project atau mengantrekan ulang secara tersembunyi. ATTENTION meminta pemeriksaan pengelola; gangguan GET status memberi retry pemeriksaan.

Gate ini berada pada **detail utama project**, bukan pengunci global seluruh subroute. Backend tetap menjadi penjaga akses dan kesiapan upload.

Benchmark langsung **18 Desember**: tiga project, total teramati **19,769 / 18,563 / 18,591 detik**, seluruhnya tanpa retry. Ini pengukuran service/DB/worker/Drive, bukan waktu browser atau jaminan durasi. [Bukti dan batas benchmark](UJI-WAKTU-DAN-FE-TUNGGU-FOLDER-2026-12-18.md).

### 4.3 Area dan penugasan

1. Owner/Admin memilih project yang dapat diubah.
2. Area dibuat dengan code unik dalam project dan Supervisor aktif awal.
3. Backend menolak Supervisor yang sudah memegang area aktif pada tanggal yang diperiksa.
4. Jika diganti, histori assignment sebelumnya ditutup pada H−1 tanggal efektif assignment baru.
5. Penugasan Site Manager dicatat terpisah; akun harus aktif dan memiliki role yang benar.
6. Scope laporan/file/expense kemudian mengikuti project, area, aktor, dan tanggal yang relevan.

**Supervisor hanya boleh memegang satu area aktif menurut guard source saat ini.** Nama branch/dokumen lama tentang multi-area tidak membatalkan aturan aktual ini. Site Manager tidak memiliki pemeriksaan global satu area yang sama seperti SPV.

### 4.4 Laporan harian Supervisor

1. FE mengambil kewajiban dan konteks area/tanggal dari BE.
2. User mengisi jenis laporan, isi yang diwajibkan, dan foto.
3. Sesi laporan mengikat aktor, area, dan tanggal laporan.
4. Foto dipersiapkan dan diunggah; seluruh receipt file harus tersedia sebelum submit.
5. BE memeriksa histori penugasan, jadwal project, tanggal bukan masa depan, dan kewajiban tertua.
6. BE mengklaim finalisasi, memvalidasi file READY milik aktor dengan target yang benar, lalu menyimpan laporan dan kaitan foto secara transaksional.
7. FE menampilkan hasil pengiriman dan menghapus draft yang selesai sesuai lifecycle.

Laporan menyimpan nomor seperti `LH/KODEPROJECT/KODEAREA/YYYYMMDD`, snapshot identitas/jabatan penanda tangan, tanggal laporan, waktu submit, label terlambat, foto, caption, serta metadata waktu foto bila tersedia. Snapshot penanda tangan bukan integrasi sertifikat tanda tangan elektronik.

Laporan tersimpan berstatus **SUBMITTED**. Draft FE bukan row laporan berstatus DRAFT. Submit ulang yang dikenali sebagai laporan sudah terkirim milik aktor yang sama dapat mengembalikan hasil yang sudah ada; bukan bebas membuat duplikat baru.

### 4.5 Laporan Site Manager

**Weekly:** FE mengambil context dari server, memilih/menerima minggu dan area yang diizinkan, mengisi blok laporan dan foto, menggunakan identitas submission stabil, lalu submit. Server memeriksa minggu, penugasan, jadwal, dan konflik weekly yang sudah ada.

**Urgent:** memakai tanggal kejadian; memerlukan penugasan aktif kini dan cakupan tanggal kejadian, serta project belum SELESAI. Tanggal masa depan ditolak.

Weekly historis memiliki aturan tersendiri: project yang kini selesai tidak otomatis menolak semua laporan historis jika tanggal target masih memenuhi rentang dan `completedAt`. Karena itu aturan urgent dan weekly tidak boleh disatukan menjadi satu larangan generik.

Jika respons submit tidak pasti, FE mempertahankan identitas submission untuk rekonsiliasi. Cancel dapat menghasilkan `cleanupPending` karena pembersihan file tidak selalu selesai dalam satu request.

### 4.6 Pengeluaran lapangan

1. Supervisor mengisi tanggal, kategori, nominal, keterangan, dan 1–10 bukti.
2. Konteks project/area diturunkan dan diverifikasi BE dari penugasan/tanggal; label FE bukan sumber kebenaran.
3. FE mempertahankan ID expense untuk retry selama konteksnya sama dan menggunakan receipt foto yang sudah sukses.
4. Upload batch memakai dua worker; urutan bukti dipertahankan.
5. Expense baru disimpan setelah seluruh bukti berhasil diunggah dan layak dilampirkan.
6. Supervisor melihat data sendiri, SM membaca scope penugasan, Office membaca rekap lintas scope sesuai izin.
7. Rekap dapat diekspor lewat format yang disediakan masing-masing surface.

Nominal integer positif disimpan sebagai BigInt dan dipresentasikan sebagai string pada DTO. Jangan mengubahnya menjadi float hanya untuk perhitungan tampilan.

### 4.7 Pembayaran Agent/Freelance

Penerima pembayaran eksternal berbeda dari akun login internal. Owner menyiapkan penerima/kontrak, mencatat cicilan dengan bukti, melihat saldo, dan bila perlu membatalkan transaksi dengan alasan. Model kontrak digunakan untuk Agent maupun Freelance melalui tipe penerima.

Pencatatan cicilan memakai idempotency key dan request hash serta transaksi/row lock. Total cicilan aktif tidak boleh melebihi nilai kontrak; status UNPAID/PARTIALLY_PAID/PAID dihitung dari transaksi, bukan input bebas. File bukti harus READY, milik aktor, purpose PAYMENT_PROOF, dan target penerima yang sesuai. Pembatalan mempertahankan histori dan memperbarui perhitungan saldo; bukan menghapus semua jejak transaksi.

Catatan Owner memiliki scope `ownerId`: dua akun Owner tidak otomatis berbagi catatan pribadi. API pembayaran legacy tetap dibedakan dari alur kontrak modern ini.

### 4.8 Dokumen, comms, dan ekspor

- Drawing adalah lampiran project; Owner mengunggah/mengarsipkan, pembaca lain mengikuti scope. Arsip drawing berbeda dari archive project yang sudah dihapus.
- Document Out mendukung QUOTATION, BAST, dan INVOICE untuk Owner. Hapus dokumen melepas relasi dan mencoba cleanup file; kegagalan Drive dapat ditunda.
- Comms menyimpan arah masuk/keluar, tanggal, subjek, catatan, dan lampiran opsional. Admin hanya mengedit catatan buatannya sendiri; Owner dapat mengedit catatan lain sesuai aturan service.
- PDF laporan dibangun pada BE dengan pdfmake, bukan mencetak halaman FE melalui Chromium.
- PDF harian gabungan memerlukan seluruh area wajib pada tanggal itu sudah submit. Area yang belum lengkap dijelaskan melalui error domain.
- PDF individual, harian, bulanan, daily-range, dan summary memiliki endpoint terpisah. CSV/XLSX dipakai modul keuangan sesuai izin.

## 5. Aturan bisnis dan batas penting

| Pokok | Aturan aktual |
| --- | --- |
| Status project | PERSIAPAN, BERJALAN, SELESAI |
| Tanggal project | `endDate >= startDate`; tidak ada larangan umum `startDate` lampau pada create |
| Selesai/reopen | Owner saja; reopen project selesai harus perubahan status dahulu, tidak dicampur edit field lain |
| Project selesai | Umumnya baca-saja untuk mutasi terkait; perhatikan pengecualian weekly SM historis |
| Jadwal dan waktu | Helper bisnis memakai Asia/Jakarta; field timezone project ada tetapi tidak berarti setiap cutoff otomatis memakai zona project |
| Urutan laporan SPV | Kewajiban tertua yang belum dipenuhi didahulukan |
| Late SPV | Cutoff 17.00 WIB; keterlambatan memberi label, bukan menutup hak kirim |
| WORK | Progress, kendala, rencana besok, cuaca, jumlah pekerja nonnegatif dan 1–15 foto |
| NO_WORK | Alasan tidak bekerja dan 1–15 foto |
| Weekly SM | weekStart Senin; label periode Senin–Minggu; target penugasan/kewajiban Sabtu |
| Late weekly SM | Setelah Sabtu 18.00 WIB |
| Isi SM | 1–50 blok; maksimal 5.000 karakter/blok dan 50.000 total; ada teks yang tidak kosong |
| Foto SM | 1–20; ID dan posisi unik, posisi internal 0–19 |
| Bukti expense | 1–10 ID unik; bukti pertama konsisten dengan field utama kompatibilitas legacy |
| Tanggal expense | Tidak boleh setelah hari ini WIB; batas hari dihitung ulang pada request |
| Kategori expense | MEAL, TRANSPORT_FUEL, LODGING, MATERIAL_SUPPLIES, OTHER |
| PDF rentang harian | Maksimal tujuh hari inklusif |
| PDF monthly | Satu bulan kalender |
| Ekspor expense | Maksimal 5.000 baris untuk jalur Office CSV/XLSX dan SM XLSX |
| Periode expense | Daily satu tanggal; weekly Senin–Minggu; monthly satu bulan |
| Publikasi file | Melalui API terautentikasi; bukan URL publik Drive |

Detail validasi berada di schema Zod dan service masing-masing modul. Batas foto adalah batas domain; batas byte file ada pada bagian storage dan tidak boleh disamakan.

## 6. Tech stack dan versi

Versi berikut dibaca dari **package-lock.json**, bukan tebakan terhadap arti `latest` di manifest. Ini snapshot dependensi baseline, bukan rekomendasi upgrade.

### Backend

| Komponen | Versi terkunci | Fungsi |
| --- | --- | --- |
| Node.js | Runtime audit lokal v24.15.0 | Menjalankan API, worker, skrip, tes |
| npm | Runtime audit lokal 11.12.1 | Instalasi deterministik melalui lockfile |
| TypeScript | 5.9.3 | Strict typing; target ES2022, NodeNext |
| Express | 5.3.0 | HTTP API dan middleware |
| Prisma Client / CLI | 6.19.3 | ORM/schema/migrasi |
| Prisma adapter-pg | Manifest `^6.19.3` | Adapter driver PostgreSQL |
| pg | 8.23.1 | Koneksi dan bounded pool PostgreSQL |
| PostgreSQL | Versi server tidak diperiksa ulang | Data bisnis, queue, lease, rate bucket, trigger |
| Zod | 4.6.7 | Validasi request dan environment |
| jsonwebtoken | 9.0.3 | Access/refresh token |
| bcryptjs | 3.0.3 | Hash/verifikasi password |
| pdfmake | 0.3.14 | Render PDF tanpa browser headless |
| Sharp | 0.35.6 | Normalisasi gambar |
| heic-decode | Manifest `^2.1.0` | Decode HEIC di server |
| Winston / Morgan | Lihat lockfile | Log aplikasi dan HTTP |
| Helmet / CORS | Lihat lockfile | Header HTTP dan kebijakan origin |
| Vitest | 5.1.0 | Tes BE |
| tsx | 4.23.15 | Menjalankan TypeScript untuk development/skrip |

### Frontend

| Komponen | Versi terkunci | Fungsi |
| --- | --- | --- |
| Next.js | 16.4.6 | App Router, build, server FE, rewrite API |
| React / ReactDOM | 19.3.0 | UI |
| TypeScript | 5.9.3 | Strict typing |
| TanStack Query | 5.107.1 | Fetch, cache, mutation, invalidasi |
| Axios | 1.21.1 | HTTP client, cookie/CSRF/refresh |
| Zustand | 5.1.0 | Profil auth dan state client tertentu |
| Zod | 4.6.7 | Validasi form/kontrak |
| React Hook Form | 7.92.0 | State dan submit form |
| Tailwind CSS | 4.3.3 | Style dan token UI |
| Base UI | 1.9.0 | Primitive UI; komponen shadcn di source |
| Sonner / Lucide / Motion / Lottie | Lihat lockfile | Toast, ikon, animasi |
| browser-image-compression / Exifr | Lihat lockfile | Persiapan gambar dan EXIF |
| pdfjs-dist | Manifest `^6.5.438` | Viewer PDF canvas |
| Node test runner | Bawaan Node | Tes FE `.test.mts` |

Cache Components, Partial Prefetching, dan sebagian konfigurasi instant navigation aktif pada `next.config.ts`; flag konfigurasi tidak membuktikan deployment production sudah diuji. Tes FE menggunakan API Node modern seperti `registerHooks`; baseline audit memakai Node 24, sehingga label lama “Node 20+” belum cukup menjadi bukti seluruh skrip tes akan berjalan pada Node 20.

## 7. Arsitektur source dan komunikasi

```mermaid
flowchart LR
  B[Browser Office / Fields] --> F[Next.js frontend]
  F --> A[Express API /api/v1]
  A --> P[(PostgreSQL)]
  A --> D[Google Drive privat]
  W[Worker storage Node] --> P
  W --> D
  A --> R[pdfmake / normalisasi gambar]
```

Frontend dapat menggunakan URL API relatif `/api/v1` melalui rewrite Next ke backend, atau URL API eksplisit. Cookie, CORS, Origin, dan HTTPS harus sesuai topologi deployment yang dipilih.

```text
management-laporan/                 Workspace pengembangan; bukan satu repo Git aplikasi
├── be/                             Repo backend mandiri
│   ├── src/core/                   Config, HTTP, security, database, storage, time, PDF
│   ├── src/shared/                 Auth, file/upload, domain reusable lintas surface
│   ├── src/workspaces/office/      Controller/route/service Office
│   ├── src/workspaces/fields/      Surface Supervisor dan Site Manager
│   ├── src/app.ts                  Express app, export default
│   ├── src/server.ts               Listener API + shutdown
│   ├── src/storage-worker.ts       Entrypoint worker independen
│   ├── prisma/                     Schema, migrasi, seed
│   ├── scripts/                    Operator, audit, backfill, verifikasi
│   ├── tests/                      Vitest
│   └── docs/                       Kontrak BE dan dokumen E2E ini
├── fe/                             Repo frontend mandiri
│   ├── src/app/                    Route/layout App Router
│   ├── src/core/                   Auth, API client, query keys, types
│   ├── src/shared/                 UI/files/hooks/lib bersama
│   ├── src/workspaces/office/      Fitur dan shell Office
│   ├── src/workspaces/fields/      Fitur/shell SPV dan SM
│   └── docs/                       UI, arsitektur FE, integrasi
└── docs/                           Catatan workspace/histori di luar repo aplikasi
```

Pola BE dominan: **route → controller → service → repository**. Route memasang auth/RBAC; controller memvalidasi request dan membentuk response; service menjalankan aturan bisnis; repository mengakses Prisma/SQL. SQL terparameterisasi juga dipakai untuk query kewajiban, locking, lease, antrean, dan operasi yang memerlukan semantik PostgreSQL.

Pola FE dominan: **page → komponen → custom hook → API client**. Komponen tidak menjadi sumber keputusan otorisasi bisnis. Core tidak mengimpor shared; shared tidak mengimpor workspaces. Skrip `audit:boundaries` memeriksa batas import tersebut.

## 8. Database dan integritas

Schema Prisma memiliki **33 model dan 21 enum**, dengan **25 direktori migrasi**. Daftar lengkap tersedia pada Lampiran C. PostgreSQL menyimpan tanggal bisnis sebagai date pada field terkait dan instants bertimestamp untuk waktu kejadian; konversi kalender tidak boleh dilakukan sembarangan lewat timezone mesin pengguna.

```mermaid
erDiagram
  Project ||--o{ Area : memiliki
  Area ||--o{ AreaAssignment : histori_SPV
  Area ||--o{ SiteManagerAssignment : histori_SM
  User ||--o{ AreaAssignment : ditugaskan
  Area ||--o{ DailyReport : laporan_harian
  DailyReport ||--o{ ReportPhoto : foto
  Area ||--o{ SiteManagerReport : laporan_SM
  Area ||--o{ Expense : pengeluaran
  Expense ||--o{ ExpenseProof : bukti
  StoredFile ||--o| ExpenseProof : konten
  ExternalPayee ||--o{ AgentContract : kontrak
  AgentContract ||--o{ AgentPayment : cicilan
  Project ||--o{ DriveFolder : registry
  Project ||--o{ DriveStorageJob : provisioning
```

Diagram adalah hubungan utama, bukan ERD fisik lengkap semua kolom/foreign key. Model file lain menghubungkan StoredFile untuk foto laporan, drawing, dokumen, comms, dan bukti pembayaran.

Integritas yang penting:

- DailyReport unik per `(areaId, reportDate)`; code area unik per `(projectId, code)`.
- Foto SM unik per posisi dalam laporan; ExpenseProof unik per urutan dalam expense.
- StoredFile harus cocok purpose, target, qualifier bila ada, status, dan uploader sebelum dilampirkan.
- Trigger SQL menjaga agar hanya file READY yang terikat dan file yang sudah terikat tidak diturunkan statusnya/dihapus sembarangan.
- Guard attachment memperhitungkan kompatibilitas bukti expense pertama yang juga direferensikan oleh field legacy.
- Idempotency record, row lock, compare-and-set, dan transaksi digunakan untuk mencegah duplikasi/reservasi ganda pada jalur kritis.
- Lease operasional bukan status bisnis project; masa lease/token mencegah worker lama menyelesaikan pekerjaan milik klaim baru.

**Schema Prisma saja tidak mewakili semua aturan database.** Migrasi upload-integrity dan expense-proofs-integrity menambahkan fungsi/trigger yang tidak cukup direkonstruksi hanya dengan `db push`.

Koneksi memakai PrismaPg, pool yang dibatasi konfigurasi, dan statement timeout 10 detik. Production mengaktifkan verifikasi sertifikat SSL. Runtime API memakai DATABASE_URL; datasource migrasi memakai DIRECT_URL.

## 9. Storage Drive, nama file, dan worker

### 9.1 Struktur logis folder

```text
Root aplikasi privat/
├── Projects/
│   └── [KODE] Nama Project/
│       ├── 01-Laporan-Harian-SPV/
│       ├── 02-Laporan-Site-Manager/
│       ├── 03-Pengeluaran-Lapangan/
│       ├── 04-Drawings/
│       ├── 05-Dokumen-Keluar/
│       └── 06-Comms/
├── HR-Payments/
│   ├── Agent/
│   └── Freelance/
└── _Cache-PDF/
```

ID folder dan metadata dikelola registry DB. Folder tidak dicari ulang berdasarkan nama pada setiap upload. App/root/scope markers dan ID Drive yang direncanakan dipakai untuk rekonsiliasi. Duplicate managed folder membuat proses memerlukan pemeriksaan, bukan membuat pengganti tanpa kendali.

Registry: PLANNED → READY, atau BLOCKED. Job: PENDING/RUNNING/RETRY_WAIT/DONE/BLOCKED. Worker mengklaim job dengan `FOR UPDATE SKIP LOCKED`, lease 120 detik, token, dan requested/completed version. Satu percobaan memiliki budget 45 detik. Retry bertahap 5/30/120/600/1800 detik dengan jitter; gangguan permanen atau delapan attempt menjadi BLOCKED.

Worker idle memeriksa antrean setiap 5 detik. Folder READY dilewati pada retry; loop melanjutkan bagian yang belum selesai. `storage:drain` memproses paling banyak satu job, bukan service worker jangka panjang.

### 9.2 Upload file

```text
Browser → buat sesi API → kirim chunk API → Drive resumable privat
        → complete/validasi/normalisasi → StoredFile READY
        → transaksi bisnis melampirkan StoredFile
```

Browser tidak menerima URI resumable Drive. URI tersebut disimpan terenkripsi di server. Session aplikasi berlaku 24 jam; chunk maksimal 4 MiB. Non-final chunk memakai 4 MiB dan ketentuan kelipatan 256 KiB. Status mengonfirmasi offset dari Drive; penyimpanan offset memakai compare-and-set.

Create session memakai requestId untuk reuse permintaan identik. Complete yang sudah READY mengembalikan receipt tersimpan. Sebelum sesi project baru dibuat, BE memerlukan **seluruh tujuh folder** READY. Tidak ada lazy creation di upload atau fallback ke root aplikasi.

### 9.3 Batas tipe dan ukuran

| Purpose | Format yang diterima BE | Maksimum per file |
| --- | --- | ---: |
| REPORT_PHOTO | JPEG, PNG, HEIC, HEIF | 5 MiB |
| SITE_MANAGER_REPORT_PHOTO | JPEG, PNG, WebP | 5 MiB |
| EXPENSE_PROOF | JPEG, PNG | 5 MiB |
| PAYMENT_PROOF | JPEG, PNG | 2 MiB |
| DRAWING | JPEG, PNG, WebP | 4 MiB |
| PROJECT_DOCUMENT | PDF, DOC, DOCX, XLS, XLSX | 5 MiB |
| COMMS_ATTACHMENT | PDF, DOC, DOCX, XLS, XLSX | 5 MiB |

Format Office bukan otomatis dapat dirender semua di browser seperti PDF/gambar; preview/download mengikuti dukungan viewer. Validasi upload juga mencakup signature/metadata, bukan mengandalkan ekstensi file saja.

Normalisasi server memakai worker thread Sharp/heic-decode, deadline 15 detik dan batas input 25 juta pixel. HEIC mengambil frame pertama; multipage biasa ditolak. Target gambar normalisasi JPEG maksimal 1 MiB dengan penyusutan ukuran/kualitas; versi untuk PDF memiliki target lebih kecil. Persiapan browser merupakan proses berbeda dan tidak menggantikan pemeriksaan server.

### 9.4 Penamaan file

BE menyusun nama dari konteks bisnis yang diotorisasi: tanggal, kode project/area, jenis laporan, nomor foto, label dokumen/penerima, dan suffix pembeda enam hex. Karakter kontrol serta nama bermasalah untuk Windows disanitasi; helper nama manusiawi membatasi panjang total maksimal 160 karakter.

Contoh ilustratif, bukan data pengguna:

```text
21 Des 2026 - VLA26 - Area A - Laporan SPV - Foto 01 - A1B2C3.jpg
Bukti Bayar - Agent - Penerima - Unggah 21 Des 2026 - D4E5F6.jpg
```

Nama bukti bayar memakai tanggal **Unggah**, bukan menganggap tanggal upload sebagai tanggal transaksi pembayaran. Label mingguan SM memakai konteks minggu, sementara urgent memakai tanggal kejadian. Ekstensi mengikuti MIME hasil yang relevan.

### 9.5 Download, cache, dan cleanup

File diakses melalui `/files/:storedFileId/content` setelah auth/scope; thumbnail, ETag/304, dan respons unduhan menggunakan jalur ini. ID Drive tidak menjadi izin akses pengguna.

Cleanup mencoba file expired/orphan/DELETE_PENDING yang aman, dibatasi batch, budget waktu, dan lease per file. Kandidat yang sudah dicoba dikecualikan dalam invocation yang sama supaya satu kegagalan tidak membuat loop tanpa akhir. Kegagalan Drive dapat diselesaikan pada percobaan berikutnya.

`POST /uploads/maintenance/cleanup` hanya Owner. `/uploads/cleanup` memakai token server-to-server khusus. Keduanya **cleanup, bukan backup**. Tidak ada bukti scheduler hosting otomatis dari source yang diperiksa.

PDF artifact memiliki cache/lease dan folder khusus. Kegagalan persist cache setelah render PDF berhasil tidak selalu menggagalkan hasil PDF; ini tidak berarti semua kemungkinan kegagalan Drive/lease/cache diabaikan.

## 10. Keamanan dan lifecycle sesi

- Password di-hash dengan bcrypt; akun nonaktif/deleted ditolak.
- Access token default 15 menit, refresh default 30 hari, dapat diubah lewat konfigurasi.
- Middleware memverifikasi cookie JWT sekaligus sesi refresh aktif di DB dan profil/role terbaru; role tidak dipercaya hanya dari tampilan FE.
- Refresh dirotasi secara kondisional; logout mencabut sesi terkait. Perubahan sensitif akun dapat mencabut sesi sesuai repository.
- Cookie auth HttpOnly, SameSite lax, path `/`; production secure dan prefix `__Host-`.
- Request mutasi memerlukan Origin yang terdaftar dan signed double-submit CSRF melalui `X-CSRF-Token`; cleanup server-to-server memiliki middleware terpisah.
- FE menggunakan `withCredentials`, shared refresh promise, dan koordinasi antartab bila navigator locks tersedia; replay/CSRF retry dibatasi.
- Logout membersihkan draft/cache privat dan menyiarkan sinyal logout. localStorage untuk sinyal tidak sama dengan menyimpan token login.
- Express memakai Helmet, CORS allowlist+credentials, batas JSON 1 MB, logging, dan error envelope terpusat.
- CSP frontend adalah **Report-Only**, bukan bukti enforcement pemblokiran CSP penuh.

| Proteksi laju | Batas source |
| --- | --- |
| Login per IP | 120 / 15 menit |
| Login per identifier | 12 / 15 menit |
| Buat sesi upload | 80 / user / jam |
| Chunk upload | 600 / user / jam |
| PDF export pada route yang dipasang limiter | 30 / user / jam |

Rate bucket disimpan di DB untuk lintas instance; respons dapat mengirim Retry-After. Limiter concurrency chunk/complete berbeda: maksimal tiga aktif/user dan 16 total **per instance**, bukan batas global semua instance.

Dokumen ini menjelaskan mekanisme yang ada, bukan sertifikasi keamanan atau hasil penetration test baru.

## 11. Frontend, draft, viewer, dan cache

Office memakai sidebar responsif dan navigasi project. Fields mengutamakan ponsel, navigasi bawah, langkah pengisian, indikator upload, dan hasil submit. Komponen bersama menangani loading/error/empty/success; TanStack Query menangani cache server dan invalidasi setelah mutation.

### Draft dan jaringan tidak stabil

- SPV dan SM menyimpan isian/step/metadata/sesi/receipt pada **sessionStorage** dengan key yang mengikat user dan konteks laporan.
- Blob/File mentah tidak disimpan. Setelah reload, foto yang belum berhasil diunggah perlu dipilih kembali. Receipt file yang valid dapat digunakan ulang.
- Logout/ganti akun membersihkan data privat. Draft tidak boleh dipulihkan lintas akun.
- Ini bukan offline database lengkap, sinkronisasi offline penuh, atau upload yang pasti berlanjut setelah browser ditutup.
- FE membaca EXIF sebelum kompresi; gambar umum dipersiapkan dengan target 0,8 MB dan dimensi maksimum 1600. Persiapan memiliki deadline 30 detik dan hasil tidak boleh melebihi 5 MiB; batas purpose yang lebih kecil tetap berlaku. HEIC/HEIF dapat diteruskan ke server tanpa kompresi FE tersebut, sepanjang purpose BE mengizinkannya.
- Shared upload batch memakai dua worker, menjaga urutan hasil, dan mengulang bagian yang perlu. Progress byte belum berarti file READY; 100% baru setelah complete berhasil.
- Kegagalan chunk memicu rekonsiliasi offset dan retry terbatas; logout/cancel mengirim pembatalan melalui AbortSignal gabungan.

### Viewer dan cache

Gambar/PDF dilihat melalui Blob URL dari API terotorisasi. PDF memakai PDF.js canvas, pilihan halaman, fit/reset/zoom, dan download. Cache file in-memory berbagi hasil full/thumb serta menggabungkan request in-flight untuk menghindari duplikasi. Target kapasitasnya 120 entry/64 MiB; entry yang sedang dipakai dapat menunda eviction, sehingga angka ini bukan batas keras semua kondisi.

Object URL memiliki lifecycle/ref-count supaya file yang masih ditampilkan tidak tiba-tiba direvoke. Cache privat dibersihkan pada perubahan sesi.

## 12. API dan kontrak respons

Base path **`/api/v1`**. Inventaris route statis yang diperluas dari mount router menghasilkan **140 kombinasi method/path**, termasuk alias mount yang memang terdaftar. Daftar ini bukan 140 fitur unik dan tidak menggantikan validasi params/role/scope. Halaman FE berjumlah **50 file page.tsx**, termasuk entry/redirect.

| Namespace | Tanggung jawab |
| --- | --- |
| `/health` | Health API sederhana; bukan pemeriksaan mendalam seluruh dependensi |
| `/auth/*` | CSRF, login, refresh, logout, profil sesi |
| `/uploads/*` | Session/chunk/status/complete/cancel dan cleanup |
| `/files/*` | Konten file privat dan variant yang diizinkan |
| `/office/*` | Office project/area/anggota/laporan/finance/HR/export |
| `/fields/supervisor/*` | Alur SPV dengan role dan scope |
| `/fields/site-manager/*` | Alur SM dan pembacaan data scope |

Sukses JSON:

```json
{"success":true,"message":"...","data":{}}
```

Daftar berpaginasi memakai array `data` dan `meta`; beberapa respons menambah summary/statusCounts. Error:

```json
{"success":false,"error":{"code":"VALIDATION_ERROR","message":"...","fields":{"field":["..."]}}}
```

`fields` opsional. File/PDF/CSV/XLSX mengembalikan konten biner, bukan selalu envelope JSON. Error umum meliputi authentication/forbidden, not found, validation, conflict, project selesai, file belum valid, storage unavailable, rate limit, serta kode khusus domain laporan/pembayaran.

Kesiapan storage mengirim `state`, `readyCount`, `totalCount=7`, `startedAt`, `retrying`, `takingLonger`, dan `projectName`. Endpoint ini DB-only, tidak mengekspos ID Drive. READY memerlukan tujuh scope tepat; BLOCKED atau job tidak konsisten menghasilkan ATTENTION sesuai service.

## 13. Konfigurasi dan cara menjalankan

### 13.1 Environment

Nama variabel saja dicatat; tidak ada nilai token, password, atau koneksi operasional disalin ke dokumen ini.

| Kelompok | Variabel |
| --- | --- |
| Runtime BE | NODE_ENV, PORT, TRUST_PROXY, CORS_ORIGIN |
| Database | DATABASE_URL, DIRECT_URL, PG_POOL_MAX, PG_POOL_IDLE_TIMEOUT_MS, PG_POOL_CONNECTION_TIMEOUT_MS |
| Auth | JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, JWT_ACCESS_EXPIRES_IN, JWT_REFRESH_EXPIRES_DAYS |
| Google Drive | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GOOGLE_DRIVE_FOLDER_ID |
| Upload operasional | FILE_SESSION_ENCRYPTION_KEY, UPLOAD_CLEANUP_TOKEN |
| Frontend | NEXT_PUBLIC_API_URL, API_PROXY_TARGET, ANALYZE, NODE_ENV |

Production menolak secret JWT default/terlalu pendek, mensyaratkan access/refresh berbeda dan koneksi DB eksplisit. Variabel Drive optional pada parser environment; lolos parse belum berarti storage siap digunakan. `NEXT_PUBLIC_*` adalah konfigurasi yang dapat terlihat client; secret backend tidak ditempatkan di sana.

### 13.2 Development

Jalankan pada terminal terpisah, dari folder masing-masing:

```powershell
# Terminal API, direktori be
npm run dev

# Terminal worker, direktori be
npm run storage:worker

# Terminal frontend, direktori fe
npm run dev
```

Default API lokal port 4000, frontend mengikuti default Next port 3000 bila tidak diubah/dipakai proses lain. Health sederhana: `/api/v1/health` pada API. Instalasi baru mengikuti lockfile dengan `npm ci` pada masing-masing repo setelah environment disiapkan.

### 13.3 Build dan production runner

```powershell
# be
npm run build
npm start
# Proses terpisah pada host yang mendukung worker persisten
npm run storage:worker:start

# fe
npm run build
npm start
```

Backend app memiliki default export yang mendukung integrasi adapter/serverless, tetapi worker berupa proses jangka panjang. Jangan menempatkan worker persisten pada request lifecycle serverless lalu menganggap antrean pasti diproses. Bila API memakai host serverless, sediakan host/process worker yang sesuai.

`npm run build` tidak otomatis mengaktifkan worker, menjalankan migrasi, membuat root Drive, atau memindahkan file lama. Prisma generate/migrate dan seed adalah langkah operasional terpisah dengan target yang harus diperiksa.

### 13.4 Database dan skrip operator

| Perintah BE | Fungsi dan batas |
| --- | --- |
| `prisma:generate` | Generate client Prisma lokal |
| `prisma:migrate` | `prisma migrate deploy`; mengubah database target |
| `prisma:migrate:dev` | Workflow migrasi development, bukan upgrade production biasa |
| `prisma:seed` | Entrypoint seed; lihat preview/apply/reset pada runbook aktual |
| `drive:setup-folder` | Setup root Drive; dapat menulis Drive |
| `drive:folders` | Dry-run/status/enqueue/recheck sesuai flag CLI |
| `drive:migrate-folders` | Preview/apply pemindahan file historis; memerlukan guard target/journal |
| `drive:rename-files` | Preview/apply penamaan file historis dengan journal |
| `drive:verify-folders` | Verifikasi metadata folder/file; memerlukan akses jaringan/credential |
| `storage:worker` | Runner worker development persisten |
| `storage:drain` | Maksimal satu job pada satu invocation |
| `storage:worker:start` | Runner worker dari hasil build |
| `test:storage-concurrency` | Database fixture lokal terisolasi dengan guard; bukan DB operasional |
| `test:sm-e2e` | Skrip verifikasi SM; tinjau prasyarat dan efek sebelum menjalankan |

Script audit/move/rename/benchmark tidak boleh dianggap read-only hanya karena namanya “audit”. Misalnya benchmark folder membuat project/folder fixture sebelum cleanup; verifikasi concurrency membuat database fixture sendiri. Baca implementasi dan runbook, jangan menjalankan seluruh scripts sebagai satu paket tes biasa.

## 14. Pengujian dan bukti verifikasi

### Dijalankan ulang pada 21 Desember 2026

| Pemeriksaan | Hasil |
| --- | --- |
| BE `npm test` | **435 tes, 87 file lulus** |
| FE `npm test` | **204 tes, 53 suite lulus** |
| Total tes | **639 lulus**, bukan 639 skenario browser E2E |
| Inspeksi route/schema/lockfile | Dilakukan untuk inventaris dan versi |

Tes FE mengeluarkan warning module-type Node pada sebagian modul; suite tetap lulus. Tidak ada perubahan package type hanya untuk menghilangkan warning pada audit dokumentasi ini.

### Bukti historis 18 Desember, tidak diulang hari ini

- Typecheck, lint perubahan, boundaries, build BE/FE pada revisi storage tercatat lulus.
- Migrasi folder/job disetujui dan diterapkan setelah target/pending migration diperiksa.
- Rollout mencatat 33 folder READY untuk empat project dan global folders; 115 file dipindahkan dan 115 di-rename.
- Verifikasi Drive sesudah rollout dan benchmark mencatat tidak ada issue; empat sampel download pernah diverifikasi.
- Tiga benchmark folder sekitar 18,56–19,77 detik; fixture kemudian dibersihkan dan folder uji dipindahkan ke Trash.

Rujukan: [laporan eksekusi](EKSEKUSI-FOLDER-DRIVE-DAN-PENAMAAN-FILE-2026-12-18.md) dan [uji waktu/FE](UJI-WAKTU-DAN-FE-TUNGGU-FOLDER-2026-12-18.md). Angka data tersebut bukan snapshot DB tanggal 21 Desember.

### Belum diverifikasi ulang dalam pekerjaan dokumentasi

Hosting/health production, commit yang benar-benar dideploy, worker hosting, status migrasi database operasional, ACL Drive aktual, browser UAT seluruh role, penyedia backup, restoration drill, dependency vulnerability scan, load test, dan audit keamanan eksternal.

Command `audit:deps`, `audit:osv`, `audit:secrets`, `audit:semgrep`, `audit:knip`, coverage, load, Lighthouse, dan bundle analysis tersedia pada manifest sesuai repo. Keberadaan command tidak berarti hasilnya lulus atau alat eksternal sudah terpasang.

## 15. Operasional, kegagalan, dan troubleshooting

| Gejala | Pemeriksaan pertama | Hal yang tidak boleh disimpulkan |
| --- | --- | --- |
| Project tertahan PREPARING | Proses worker, job DB, error retry, akses DB/Drive | Menambah polling FE tidak menyalakan worker |
| ATTENTION pada folder | Registry BLOCKED, job BLOCKED/hilang/DONE tidak lengkap, root namespace | Jangan membuat folder pengganti sembarang |
| Upload ditolak saat project baru | Status tujuh folder, role/scope, project selesai | Bukan alasan fallback ke root |
| Upload macet/offset berbeda | GET session status dan rekonsiliasi offset, expiry | Jangan mengulang semua file tanpa request identity |
| Foto hilang dari draft setelah reload | Apakah file belum punya receipt READY | Draft metadata bukan backup Blob |
| Submit laporan SPV ditolak | Kewajiban tertua, assignment tanggal itu, jadwal dan sesi/foto | Bukan selalu masalah jaringan |
| Weekly SM ditolak | weekStart Senin, target Sabtu, assignment dan duplikat | Jangan memakai aturan cutoff SPV |
| PDF harian belum dapat dibuat | Seluruh area wajib pada tanggal itu sudah submit | Preview UI bukan bukti kelengkapan laporan |
| Sesi logout/tidak pulih | Cookie, origin/CSRF, akun aktif, refresh session, konfigurasi HTTPS/proxy | Jangan memulihkan bearer token legacy |
| File belum terhapus dari Drive | DELETE_PENDING, referensi bisnis, lease, log cleanup | Kegagalan delete tidak selalu membatalkan transaksi domain |
| Build FE gagal mengambil font | Akses Google Fonts/proxy pada lingkungan build | Tidak otomatis berarti kode fitur gagal dikompilasi |

Sebelum rilis pada lingkungan baru: cocokkan FE+BE baseline, target DB dan migrasi, root/OAuth Drive, proses worker, topologi cookie/Origin, lalu smoke test per role dan satu alur upload/download. Jangan menjalankan seed/reset pada database existing sebagai langkah upgrade.

Log tersedia lewat Winston/Morgan dan logging worker. Tidak ditemukan workflow CI `.github` atau konfigurasi deployment Docker/Render/Railway/Vercel khusus pada source aplikasi yang diinventarisasi; pilihan hosting dan process supervisor aktual perlu dipastikan di luar repo.

## 16. Hal yang belum tersedia dan catatan dokumentasi lama

| Topik | Penjelasan yang sesuai source sekarang |
| --- | --- |
| DEVELOPER | Tidak ada pada enum role; rancangan terpisah, belum aktif |
| Backup aplikasi | Belum ditemukan implementasi backup FE/BE; maintenance cleanup bukan backup |
| Kepemilikan email/Drive | Keputusan kepemilikan Owner tidak membuktikan fitur backup otomatis tersedia |
| Offline penuh | Tidak tersedia; draft sessionStorage tidak menyimpan semua foto mentah |
| Upload setelah browser ditutup | Tidak dijamin; worker folder berbeda dari upload browser |
| Archive project | Fitur/route lama dihapus; status SELESAI tetap ada |
| Archive laporan/drawing | Masih ada sesuai modul; jangan ikut dianggap dihapus |
| Revisi/unlock laporan Owner | Tidak menjadi lifecycle aktif pada mounted route laporan sekarang |
| Draft laporan database | ReportStatus hanya SUBMITTED; draft UI/sesi bukan laporan DRAFT |
| R2/public signed upload | Bukan storage aktif baseline ini; Google Drive privat lewat API |
| Token localStorage | Bukan mekanisme sesi aktual; cookie HttpOnly dipakai |
| SPV banyak area aktif | Guard service sekarang menolak; histori multi-penugasan tetap disimpan |
| Semua waktu mengikuti project.timezone | Tidak boleh diasumsikan; helper bisnis/cutoff penting memakai WIB |
| UI tidak menunggu folder | Sudah berubah: detail utama menunggu 7/7 READY |
| Worker sudah otomatis aktif di hosting | Belum dibuktikan dari source atau audit runtime hari ini |

README workspace dan dokumen bertanggal lama memuat checkpoint tes, role, atau instruksi setup yang bisa tertinggal. Gunakan tanggal/baseline dokumen ini untuk membaca kondisi existing, lalu telusuri source bila hendak mengubah aturan. Dokumen lama tetap berguna sebagai histori keputusan, bukan selalu kontrak terbaru.

## 17. Rujukan source utama

Path BE berikut relatif terhadap dokumen ini; path FE di tabel ditulis relatif root repo FE karena repository terpisah.

| Aspek | Bukti implementasi |
| --- | --- |
| HTTP entry/mount | [`app.ts`](../src/app.ts), [`router.ts`](../src/workspaces/router.ts) |
| Office/Fields scope | [`office.router.ts`](../src/workspaces/office/office.router.ts), [`fields.router.ts`](../src/workspaces/fields/fields.router.ts) |
| Schema fisik/logis | [`schema.prisma`](../prisma/schema.prisma), [`migrations/`](../prisma/migrations/) |
| Config/DB | [`env.config.ts`](../src/core/config/env.config.ts), [`prisma.client.ts`](../src/core/config/prisma.client.ts) |
| Auth/CSRF | [`auth.middleware.ts`](../src/shared/auth/auth.middleware.ts), [`csrf.middleware.ts`](../src/shared/auth/csrf.middleware.ts) |
| Project/area/member | [`projects/`](../src/workspaces/office/projects/), [`members/`](../src/workspaces/office/members/) |
| Kesiapan storage | [`project-storage.service.ts`](../src/shared/projects/project-storage.service.ts) |
| SPV | [`reports/`](../src/workspaces/fields/supervisor/reports/), [`reporting/`](../src/shared/reporting/) |
| SM | [`reports/`](../src/workspaces/fields/site-manager/reports/), [`site-manager-reports/`](../src/shared/site-manager-reports/) |
| Finance/HR | [`finance/`](../src/shared/finance/), [`agent-payment/`](../src/workspaces/office/agent-payment/) |
| Upload/file | [`uploads/`](../src/shared/uploads/), [`files/`](../src/shared/files/) |
| Worker/Drive | [`storage-worker.ts`](../src/storage-worker.ts), [`storage/`](../src/shared/storage/) |
| PDF | [`pdf-export/`](../src/workspaces/office/pdf-export/), [`core/pdf/`](../src/core/pdf/) |
| FE pages | `src/app/**/page.tsx` |
| FE auth/API | `src/core/auth/`, `src/core/api/` |
| FE Office | `src/workspaces/office/features/`, `src/workspaces/office/policies/` |
| FE Fields | `src/workspaces/fields/supervisor/`, `src/workspaces/fields/site-manager/` |
| FE upload/viewer | `src/shared/lib/`, `src/shared/components/files/` |
| FE folder gate | `src/workspaces/office/features/projects/components/ProjectStorageGate.tsx` |

Lampiran berikut dibentuk dari source statis baseline agar inventaris dapat ditinjau tanpa bergantung pada daftar fitur historis.


## Lampiran A — inventaris endpoint

Daftar statis method/path setelah mount router, termasuk alias. Semua path memakai prefix `/api/v1`. Middleware autentikasi, role, scope, validasi parameter/body/query, rate limit, dan guard domain tetap berlaku. Route yang memakai `:projectId` dan alias router harus ditafsirkan bersama controller; tercantum di sini bukan janji semua alias menerima parameter yang sama. Path tidak menyatakan request boleh dijalankan tanpa izin atau data yang sesuai.

### Shared dan health — 14 route

| Method | Path | Source BE |
| --- | --- | --- |
| GET | `/api/v1/auth/csrf` | [auth.route.ts](../src/shared/auth/auth.route.ts#L8) |
| POST | `/api/v1/auth/login` | [auth.route.ts](../src/shared/auth/auth.route.ts#L9) |
| POST | `/api/v1/auth/logout` | [auth.route.ts](../src/shared/auth/auth.route.ts#L11) |
| GET | `/api/v1/auth/me` | [auth.route.ts](../src/shared/auth/auth.route.ts#L12) |
| POST | `/api/v1/auth/refresh` | [auth.route.ts](../src/shared/auth/auth.route.ts#L10) |
| GET | `/api/v1/files/:storedFileId/content` | [file.route.ts](../src/shared/files/file.route.ts#L7) |
| GET | `/api/v1/health` | [router.ts](../src/workspaces/router.ts#L9) |
| POST | `/api/v1/uploads/cleanup` | [upload.route.ts](../src/shared/uploads/upload.route.ts#L12) |
| POST | `/api/v1/uploads/maintenance/cleanup` | [upload.route.ts](../src/shared/uploads/upload.route.ts#L16) |
| POST | `/api/v1/uploads/sessions` | [upload.route.ts](../src/shared/uploads/upload.route.ts#L18) |
| DELETE | `/api/v1/uploads/sessions/:uploadSessionId` | [upload.route.ts](../src/shared/uploads/upload.route.ts#L28) |
| GET | `/api/v1/uploads/sessions/:uploadSessionId` | [upload.route.ts](../src/shared/uploads/upload.route.ts#L19) |
| PUT | `/api/v1/uploads/sessions/:uploadSessionId/chunks` | [upload.route.ts](../src/shared/uploads/upload.route.ts#L20) |
| POST | `/api/v1/uploads/sessions/:uploadSessionId/complete` | [upload.route.ts](../src/shared/uploads/upload.route.ts#L27) |

### Fields — Site Manager — 27 route

| Method | Path | Source BE |
| --- | --- | --- |
| GET | `/api/v1/fields/site-manager/expenses` | [expense.route.ts](../src/workspaces/fields/site-manager/finance/expense.route.ts#L5) |
| GET | `/api/v1/fields/site-manager/expenses/:expenseId` | [expense.route.ts](../src/workspaces/fields/site-manager/finance/expense.route.ts#L10) |
| GET | `/api/v1/fields/site-manager/expenses/context` | [expense.route.ts](../src/workspaces/fields/site-manager/finance/expense.route.ts#L7) |
| GET | `/api/v1/fields/site-manager/expenses/export` | [expense.route.ts](../src/workspaces/fields/site-manager/finance/expense.route.ts#L9) |
| GET | `/api/v1/fields/site-manager/expenses/export.xlsx` | [expense.route.ts](../src/workspaces/fields/site-manager/finance/expense.route.ts#L6) |
| GET | `/api/v1/fields/site-manager/expenses/weekly-summary` | [expense.route.ts](../src/workspaces/fields/site-manager/finance/expense.route.ts#L8) |
| GET | `/api/v1/fields/site-manager/home` | [home.route.ts](../src/workspaces/fields/site-manager/home/home.route.ts#L4) |
| GET | `/api/v1/fields/site-manager/projects` | [project.route.ts](../src/workspaces/fields/site-manager/projects/project.route.ts#L10) |
| GET | `/api/v1/fields/site-manager/projects/:id` | [project.route.ts](../src/workspaces/fields/site-manager/projects/project.route.ts#L14) |
| GET | `/api/v1/fields/site-manager/projects/:id/managed-summary` | [project.route.ts](../src/workspaces/fields/site-manager/projects/project.route.ts#L9) |
| GET | `/api/v1/fields/site-manager/projects/:projectId/areas` | [project.route.ts](../src/workspaces/fields/site-manager/projects/project.route.ts#L11) |
| GET | `/api/v1/fields/site-manager/projects/:projectId/comms` | [project.route.ts](../src/workspaces/fields/site-manager/projects/project.route.ts#L13) |
| GET | `/api/v1/fields/site-manager/projects/:projectId/drawings` | [project.route.ts](../src/workspaces/fields/site-manager/projects/project.route.ts#L12) |
| GET | `/api/v1/fields/site-manager/projects/managed` | [project.route.ts](../src/workspaces/fields/site-manager/projects/project.route.ts#L8) |
| GET | `/api/v1/fields/site-manager/reports` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L17) |
| GET | `/api/v1/fields/site-manager/reports/:reportId` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L21) |
| GET | `/api/v1/fields/site-manager/reports/:reportId/pdf` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L20) |
| GET | `/api/v1/fields/site-manager/reports/form-context` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L12) |
| GET | `/api/v1/fields/site-manager/reports/obligations` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L16) |
| POST | `/api/v1/fields/site-manager/reports/upload-sessions` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L13) |
| DELETE | `/api/v1/fields/site-manager/reports/upload-sessions/:sessionId` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L15) |
| GET | `/api/v1/fields/site-manager/reports/upload-sessions/:sessionId/status` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L14) |
| POST | `/api/v1/fields/site-manager/reports/urgent` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L19) |
| POST | `/api/v1/fields/site-manager/reports/weekly` | [site-manager-report.route.ts](../src/workspaces/fields/site-manager/reports/site-manager-report.route.ts#L18) |
| GET | `/api/v1/fields/site-manager/supervisor-reports` | [supervisor-report.route.ts](../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report.route.ts#L6) |
| GET | `/api/v1/fields/site-manager/supervisor-reports/:id` | [supervisor-report.route.ts](../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report.route.ts#L8) |
| GET | `/api/v1/fields/site-manager/supervisor-reports/:id/pdf` | [supervisor-report.route.ts](../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report.route.ts#L7) |

### Fields — Supervisor — 19 route

| Method | Path | Source BE |
| --- | --- | --- |
| GET | `/api/v1/fields/supervisor/expenses` | [expense.route.ts](../src/workspaces/fields/supervisor/finance/expense.route.ts#L6) |
| POST | `/api/v1/fields/supervisor/expenses` | [expense.route.ts](../src/workspaces/fields/supervisor/finance/expense.route.ts#L9) |
| GET | `/api/v1/fields/supervisor/expenses/:expenseId` | [expense.route.ts](../src/workspaces/fields/supervisor/finance/expense.route.ts#L10) |
| GET | `/api/v1/fields/supervisor/expenses/context` | [expense.route.ts](../src/workspaces/fields/supervisor/finance/expense.route.ts#L5) |
| GET | `/api/v1/fields/supervisor/expenses/periods` | [expense.route.ts](../src/workspaces/fields/supervisor/finance/expense.route.ts#L8) |
| GET | `/api/v1/fields/supervisor/expenses/weekly-summary` | [expense.route.ts](../src/workspaces/fields/supervisor/finance/expense.route.ts#L7) |
| GET | `/api/v1/fields/supervisor/home` | [home.route.ts](../src/workspaces/fields/supervisor/home/home.route.ts#L4) |
| GET | `/api/v1/fields/supervisor/projects` | [project.route.ts](../src/workspaces/fields/supervisor/projects/project.route.ts#L7) |
| GET | `/api/v1/fields/supervisor/projects/:id` | [project.route.ts](../src/workspaces/fields/supervisor/projects/project.route.ts#L11) |
| GET | `/api/v1/fields/supervisor/projects/:projectId/areas` | [project.route.ts](../src/workspaces/fields/supervisor/projects/project.route.ts#L8) |
| GET | `/api/v1/fields/supervisor/projects/:projectId/comms` | [project.route.ts](../src/workspaces/fields/supervisor/projects/project.route.ts#L10) |
| GET | `/api/v1/fields/supervisor/projects/:projectId/drawings` | [project.route.ts](../src/workspaces/fields/supervisor/projects/project.route.ts#L9) |
| GET | `/api/v1/fields/supervisor/reports` | [report.route.ts](../src/workspaces/fields/supervisor/reports/report.route.ts#L37) |
| GET | `/api/v1/fields/supervisor/reports/:id` | [report.route.ts](../src/workspaces/fields/supervisor/reports/report.route.ts#L43) |
| GET | `/api/v1/fields/supervisor/reports/my-areas-status` | [report.route.ts](../src/workspaces/fields/supervisor/reports/report.route.ts#L31) |
| GET | `/api/v1/fields/supervisor/reports/my-obligations` | [report.route.ts](../src/workspaces/fields/supervisor/reports/report.route.ts#L25) |
| POST | `/api/v1/fields/supervisor/reports/submit` | [report.route.ts](../src/workspaces/fields/supervisor/reports/report.route.ts#L49) |
| POST | `/api/v1/fields/supervisor/reports/upload-sessions` | [report.route.ts](../src/workspaces/fields/supervisor/reports/report.route.ts#L12) |
| DELETE | `/api/v1/fields/supervisor/reports/upload-sessions/:sessionId` | [report.route.ts](../src/workspaces/fields/supervisor/reports/report.route.ts#L19) |

### Office — 80 route

| Method | Path | Source BE |
| --- | --- | --- |
| PATCH | `/api/v1/office/areas/:areaId` | [area.route.ts](../src/workspaces/office/projects/area.route.ts#L25) |
| GET | `/api/v1/office/areas/:areaId/assignments` | [area.route.ts](../src/workspaces/office/projects/area.route.ts#L43) |
| POST | `/api/v1/office/areas/:areaId/assignments` | [area.route.ts](../src/workspaces/office/projects/area.route.ts#L31) |
| POST | `/api/v1/office/areas/:areaId/site-manager-assignments` | [area.route.ts](../src/workspaces/office/projects/area.route.ts#L37) |
| GET | `/api/v1/office/comms` | [comms.route.ts](../src/workspaces/office/projects/comms.route.ts#L11) |
| POST | `/api/v1/office/comms` | [comms.route.ts](../src/workspaces/office/projects/comms.route.ts#L12) |
| PATCH | `/api/v1/office/comms/:id` | [comms.route.ts](../src/workspaces/office/projects/comms.route.ts#L13) |
| GET | `/api/v1/office/dashboard/summary` | [dashboard.route.ts](../src/workspaces/office/dashboard/dashboard.route.ts#L11) |
| GET | `/api/v1/office/dashboard/supervisor-lateness` | [dashboard.route.ts](../src/workspaces/office/dashboard/dashboard.route.ts#L12) |
| GET | `/api/v1/office/documents` | [project-document.route.ts](../src/workspaces/office/projects/project-document.route.ts#L11) |
| POST | `/api/v1/office/documents` | [project-document.route.ts](../src/workspaces/office/projects/project-document.route.ts#L12) |
| DELETE | `/api/v1/office/documents/:id` | [project-document.route.ts](../src/workspaces/office/projects/project-document.route.ts#L13) |
| GET | `/api/v1/office/drawings` | [drawing.route.ts](../src/workspaces/office/projects/drawing.route.ts#L10) |
| POST | `/api/v1/office/drawings` | [drawing.route.ts](../src/workspaces/office/projects/drawing.route.ts#L16) |
| POST | `/api/v1/office/drawings/:id/archive` | [drawing.route.ts](../src/workspaces/office/projects/drawing.route.ts#L22) |
| GET | `/api/v1/office/expenses` | [expense.route.ts](../src/workspaces/office/finance/expense.route.ts#L8) |
| GET | `/api/v1/office/expenses/:expenseId` | [expense.route.ts](../src/workspaces/office/finance/expense.route.ts#L13) |
| GET | `/api/v1/office/expenses/export` | [expense.route.ts](../src/workspaces/office/finance/expense.route.ts#L11) |
| GET | `/api/v1/office/expenses/export-xlsx` | [expense.route.ts](../src/workspaces/office/finance/expense.route.ts#L12) |
| GET | `/api/v1/office/expenses/summary` | [expense.route.ts](../src/workspaces/office/finance/expense.route.ts#L9) |
| GET | `/api/v1/office/expenses/weekly-summary` | [expense.route.ts](../src/workspaces/office/finance/expense.route.ts#L10) |
| GET | `/api/v1/office/exports/daily-report-pdf` | [pdf-export.route.ts](../src/workspaces/office/pdf-export/pdf-export.route.ts#L12) |
| GET | `/api/v1/office/exports/daily-report-range-pdf` | [pdf-export.route.ts](../src/workspaces/office/pdf-export/pdf-export.route.ts#L15) |
| GET | `/api/v1/office/exports/monthly-report-pdf` | [pdf-export.route.ts](../src/workspaces/office/pdf-export/pdf-export.route.ts#L13) |
| GET | `/api/v1/office/exports/monthly-report-summary` | [pdf-export.route.ts](../src/workspaces/office/pdf-export/pdf-export.route.ts#L14) |
| GET | `/api/v1/office/hr/agents` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L12) |
| POST | `/api/v1/office/hr/agents` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L13) |
| GET | `/api/v1/office/hr/agents/:agentId` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L14) |
| PATCH | `/api/v1/office/hr/agents/:agentId` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L15) |
| GET | `/api/v1/office/hr/agents/:agentId/notes` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L21) |
| POST | `/api/v1/office/hr/agents/:agentId/notes` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L22) |
| DELETE | `/api/v1/office/hr/agents/:agentId/notes/:noteId` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L24) |
| PATCH | `/api/v1/office/hr/agents/:agentId/notes/:noteId` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L23) |
| GET | `/api/v1/office/hr/agents/:agentId/payments` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L17) |
| POST | `/api/v1/office/hr/agents/:agentId/payments` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L18) |
| POST | `/api/v1/office/hr/agents/:agentId/payments/:paymentId/cancel` | [agent-payment.route.ts](../src/workspaces/office/agent-payment/agent-payment.route.ts#L19) |
| GET | `/api/v1/office/hr/freelancers` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L13) |
| POST | `/api/v1/office/hr/freelancers` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L14) |
| GET | `/api/v1/office/hr/freelancers/:agentId` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L15) |
| PATCH | `/api/v1/office/hr/freelancers/:agentId` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L16) |
| GET | `/api/v1/office/hr/freelancers/:agentId/notes` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L22) |
| POST | `/api/v1/office/hr/freelancers/:agentId/notes` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L23) |
| DELETE | `/api/v1/office/hr/freelancers/:agentId/notes/:noteId` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L25) |
| PATCH | `/api/v1/office/hr/freelancers/:agentId/notes/:noteId` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L24) |
| GET | `/api/v1/office/hr/freelancers/:agentId/payments` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L18) |
| POST | `/api/v1/office/hr/freelancers/:agentId/payments` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L19) |
| POST | `/api/v1/office/hr/freelancers/:agentId/payments/:paymentId/cancel` | [freelancer-payment.route.ts](../src/workspaces/office/agent-payment/freelancer-payment.route.ts#L20) |
| GET | `/api/v1/office/payments/people` | [payment.route.ts](../src/workspaces/office/freelance-payments/payment.route.ts#L11) |
| POST | `/api/v1/office/payments/people` | [payment.route.ts](../src/workspaces/office/freelance-payments/payment.route.ts#L12) |
| GET | `/api/v1/office/payments/people/:personId/records` | [payment.route.ts](../src/workspaces/office/freelance-payments/payment.route.ts#L13) |
| POST | `/api/v1/office/payments/people/:personId/records` | [payment.route.ts](../src/workspaces/office/freelance-payments/payment.route.ts#L14) |
| PATCH | `/api/v1/office/payments/records/:id` | [payment.route.ts](../src/workspaces/office/freelance-payments/payment.route.ts#L15) |
| GET | `/api/v1/office/projects` | [project.route.ts](../src/workspaces/office/projects/project.route.ts#L10) |
| POST | `/api/v1/office/projects` | [project.route.ts](../src/workspaces/office/projects/project.route.ts#L22) |
| GET | `/api/v1/office/projects/:id` | [project.route.ts](../src/workspaces/office/projects/project.route.ts#L16) |
| PATCH | `/api/v1/office/projects/:id` | [project.route.ts](../src/workspaces/office/projects/project.route.ts#L28) |
| GET | `/api/v1/office/projects/:id/storage-status` | [project.route.ts](../src/workspaces/office/projects/project.route.ts#L8) |
| GET | `/api/v1/office/projects/:projectId/areas` | [area.route.ts](../src/workspaces/office/projects/area.route.ts#L9) |
| POST | `/api/v1/office/projects/:projectId/areas` | [area.route.ts](../src/workspaces/office/projects/area.route.ts#L15) |
| GET | `/api/v1/office/projects/:projectId/comms` | [comms.route.ts](../src/workspaces/office/projects/comms.route.ts#L11) |
| POST | `/api/v1/office/projects/:projectId/comms` | [comms.route.ts](../src/workspaces/office/projects/comms.route.ts#L12) |
| PATCH | `/api/v1/office/projects/:projectId/comms/:id` | [comms.route.ts](../src/workspaces/office/projects/comms.route.ts#L13) |
| GET | `/api/v1/office/projects/:projectId/documents` | [project-document.route.ts](../src/workspaces/office/projects/project-document.route.ts#L11) |
| POST | `/api/v1/office/projects/:projectId/documents` | [project-document.route.ts](../src/workspaces/office/projects/project-document.route.ts#L12) |
| DELETE | `/api/v1/office/projects/:projectId/documents/:id` | [project-document.route.ts](../src/workspaces/office/projects/project-document.route.ts#L13) |
| GET | `/api/v1/office/projects/:projectId/drawings` | [drawing.route.ts](../src/workspaces/office/projects/drawing.route.ts#L10) |
| POST | `/api/v1/office/projects/:projectId/drawings` | [drawing.route.ts](../src/workspaces/office/projects/drawing.route.ts#L16) |
| POST | `/api/v1/office/projects/:projectId/drawings/:id/archive` | [drawing.route.ts](../src/workspaces/office/projects/drawing.route.ts#L22) |
| GET | `/api/v1/office/reports` | [office-report.route.ts](../src/workspaces/office/reports/office-report.route.ts#L13) |
| GET | `/api/v1/office/reports/:id` | [office-report.route.ts](../src/workspaces/office/reports/office-report.route.ts#L15) |
| GET | `/api/v1/office/reports/:id/pdf` | [office-report.route.ts](../src/workspaces/office/reports/office-report.route.ts#L14) |
| GET | `/api/v1/office/reports/archive` | [office-report.route.ts](../src/workspaces/office/reports/office-report.route.ts#L12) |
| GET | `/api/v1/office/site-manager/reports` | [office-sm-report.route.ts](../src/workspaces/office/site-manager-reports/office-sm-report.route.ts#L11) |
| GET | `/api/v1/office/site-manager/reports/:reportId` | [office-sm-report.route.ts](../src/workspaces/office/site-manager-reports/office-sm-report.route.ts#L13) |
| GET | `/api/v1/office/site-manager/reports/:reportId/pdf` | [office-sm-report.route.ts](../src/workspaces/office/site-manager-reports/office-sm-report.route.ts#L12) |
| GET | `/api/v1/office/users` | [user.route.ts](../src/workspaces/office/members/user.route.ts#L12) |
| POST | `/api/v1/office/users` | [user.route.ts](../src/workspaces/office/members/user.route.ts#L13) |
| PATCH | `/api/v1/office/users/:id` | [user.route.ts](../src/workspaces/office/members/user.route.ts#L14) |
| PATCH | `/api/v1/office/users/:id/reset-password` | [user.route.ts](../src/workspaces/office/members/user.route.ts#L15) |
| PATCH | `/api/v1/office/users/:id/status` | [user.route.ts](../src/workspaces/office/members/user.route.ts#L16) |

## Lampiran B — inventaris halaman

Terdapat 50 file `page.tsx`. Route group dalam tanda kurung tidak menjadi URL. Entry `/`, `/office`, dan entry Fields dapat memulihkan sesi/mengarahkan pengguna; jumlah halaman bukan jumlah layar unik yang selalu tampil. Guard/layout masih membatasi peran.

| URL Next.js | Source FE |
| --- | --- |
| `/` | `src/app/page.tsx` |
| `/fields/site-manager` | `src/app/(fields)/fields/site-manager/page.tsx` |
| `/fields/site-manager/account` | `src/app/(fields)/fields/site-manager/account/page.tsx` |
| `/fields/site-manager/finance` | `src/app/(fields)/fields/site-manager/finance/page.tsx` |
| `/fields/site-manager/help` | `src/app/(fields)/fields/site-manager/help/page.tsx` |
| `/fields/site-manager/history` | `src/app/(fields)/fields/site-manager/history/page.tsx` |
| `/fields/site-manager/home` | `src/app/(fields)/fields/site-manager/home/page.tsx` |
| `/fields/site-manager/projects` | `src/app/(fields)/fields/site-manager/projects/page.tsx` |
| `/fields/site-manager/projects/[projectId]` | `src/app/(fields)/fields/site-manager/projects/[projectId]/page.tsx` |
| `/fields/site-manager/projects/[projectId]/comms` | `src/app/(fields)/fields/site-manager/projects/[projectId]/comms/page.tsx` |
| `/fields/site-manager/projects/[projectId]/drawings` | `src/app/(fields)/fields/site-manager/projects/[projectId]/drawings/page.tsx` |
| `/fields/site-manager/reports` | `src/app/(fields)/fields/site-manager/reports/page.tsx` |
| `/fields/site-manager/reports/[reportId]` | `src/app/(fields)/fields/site-manager/reports/[reportId]/page.tsx` |
| `/fields/site-manager/reports/new` | `src/app/(fields)/fields/site-manager/reports/new/page.tsx` |
| `/fields/site-manager/supervisor-reports` | `src/app/(fields)/fields/site-manager/supervisor-reports/page.tsx` |
| `/fields/site-manager/supervisor-reports/[reportId]` | `src/app/(fields)/fields/site-manager/supervisor-reports/[reportId]/page.tsx` |
| `/fields/supervisor` | `src/app/(fields)/fields/supervisor/page.tsx` |
| `/fields/supervisor/account` | `src/app/(fields)/fields/supervisor/account/page.tsx` |
| `/fields/supervisor/finance` | `src/app/(fields)/fields/supervisor/finance/page.tsx` |
| `/fields/supervisor/finance/[expenseId]` | `src/app/(fields)/fields/supervisor/finance/[expenseId]/page.tsx` |
| `/fields/supervisor/finance/new` | `src/app/(fields)/fields/supervisor/finance/new/page.tsx` |
| `/fields/supervisor/help` | `src/app/(fields)/fields/supervisor/help/page.tsx` |
| `/fields/supervisor/history` | `src/app/(fields)/fields/supervisor/history/page.tsx` |
| `/fields/supervisor/home` | `src/app/(fields)/fields/supervisor/home/page.tsx` |
| `/fields/supervisor/projects` | `src/app/(fields)/fields/supervisor/projects/page.tsx` |
| `/fields/supervisor/projects/[projectId]` | `src/app/(fields)/fields/supervisor/projects/[projectId]/page.tsx` |
| `/fields/supervisor/projects/[projectId]/comms` | `src/app/(fields)/fields/supervisor/projects/[projectId]/comms/page.tsx` |
| `/fields/supervisor/projects/[projectId]/drawings` | `src/app/(fields)/fields/supervisor/projects/[projectId]/drawings/page.tsx` |
| `/fields/supervisor/reports` | `src/app/(fields)/fields/supervisor/reports/page.tsx` |
| `/fields/supervisor/reports/[reportId]` | `src/app/(fields)/fields/supervisor/reports/[reportId]/page.tsx` |
| `/fields/supervisor/reports/new` | `src/app/(fields)/fields/supervisor/reports/new/page.tsx` |
| `/login` | `src/app/(auth)/login/page.tsx` |
| `/office` | `src/app/(office)/office/page.tsx` |
| `/office/dashboard` | `src/app/(office)/office/dashboard/page.tsx` |
| `/office/finance` | `src/app/(office)/office/finance/page.tsx` |
| `/office/hr/agent/payment` | `src/app/(office)/office/hr/agent/payment/page.tsx` |
| `/office/hr/freelance/payment` | `src/app/(office)/office/hr/freelance/payment/page.tsx` |
| `/office/members` | `src/app/(office)/office/members/page.tsx` |
| `/office/projects` | `src/app/(office)/office/projects/page.tsx` |
| `/office/projects/[projectId]` | `src/app/(office)/office/projects/[projectId]/page.tsx` |
| `/office/projects/[projectId]/comms/in` | `src/app/(office)/office/projects/[projectId]/comms/in/page.tsx` |
| `/office/projects/[projectId]/comms/out` | `src/app/(office)/office/projects/[projectId]/comms/out/page.tsx` |
| `/office/projects/[projectId]/document-in/reports/daily` | `src/app/(office)/office/projects/[projectId]/document-in/reports/daily/page.tsx` |
| `/office/projects/[projectId]/document-in/reports/monthly` | `src/app/(office)/office/projects/[projectId]/document-in/reports/monthly/page.tsx` |
| `/office/projects/[projectId]/document-out` | `src/app/(office)/office/projects/[projectId]/document-out/page.tsx` |
| `/office/projects/[projectId]/drawings` | `src/app/(office)/office/projects/[projectId]/drawings/page.tsx` |
| `/office/reports` | `src/app/(office)/office/reports/page.tsx` |
| `/office/reports/[reportId]` | `src/app/(office)/office/reports/[reportId]/page.tsx` |
| `/office/site-manager-reports` | `src/app/(office)/office/site-manager-reports/page.tsx` |
| `/office/site-manager-reports/[reportId]` | `src/app/(office)/office/site-manager-reports/[reportId]/page.tsx` |

## Lampiran C — model dan enum database

### Model Prisma dan nama tabel

Inventaris 33 model. Kolom, relasi, indeks, tipe PostgreSQL, dan default lengkap dibaca pada [schema Prisma](../prisma/schema.prisma). Fungsi/trigger tambahan berada di migrasi SQL.

| Model | Tabel PostgreSQL |
| --- | --- |
| `User` | `users` |
| `RefreshToken` | `refresh_tokens` |
| `RateLimitBucket` | `rate_limit_buckets` |
| `Project` | `projects` |
| `DriveFolder` | `drive_folders` |
| `DriveStorageJob` | `drive_storage_jobs` |
| `Area` | `areas` |
| `AreaAssignment` | `area_assignments` |
| `SiteManagerAssignment` | `site_manager_assignments` |
| `SiteManagerReport` | `site_manager_reports` |
| `SiteManagerReportPhoto` | `site_manager_report_photos` |
| `Expense` | `expenses` |
| `DailyReport` | `daily_reports` |
| `ReportUploadSession` | `report_upload_sessions` |
| `ReportUploadSessionPhoto` | `report_upload_session_photos` |
| `StoredFile` | `stored_files` |
| `DriveUploadSession` | `drive_upload_sessions` |
| `ReportPhoto` | `report_photos` |
| `ExternalPayee` | `external_payees` |
| `PaymentRecord` | `payment_records` |
| `PaymentIdempotencyRecord` | `payment_idempotency_records` |
| `AgentContract` | `agent_contracts` |
| `AgentPayment` | `agent_payments` |
| `AgentPaymentIdempotencyRecord` | `agent_payment_idempotency_records` |
| `AgentOwnerNote` | `agent_owner_notes` |
| `Drawing` | `drawings` |
| `ProjectDocument` | `project_documents` |
| `CommsEntry` | `comms_entries` |
| `RuntimeLease` | `runtime_leases` |
| `UploadImageResult` | `upload_image_results` |
| `PdfArtifact` | `pdf_artifacts` |
| `ExpenseProof` | `expense_proofs` |
| `SiteManagerReportSubmission` | `site_manager_report_submissions` |

### Enum Prisma

| Enum | Nilai source |
| --- | --- |
| `Role` | `OWNER`, `ADMIN`, `SITE_MANAGER`, `SUPERVISOR` |
| `ProjectStatus` | `PERSIAPAN`, `BERJALAN`, `SELESAI` |
| `WeatherType` | `CERAH`, `BERAWAN`, `HUJAN` |
| `ReportType` | `WORK`, `NO_WORK` |
| `ReportStatus` | `SUBMITTED` |
| `SiteManagerReportType` | `WEEKLY`, `URGENT` |
| `ExpenseCategory` | `MEAL`, `TRANSPORT_FUEL`, `LODGING`, `MATERIAL_SUPPLIES`, `OTHER` |
| `UploadSessionStatus` | `UPLOADING`, `FINALIZING`, `COMMITTED`, `CLEANUP_PENDING`, `CLEANED` |
| `UploadSessionPhotoStatus` | `PENDING`, `ATTACHED`, `DELETED` |
| `StoragePurpose` | `REPORT_PHOTO`, `PAYMENT_PROOF`, `DRAWING`, `PROJECT_DOCUMENT`, `COMMS_ATTACHMENT`, `SITE_MANAGER_REPORT_PHOTO`, `EXPENSE_PROOF` |
| `StoredFileStatus` | `UPLOADING`, `READY`, `DELETE_PENDING`, `DELETED`, `FAILED` |
| `DriveUploadSessionStatus` | `ACTIVE`, `COMPLETED`, `CANCELLED`, `EXPIRED`, `FAILED` |
| `StorageTargetType` | `REPORT_UPLOAD_SESSION`, `REPORT`, `PAYEE`, `PROJECT`, `SITE_MANAGER_REPORT`, `EXPENSE` |
| `PayeeType` | `FREELANCE`, `AGENT` |
| `PaymentStatus` | `PAID`, `UNPAID` |
| `AgentPaymentEntryStatus` | `ACTIVE`, `CANCELLED` |
| `ProjectDocumentType` | `QUOTATION`, `BAST`, `INVOICE` |
| `CommsDirection` | `INBOUND`, `OUTBOUND` |
| `DriveFolderStatus` | `PLANNED`, `READY`, `BLOCKED` |
| `DriveStorageJobKind` | `GLOBAL_SYNC`, `PROJECT_SYNC` |
| `DriveStorageJobStatus` | `PENDING`, `RUNNING`, `RETRY_WAIT`, `DONE`, `BLOCKED` |
