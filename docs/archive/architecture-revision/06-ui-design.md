> **Arsip rancangan, bukan kontrak kerja aktif.** Cocokkan dengan `be/docs/README.md`, `02-prd.md` dan `AUDIT-E2E-2026-12-08.md`; fitur revisi laporan telah dibatalkan oleh keputusan tim dan tidak ada pada route aktif.

# 06 — UI Design & Page Specification: ArchiStudio Internal Office

> **Revisi implementasi 8 Desember 2026:** Keputusan terbaru dan kontrak aktif ada pada [Rancangan Revisi 2](RANCANGAN-PERBAIKAN-ARSITEKTUR-BE.md) dan [Catatan implementasi](IMPLEMENTASI-REVISI-ARSITEKTUR.md). Ketentuan lama tentang Bearer/localStorage, SPV multi-area, kalender bisnis per timezone proyek, dan kebebasan melompati tanggal telah digantikan. Bagian historis di bawah perlu dibaca dengan revisi ini.


> Dokumen spesifikasi hasil **Phase 4 (UI Specification)** oleh skill `prd-to-design`.
> Disimpan sebagai `docs/06-ui-design.md`. Menjelaskan design tokens yang mengikuti halaman Login, peta route Next.js App Router, layout shell per role, dekomposisi komponen modular (≤ 200 baris/file), validasi form Zod, dan 4 state asinkron (`loading`, `error`, `empty`, `success`) untuk Fase Produk 1 dan prioritas awal Fase Produk 2.

---

## 1. Design Tokens & Visual Archetype

- **Visual Archetype**:
  - **Office Workspace (`OWNER` & `ADMIN`)**: *Clean Minimalist Dark Mode* — tata letak ringkas, kartu terstruktur, garis batas halus, dan aksen netral yang sama dengan halaman Login.
  - **Field Workspace (`SUPERVISOR`)**: *High-Contrast Field Ergonomics* — mobile-first untuk browser HP Android/iPhone (non-PWA), mengikuti referensi `code.html`: hero arsitektur bernuansa navy, kartu status tugas, riwayat terbaru, dan navigasi bawah empat tab. Konten lapangan memakai permukaan terang supaya kartu, form, status, dan tombol mudah dibaca; satu tugas per layar, tombol besar, dan Bahasa Indonesia lugas (`NFR-01`, `NFR-04`).
- **Palet Office/Auth**: palet gelap implementasi Login tetap digunakan oleh auth dan Office. Route Project memilih palet sesuai role: dark untuk Owner/Admin dan Field-light untuk Supervisor. Token global shadcn/Tailwind dipetakan sesuai shell; warna status memakai pasangan teks/latar semantik yang kontras. Warna biru kepala PDF Opsi A hanya berlaku pada dokumen PDF.
  | Token | Nilai Hex / Tailwind | Kegunaan |
  | :--- | :--- | :--- |
  | `--canvas` | `#161719` | Latar utama aplikasi (sama dengan Login) |
  | `--surface` | `#1E2023` | Kartu, sidebar, modal, dan panel konten |
  | `--surface-input` | `#17181A` | Input dan kontrol form |
  | `--surface-active` | `#2B2E33` | Navigasi aktif dan hover item sidebar |
  | `--primary` | `#52575F` | Tombol `Masuk` dan aksi utama |
  | `--primary-hover` | `#5E646D` | Hover tombol utama, sama dengan Login |
  | `--primary-foreground` | `#FFFFFF` | Teks di atas tombol utama |
  | `--border` | `rgba(255,255,255,0.15)` | Garis batas kartu dan input |
  | `--focus-ring` | `#D4D4D8` | Fokus keyboard yang terlihat |
  | `--text-primary` | `#FFFFFF` | Judul dan isi utama |
  | `--text-secondary` | `#E4E4E7` | Label dan teks sekunder |
  | `--text-muted` | `#A3A3A3` | Bantuan, metadata, dan placeholder |
  | `--status-success` | `#86EFAC` pada `#12301F` | Badge `Terkirim` / `Tepat Waktu` / `Aktif` |
  | `--status-warning` | `#FCD34D` pada `#33240C` | Badge `Diunggah terlambat` sesuai label backend (`BR-23`) |
  | `--status-danger` | `#FCA5A5` pada `#3A1717` | Badge `Tertunggak > 3 Hari` / `Terkunci` / `Gagal Upload` |
  | `--status-info` | `#C4B5FD` pada `#25203C` | Badge `Direvisi (Owner)` |
  | `--status-muted` | `#D4D4D8` pada `#292B2F` | Badge `Hari Libur Rutin` / `Nonaktif` |
- **Token Khusus Field (`SUPERVISOR`)**:
  | Token | Nilai | Kegunaan |
  | :--- | :--- | :--- |
  | `--field-canvas` | `#F7F9FC` | Latar halaman mobile |
  | `--field-surface` | `#FFFFFF` | Kartu, form, dan navigasi bawah |
  | `--field-surface-muted` | `#EEF3F7` | Panel metadata dan kontrol nonaktif |
  | `--field-hero` | `#061D38` | Hero Home dan overlay foto arsitektur |
  | `--field-primary` | `#0B2948` | Aksi utama dan judul kuat |
  | `--field-accent` | `#6CB7F5` | Aksen dekoratif, indikator aktif, dan progress |
  | `--field-text` | `#111827` | Teks utama di latar terang |
  | `--field-text-secondary` | `#475569` | Label dan metadata di latar terang |
  | `--field-border` | `#DCE4EC` | Garis batas kartu dan input |
- Teks kecil tidak memakai `--field-accent` sebagai warna foreground; gunakan `--field-primary` atau pasangan semantik yang lolos WCAG AA. Foto hero memakai aset arsitektur yang tersedia di project; bila belum ada foto yang sesuai, gunakan gradient navy tanpa URL eksternal. Terapkan Field-light pada halaman Supervisor dan project context saat Supervisor aktif.
- **Tipografi (Google Fonts Pairing)**:
  - **Heading**: `'Plus Jakarta Sans'` (SemiBold `600` / Bold `700`)
  - **Body**: `'Inter'` / `'Plus Jakarta Sans'` (Regular `400` / Medium `500`) — ukuran teks utama di `(field)` wajib **minimal `16px` (`text-base`)** agar mudah dibaca pengguna usia ≥ 30 tahun tanpa perlu zoom.
  - **Monospace / Tabular (`tabular-nums`)**: `'JetBrains Mono'` untuk nomor laporan (`LH/VLA01/A/20261112`), tanggal kalender, batas waktu `17:00`, dan hitungan hari tertunggak.
- **Spacing Grid & Touch Target**:
  - Skala Grid `8-point` (`4 / 8 / 12 / 16 / 24 / 32 px`).
  - Border Radius: `rounded-xl` (`12px`) untuk kartu/modal; `rounded-lg` (`8px`) untuk input & tombol.
  - **Minimum Touch Target**: **`48 × 48 px` (`min-h-12`)** untuk seluruh tombol, chip cuaca, dan item navigasi Supervisor; **`44 × 44 px` (`min-h-11`)** untuk Owner/Admin.

---

## 2. Peta Route & Layout Shell (Route Groups per Role)

| Route Group / Layout | Path URL | Role Pengguna | AppShell / Navigasi | Device Priority & Visual Preset |
| :--- | :--- | :--- | :--- | :--- |
| `(auth)` | `/login` | Semua peran (`OWNER`, `ADMIN`, `SUPERVISOR`) | `AuthCardShell` (tanpa sidebar), `LoginSplashLayer` role-netral untuk mobile | Mobile & Desktop responsive, palet gelap global; splash mobile sekali per sesi |
| `(office)` | `/dashboard`, `/reports` (tab `?view=archive`), `/members`, `/hr/freelance/payment`, `/hr/agent/payment`, `/archive` (Archive Project) | `OWNER`, `ADMIN` | `OfficeAppShell` dengan Sidebar shadcn; dapat menyusut ke ikon di desktop, memakai drawer di mobile, serta menyediakan footer akun | Desktop, tablet, dan HP responsif; shell terbuka pada kunjungan pertama |
| `(project)` | `/projects`, `/projects/[projectId]/*` | Semua role internal sesuai scope | `ProjectRoleShell` memilih `OfficeAppShell` untuk Owner/Admin atau `FieldAppShell` untuk Supervisor; navigasi project mengikuti shell dan role | Desktop dan HP responsif; Supervisor hanya project dengan area aktif |
| `(field)` | `/field/home`, `/field/reports`, `/field/reports/new`, `/field/reports/[reportId]`, `/field/history` | `SUPERVISOR` | `FieldAppShell` dengan header Home, navigasi bawah tetap empat tab: Home, Laporan, Riwayat, Project | Mobile-first; tombol ≥ 48px, safe-area, palet Field-light |

**Shell dan navigasi:** Office menggunakan komponen Sidebar shadcn dengan state buka/tutup desktop yang tersimpan; kondisi awal terbuka. Workspace dan Archive Project tampil sebagai tautan langsung. Human Resources tetap berupa drawer khusus Owner dengan satu ikon induk dan item Freelance/Agent tanpa ikon; label menu tidak menampilkan kata Payment. Project menjadi drawer Office yang berisi Project Switcher, tautan Semua Project, dan menu konteks project sesuai role. Project Switcher hanya menampilkan project yang boleh diakses, membuka `/projects/[projectId]`, dan menyediakan akses kembali ke `/projects`. `FieldAppShell` menampilkan identitas Supervisor dan tombol Keluar; header Home mengikuti referensi, sedangkan tab bawah selalu menampilkan empat tujuan Home (`/field/home`), Laporan (`/field/reports`), Riwayat (`/field/history`), dan Project (`/projects`) serta memperhitungkan safe area. Route `/projects` dan `/projects/[projectId]/*` memakai satu route group `(project)`; `ProjectRoleShell` memilih salah satu dari dua shell tanpa mengubah batas role. Breadcrumb tidak digunakan. Office/Auth tetap dark; halaman Supervisor dan konteks Project Supervisor menggunakan token Field-light.

> **Aturan Redirect & Proteksi (`AuthBootstrap`):**
> - Belum login atau refresh token gagal → arahkan ke `/login`.
> - `SUPERVISOR` mencoba membuka route Owner/Admin-only di `/(office)/*` → langsung diarahkan ke `/field/home` (`BR-03`); route `(project)` tetap tersedia dengan scope project aktif.
> - `OWNER` atau `ADMIN` mencoba membuka `/(field)/*` → langsung diarahkan ke `/dashboard`; route `(project)` tersedia sesuai role.
> - `AuthBootstrap` menunggu pemulihan sesi sebelum merender route login atau splash. Sesi aktif langsung diarahkan ke halaman sesuai role; pengguna tanpa sesi dapat melihat form login di balik splash mobile.

---

## 3. Spesifikasi Halaman per Fitur (Setiap Komponen ≤ 200 Baris)

### 3.1 Halaman: Login (`/login`)
- **Route Path**: `/login` (`src/app/(auth)/login/page.tsx`)
- **Jejak Kebutuhan**: `US-01`, `US-30`, `AC-01.1`, `AC-01.2`, `AC-30.1`, `AC-30.2`, `BR-04`, `BR-05`, `NFR-09`
- **Endpoint API**: `POST /api/v1/auth/login`
- **Komponen Penyusun (`src/components/auth/`)**:
  1. `LoginSplashLayer.tsx` — Client wrapper menerima konten login sebagai `children`. Hanya pada mobile (<768px) ia menampilkan satu lapisan brand `#161719`; halaman login sudah dirender di belakang overlay dan splash tidak menunggu request/data. Semua role memakai animasi yang sama.
  2. `LoginFormCard.tsx` — Kartu login responsif dengan 1 input `identifier` (No. HP atau Username), 1 input `password` (dengan toggle tampilkan/sembunyikan kata sandi ber-touch-target ≥ 48px), dan tombol utama `Masuk`.
- **Guard sesi & render**: AuthBootstrap tetap menentukan sesi dan redirect role. Guard pra-paint menyembunyikan splash ketika payload auth aktif tersimpan; AuthBootstrap kemudian mengarahkan pengguna ke route role tanpa menampilkan splash. Untuk pengguna tanpa sesi, konten login dan splash dirender bersamaan; splash tidak mengambil fokus dan tidak mempunyai kontrol/tab stop.
- **Aturan sekali per sesi tab**: `/login` memakai script same-origin `/login-splash-guard.js` dengan strategi `beforeInteractive`; script client-only membaca `sessionStorage`, preferensi reduced motion, dan keberadaan payload auth sebelum hydration lalu mengatur atribut CSS skip pada `<html>`. `LoginSplashLayer` mengulang pemeriksaan di `useLayoutEffect` untuk navigasi client-side. AuthBootstrap tetap menentukan autentikasi dan menahan route auth saat redirect; payload auth tersimpan langsung melewati splash. Jika key `archistudio:login-splash-seen` ada, viewport desktop, reduced motion aktif, atau storage tidak tersedia, layer tidak tampil. Tandai sesi sebelum animasi dimulai atau saat reduced motion melewatinya. Background/resume tidak mengulang animasi.
- **Choreography mobile**: Lapisan splash sudah penuh dan statis pada frame pertama. Mark ArchiStudio putih berbentuk SVG inline kecil (`role="img"`, `aria-label="ArchiStudio"`, `focusable="false"`) fade in dan scale `0.7 → 1` selama 0,8 detik dengan `easeOut`. Sesudah animasi logo selesai, logo diam 0,5 detik; `AnimatePresence` kemudian mengangkat satu layer ke `y: -100%` selama 0,7 detik dengan `easeInOut`. Tidak ada timer JS terpisah; jeda menjadi delay pada exit setelah `onAnimationComplete` logo. Setelah exit, layer dilepas dari DOM. Tidak ada teks visual, loading bar, partikel, suara, blur, atau shadow berat.
- **Mode desktop & reduced motion**: Desktop tidak menampilkan splash. `prefers-reduced-motion: reduce` langsung melewati splash tanpa menahan pengguna dan menandai sesi sudah diproses; perubahan preferensi dihormati melalui Motion/reduced-motion handling. Overlay selalu `aria-hidden="true"`, tidak fokusable, dan tidak menjebak atau memindahkan fokus. Form login tetap berada dalam urutan akses normal dan dapat dipakai begitu overlay selesai/di-skip.
- **Konfigurasi animasi bersama**: `src/lib/motion/animation.config.ts` menampung kurva `easeOut`/`easeInOut` dan durasi login splash serta laporan sukses. Implementasi memakai `motion/react`, `AnimatePresence`, dan konfigurasi yang sama dengan `ReportSuccessMotion.tsx`; tidak menambah library animasi.
- **Skema Form & Validasi (`react-hook-form` + `zodResolver`)**:
  - `identifier`: `z.string().trim().min(3, "Masukkan nomor HP atau username.")`
  - `password`: `z.string().min(6, "Kata sandi minimal 6 karakter.")`
- **4 State Penanganan UI**:
  - **Loading**: Tombol masuk disabled menampilkan spinner + teks `"Memeriksa akun..."`.
  - **Empty**: Form kosong siap isi; pesan bantu singkat *"Belum punya akun? Hubungi Owner atau Admin."* (`BR-04`).
  - **Error**: Banner error merah di atas form sesuai kode `INVALID_CREDENTIALS` atau `ACCOUNT_INACTIVE` (`BR-05`) + toast `sonner`.
  - **Success**: Menyimpan token via `useAuthStore`, toast selamat datang, dan redirect sesuai role (`OWNER`/`ADMIN` → `/dashboard`; `SUPERVISOR` → `/field/home`).

---

### 3.2 Halaman: Dashboard Monitoring (`/dashboard`)
- **Route Path**: `/dashboard` (`src/app/(office)/dashboard/page.tsx`)
- **Jejak Kebutuhan**: `US-11`, `US-12`, `US-15`, `US-25`, `US-27`, `AC-11.1`, `AC-15.1`, `AC-25.1`, `AC-25.2`, `AC-27.1`, `AC-27.2`, `BR-11`, `BR-18`, `BR-21`, `BR-22`, `BR-29`, `BR-30`
- **Endpoint API**: `GET /api/v1/dashboard/summary`, `GET /api/v1/dashboard/supervisor-lateness`, `POST /api/v1/reports/areas/:areaId/unlock`, `GET /api/v1/exports/daily-report-pdf`
- **Komponen Penyusun (`src/components/office/dashboard/`)**:
  1. `DashboardContent.tsx` — Kontainer query ringkasan, pilihan project, tab, dan modal; ringkasan memakai `projectId` opsional dan tidak mengirim tanggal agar BE menentukan hari ini (`Asia/Jakarta`).
  2. `DashboardKpiCards.tsx` — Empat kartu KPI teks tanpa ikon.
  3. `DashboardFilterBar.tsx` — Single-select project shadcn dengan opsi default `Semua project`, chip status, dan satu tombol `Export PDF Opsi A`. Filter status mencocokkan enum `status` dari BE; filter tunggakan memakai field BE `isOverdueMoreThan3Days` tanpa menghitung aturan bisnis di FE.
  4. `DashboardAreaTable.tsx` — Menampilkan `status` dan field tunggakan dari response BE, tombol **`Buka Kunci`** bagi `OWNER`/`ADMIN`, dan tautan detail. Tidak ada filter tanggal di dashboard.
  5. `SupervisorLatenessTable.tsx` — Tabel rekap tepat waktu vs terlambat per supervisor (`BR-21`); query baru aktif saat tab `Kedisiplinan Supervisor` dipilih.
  6. `AreaUnlockModal.tsx` — Modal buka kunci untuk `OWNER`/`ADMIN` (`BR-22`): input tanggal wajib `unlockedThroughDate`, tanpa input alasan. Validasi UI hanya memastikan format tanggal; backend menentukan ambang dan kewenangan. Tampilkan error `UNLOCK_THRESHOLD_NOT_REACHED` dengan pesan dari API.
  7. `PdfExportDialog.tsx` — Dialog export tetap meminta project dan tanggal (`US-15`, `US-27`); kelengkapan ditentukan backend dan PDF tidak berisi placeholder.
  8. `DashboardInfoDialog.tsx` — Dialog `Tentang Dashboard Monitoring` berisi deskripsi yang dibuka lewat tombol ikon informasi.
- **Perilaku data**: Default project adalah semua project; FE mengirim `projectId` hanya bila project tertentu dipilih. Pergantian project mempertahankan data query sebelumnya dengan indikator pembaruan di ringkasan. Chip status memfilter field yang BE kirim dan tidak membuat query baru. Query keterlambatan supervisor lazy mengikuti tab aktif.
- **Validasi aksi**: `unlockedThroughDate` wajib berformat tanggal `YYYY-MM-DD`; UI tidak menghitung jumlah tunggakan atau menetapkan kelayakan. Error `UNLOCK_THRESHOLD_NOT_REACHED` dari backend ditampilkan pada modal. Project/tanggal ekspor divalidasi formatnya; kelengkapan area selalu diputuskan backend (`NFR-07`).
- **4 State (`<AsyncStateView>`)**:
  | State | Tampilan yang Dilihat Pengguna |
  | :--- | :--- |
  | **Loading** | Skeleton kartu KPI + `<TableSkeleton />` |
| **Empty** | `<EmptyState title="Belum ada area aktif" description="Tambahkan project dan area terlebih dahulu untuk memantau laporan harian." />` |
| **Error** | `<ErrorState description={error.message} onRetry={() => summary.refetch()} />`; saat ekspor belum lengkap, dialog menampilkan daftar area dari error API dan tidak mengunduh PDF. |
| **Success** | Kartu KPI, tabel status area, rekap keterlambatan, badge `Diunggah terlambat` dari backend, serta toast setelah buka kunci / ekspor PDF berhasil. |

---

### 3.3 Halaman: Manajemen Project, Area & Penugasan (`/projects`, `/projects/[projectId]`)
- **Route Path**: `/projects` (`src/app/(project)/projects/page.tsx`) & `/projects/[projectId]` (`src/app/(project)/projects/[projectId]/page.tsx`)
- **Jejak Kebutuhan**: `US-04`, `US-05`, `US-06`, `US-24`, `AC-04.1`, `AC-05.1`, `AC-06.1`, `AC-24.1`, `AC-24.2`, `BR-07`..`BR-11`, `BR-13`
- **Endpoint API**: `GET/POST/PATCH /api/v1/projects`, `POST /api/v1/projects/:id/complete|archive|restore`, `GET /api/v1/projects/archive`, `GET/POST/PATCH /api/v1/projects/:projectId/areas`, `POST/GET /api/v1/areas/:areaId/assignments`
- **Komponen Penyusun (`src/components/office/project/`)**:
  1. `ProjectListContent.tsx` — Kontainer daftar project dengan pencarian dan filter status (`PERSIAPAN`, `BERJALAN`, `SELESAI`).
  2. `ProjectTable.tsx` — Membungkus `<ServerDataTable>` & `<ServerPagination>`.
  3. `ProjectFormModal.tsx` — Dialog form (`react-hook-form` + `zodResolver`): `code`, `name`, `location`, `clientName`, `startDate`, `endDate` (opsional nullable `BR-07`), status awal `PERSIAPAN`/`BERJALAN`, timezone dan checklist `routineHolidays` (`BR-11`). Penandaan selesai, arsip manual, dan pemulihan adalah aksi Owner terpisah (`BR-39`).
  4. `ProjectDetailContent.tsx` — Ringkasan profil project dan orkestrasi daftar area.
  5. `AreaManagerCard.tsx` — Daftar area dalam project, supervisor aktif saat ini, dan tombol aksi tambah area / ganti supervisor / lihat riwayat.
  6. `AreaFormModal.tsx` — Form tambah/edit area (`code`, `name`, dan pilih `initialSupervisorId` + `startDate` saat pembuatan area — `BR-08`). Supervisor yang sudah bertugas pada area/project lain tetap dapat dipilih (`BR-09`).
  7. `AssignSupervisorModal.tsx` — Form penugasan/ganti supervisor aktif (`supervisorId`, `effectiveStartDate`) yang menutup penugasan area sebelumnya tanpa mengubah laporan historis. Supervisor boleh muncul sebagai penugas aktif pada beberapa area/project (`BR-09`, `BR-10`); jangan menonaktifkan opsi karena ada tugas lain.
  8. `AssignmentHistoryDrawer.tsx` — Drawer/modal riwayat kronologis pergantian supervisor pada area tersebut (`BR-10`).
- **Validasi form penugasan** (`react-hook-form` + `zodResolver`): `supervisorId` wajib menunjuk supervisor aktif dan `effectiveStartDate` wajib berformat `YYYY-MM-DD`. UI tidak menolak supervisor yang sedang ditugaskan di area/project lain (`BR-09`); server memeriksa kewenangan dan konsistensi penugasan.
- **4 State (`<AsyncStateView>`)**:
  - **Loading**: `<TableSkeleton />` / card skeleton area.
  - **Empty**: `<EmptyState title="Belum ada project" />` atau `<EmptyState title="Project belum memiliki area" />`.
  - **Error**: `<ErrorState description={error.message} onRetry={...} />`.
  - **Success**: Tabel/kartu project & area + toast `sonner` saat simpan/arsip/ganti penugasan.

---

### 3.4 Halaman: Daftar & Detail Laporan Office (`/reports`, `/reports/[reportId]`)
- **Route Path**: `/reports` (`src/app/(office)/reports/page.tsx`) & `/reports/[reportId]` (`src/app/(office)/reports/[reportId]/page.tsx`)
- **Jejak Kebutuhan**: `US-13`, `US-14`, `US-15`, `US-16`, `US-26`, `US-27`, `AC-14.1`, `AC-15.1`, `AC-16.1`, `AC-16.2`, `AC-26.1`, `AC-26.2`, `AC-27.1`, `AC-27.2`, `BR-02`, `BR-23`..`BR-31`
- **Endpoint API**: `GET /api/v1/reports`, `GET /api/v1/reports/archive`, `GET /api/v1/reports/:id`, `PATCH /api/v1/reports/:id/revise`, `GET /api/v1/exports/daily-report-pdf`
- **Komponen Penyusun (`src/components/office/report/`)**:
  1. `OfficeReportListContent.tsx` — Kontainer daftar laporan dengan tab **Laporan** dan **Arsip Harian** (`?view=archive`); tab arsip hanya tampil untuk `OWNER`/`ADMIN`. Tab arsip memanggil `GET /api/v1/reports/archive`; arsip project tetap di menu terpisah `/archive`.
  2. `OfficeReportFilters.tsx` — Filter project, area, supervisor, rentang tanggal, tipe laporan (`WORK`/`NO_WORK`), dan status keterlambatan.
  3. `OfficeReportTable.tsx` — `<ServerDataTable>` menampilkan nomor laporan (`LH/...`), project/area, tanggal bisnis, badge `Tepat Waktu`, `Diunggah terlambat`, atau `Direvisi` dari data backend, serta tombol lihat detail. Seluruh baris adalah laporan terkirim; filter arsip menampilkan hanya laporan yang telah masuk arsip.
  4. `ReportDetailView.tsx` — Tampilan baca penuh di aplikasi tanpa PDF (`BR-28`): metadata nomor laporan, cuaca, jumlah pekerja hadir, lokasi opsional, galeri 1–10 foto (signed GET URL + lightbox preview + caption), waktu pengambilan `takenAt` dan waktu unggah `uploadedAt` secara terpisah. Jika EXIF tidak tersedia, tampilkan `Waktu pengambilan tidak tersedia`; jika `uploadedAt` foto lama bernilai null, tampilkan `Waktu unggah tidak tercatat`. Progres/hambatan/rencana besok (atau alasan hari tanpa pekerjaan) tetap terlihat. Sertakan **blok Paraf Supervisor otomatis (nama akun, jabatan, waktu kirim) tanpa kolom `"Diketahui"`** (`BR-23`, `BR-26`, `BR-27`).
  5. `RevisionHistoryTimeline.tsx` — Menampilkan log revisi (`revisionNo`, waktu, perevisi, `changeSummary`) dan tombol lihat **snapshot JSON isi & foto versi lama** (`ADR-05`, `BR-24`).
  6. `OwnerReviseReportModal.tsx` — Modal edit laporan terkirim (**khusus dirender & diizinkan untuk `OWNER`** `BR-24`), wajib mengisi `changeSummary` minimal 3 karakter.
  7. `PdfExportPreviewDialog.tsx` — Modal ringkasan status dari backend untuk satu project/tanggal. Klik ekspor memanggil API; bila menerima `DAILY_REPORTS_INCOMPLETE`, tampilkan area yang belum melapor dan jangan mengunduh PDF atau menambahkan placeholder. Laporan terarsip tetap masuk ekspor historis (`BR-25`, `BR-30`). `pdfmake` dan font tetap di backend; frontend hanya meminta file hasil ekspor.
- **4 State (`<AsyncStateView>`)**:
  - **Loading**: `<TableSkeleton />` atau skeleton detail laporan & galeri foto.
  - **Empty**: `<EmptyState title="Belum ada laporan sesuai filter" />`; pada tab arsip gunakan pesan `Belum ada laporan harian dalam arsip.`
  - **Error**: `<ErrorState description={error.message} onRetry={...} />`; error ekspor ditampilkan di dialog tanpa menghilangkan tabel laporan.
  - **Success**: Tabel/detail laporan penuh, tab arsip menampilkan laporan selesai, label terlambat dari backend, dan toast saat revisi atau ekspor PDF berhasil. Ekspor tetap meminta backend memeriksa semua area wajib; error `DAILY_REPORTS_INCOMPLETE` menampilkan area yang perlu melapor tanpa placeholder.

---

### 3.5 Halaman: Manajemen Anggota (`/members`)
- **Route Path**: `/members` (`src/app/(office)/members/page.tsx`)
- **Jejak Kebutuhan**: `US-02`, `US-03`, `AC-02.1`, `AC-03.1`, `BR-01`, `BR-02`, `BR-04`, `BR-05`, `BR-06`
- **Endpoint API**: `GET/POST/PATCH /api/v1/users`, `PATCH /api/v1/users/:id/reset-password`, `PATCH /api/v1/users/:id/status`
- **Komponen Penyusun (`src/components/office/member/`)**:
  1. `MemberContent.tsx` — Kontainer manajemen anggota.
  2. `MemberFilters.tsx` — Pencarian nama/username/no HP, filter role, filter aktif/nonaktif.
  3. `MemberTable.tsx` — `<ServerDataTable>` dengan tombol edit, reset kata sandi, dan aktif/nonaktifkan (untuk `ADMIN`, tombol aksi pada baris `OWNER`/`ADMIN` tidak ditampilkan dan dijaga ketat oleh backend `BR-01`/`BR-02`).
  4. `MemberFormModal.tsx` — Form tambah/ubah anggota (`name`, `username`, `phone`, `role`, `jobTitle`, `password` saat buat baru). Pilihan role hanya `SUPERVISOR` jika login sebagai `ADMIN`.
  5. `ResetPasswordModal.tsx` — Dialog reset kata sandi manual (`newPassword` min 6 karakter — `BR-04`).
  6. `ConfirmToggleStatusDialog.tsx` — Dialog konfirmasi nonaktifkan/aktifkan akun (`BR-05`: menegaskan riwayat laporan tetap aman dan tidak terhapus).
- **4 State (`<AsyncStateView>`)**: Lengkap (`<TableSkeleton />`, `<EmptyState>`, `<ErrorState>`, `Success` + toast `sonner`).

---

### 3.6 Halaman: Home Supervisor (`/field/home`)
- **Route Path**: `/field/home` (`src/app/(field)/field/home/page.tsx`)
- **Jejak Kebutuhan**: `US-23`, `US-28`, `AC-23.2`, `AC-28.1`, `BR-03`, `BR-20`, `BR-40`
- **Endpoint API**: `GET /api/v1/reports/my-areas-status`; `GET /api/v1/reports?page=1&pageSize=3&sortBy=submittedAt&sortOrder=desc`.
- **Komponen Penyusun (`src/components/field/home/`)**:
  1. `FieldHomeContent.tsx` — Menyusun greeting nama Supervisor dari sesi pengguna dan section Home dalam satu kolom mobile.
  2. `FieldHomeHero.tsx` — Hero navy dengan overlay, nama aplikasi, sapaan Supervisor, dan tombol Keluar. Gunakan foto arsitektur milik project bila tersedia; fallback gradient tanpa request ke URL gambar eksternal.
  3. `TodayTaskSummaryCard.tsx` — Ringkasan kewajiban dari `my-areas-status`: jumlah kewajiban tertunggak, tanggal berikut yang dapat dikerjakan, dan CTA `Lihat Laporan` ke `/field/reports`. Nilai berasal dari API.
  4. `RecentReportsSection.tsx` & `RecentReportCard.tsx` — Maksimal tiga laporan terkirim terbaru dengan project, area, tanggal, dan badge terlambat/direvisi; `Lihat Semua` membuka `/field/history`.
- **4 State (`<AsyncStateView>`)**: Loading memakai skeleton hero/card; Empty menjelaskan belum ada penugasan atau laporan tanpa data contoh; Error menyediakan retry per section; Success menampilkan ringkasan tugas dan laporan terbaru. Jika hanya salah satu endpoint gagal, section lain tetap tampil dengan error lokal.

### 3.7 Halaman: Daftar Laporan Supervisor (`/field/reports`)
- **Route Path**: `/field/reports` (`src/app/(field)/field/reports/page.tsx`)
- **Jejak Kebutuhan**: `US-07`, `US-10`, `AC-07.1`, `AC-07.2`, `AC-10.1`, `BR-03`, `BR-09`, `BR-11`, `BR-20`
- **Endpoint API**: `GET /api/v1/reports/my-areas-status`.
- **Komponen Penyusun (`src/components/field/report-list/`)**:
  1. `FieldReportObligationList.tsx` — Daftar kartu kewajiban dari API; urut tanggal terlama lebih dulu.
  2. `ReportObligationCard.tsx` — Satu kartu per tanggal wajib yang menampilkan project, area, tanggal, dan urutan tunggakan. Tombol `Buat Laporan` aktif hanya pada `nextRequiredDate` per area; tanggal sesudahnya menampilkan status terkunci. Setiap CTA membuka `/field/reports/new?areaId=...&date=...`.
  3. `ReportObligationStatus.tsx` — Menampilkan tanggal terkunci/tertunggak secara jelas; status kunci dihitung backend (`BR-20`), bukan kalender buatan FE.
- Daftar hanya menampilkan kewajiban yang perlu ditindaklanjuti; setelah submit sukses, segarkan status area dan cache kewajiban. Jangan menambahkan kartu hijau `Baru Terkirim`; laporan yang telah dikirim tetap tersedia di Riwayat.
- **4 State (`<AsyncStateView>`)**: Loading menampilkan skeleton kartu; Empty untuk tidak ada area atau seluruh kewajiban sudah terpenuhi; Error menampilkan `Periksa koneksi lalu coba lagi`; Success menampilkan kartu kewajiban terbaru. Bila tidak ada tunggakan, kewajiban hari ini dapat dibuat sesuai respons server.

### 3.8 Halaman: Form Laporan 3 Langkah (`/field/reports/new`)
- **Route Path**: `/field/reports/new` (`src/app/(field)/field/reports/new/page.tsx?areaId=...&date=...`)
- **Jejak Kebutuhan**: `US-08`, `US-09`, `US-10`, `US-16`, `AC-08.1`..`AC-08.7`, `AC-09.1`, `AC-10.1`, `AC-16.1`, `AC-16.2`, `BR-14`..`BR-23`, `BR-26`, `BR-27`
- **Endpoint API**: `POST /api/v1/field/reports/upload-sessions`, `POST /api/v1/field/uploads/sessions`, `GET` status sesi, `PUT` chunk biner 4 MiB, `POST` complete, lalu `POST /api/v1/field/reports/submit`. Tidak ada request simpan atau update draft.
- **Komponen Penyusun (`src/components/field/report/`)**:
  1. `DailyReportFormShell.tsx` — Menjaga nilai form dan status foto, serta memulihkannya melalui `sessionStorage` per tab dengan key area/tanggal. Tidak memakai `localStorage`, IndexedDB, atau endpoint draft. Reload pada tab yang sama memulihkan nilai, langkah, metadata foto, dan upload session; file lokal yang belum diunggah harus dipilih ulang melalui aksi `Pilih ulang` tanpa menghapus item. Saat form kotor atau ada foto, `beforeunload` memunculkan konfirmasi bawaan browser untuk reload/menutup tab. Setelah submit berhasil, isian sementara dihapus. Stepper selalu menunjukkan `1. Keterangan → 2. Foto → 3. Konfirmasi`.
  2. `ReportDetailsStep.tsx` — Memilih `WORK` / `NO_WORK`. `WORK` meminta progres, hambatan, rencana besok, cuaca, dan jumlah pekerja; lokasi opsional. `NO_WORK` meminta alasan wajib. Tombol Lanjutkan memvalidasi langkah aktif.
  3. `PhotoCaptionsStep.tsx` — Meminta 1–10 foto, caption per foto, dan bukti pada `NO_WORK`. Membaca EXIF bila tersedia, mengompres pada browser, membuat sesi resumable, mengirim chunk ke backend dengan progres, lalu menyelesaikan sesi Drive. `Ulangi Foto Ini` hanya mengulang item gagal; metadata foto dan `storedFileId` foto yang berhasil dapat dipulihkan selama sesi upload berlaku. File lokal yang belum berhasil diunggah tidak disimpan di browser storage.
  4. `ReportConfirmationStep.tsx` — Ringkasan tanggal/project/area, tipe laporan, semua keterangan, dan daftar foto/caption. Tombol `Kembali` mempertahankan state form; `Kirim Laporan` membuka satu dialog keputusan di tengah yang menampilkan proyek, area, tanggal, jenis, dan jumlah foto. Tidak ada drawer konfirmasi tambahan.
  5. `ReportStepNavigation.tsx` — Tombol Lanjut/Kembali berukuran minimum `48 × 48 px`, memperhitungkan safe area dan menyediakan indikator langkah yang dapat dibaca pembaca layar.
  6. `ReportSuccessMotion.tsx` — Client component memakai `motion`, `AnimatePresence`, dan `MotionConfig` dari `motion/react`. Rincian state dan urutan gerak diatur pada spesifikasi di bawah. Overlay memakai warna splash semi-transparan `rgba(22, 23, 25, 0.92)`; lingkaran sukses solid hijau `#16A34A` berisi centang putih SVG inline. Tidak ada confetti atau suara.
- **Skema Form & Validasi Zod (`react-hook-form` + `zodResolver`)**: gunakan `z.discriminatedUnion("reportType", [...])`. Untuk `WORK`, `photos.length` harus 1–10 dan semuanya `uploaded`, `progressText` minimal 3 karakter, `obstaclesText` wajib, `tomorrowPlanText` minimal 3 karakter, `weather` salah satu `CERAH|BERAWAN|HUJAN`, dan `workerCount >= 0`. Untuk `NO_WORK`, `noWorkReason` wajib minimal 3 karakter dan foto 1–10. Validasi browser membantu input; otoritas akhir tetap backend (`NFR-07`).
- **4 State**: Loading menampilkan pembuatan upload session dan progres tiap foto; Empty adalah form baru yang siap diisi tanpa foto terpilih; Error menampilkan error validasi/API dengan retry sambil menjaga state form aktif; Success hanya muncul sesudah respons `201` dan paraf/nomor laporan sudah dikembalikan backend. Status foto: `idle | compressing | signing | uploading | uploaded | failed`.

#### State machine dan choreography Motion

| State / waktu relatif setelah server sukses | Tampilan dan aksi |
| --- | --- |
| `idle` | Form dapat diedit; tombol `Kirim Laporan` aktif setelah validasi dan semua foto wajib berstatus `uploaded`. |
| `submitting` — selama menunggu respons | Tombol Kirim dinonaktifkan untuk mencegah kirim ganda; teks diganti spinner. Spinner berputar lewat transform; tombol tampak menyempit ringan dengan `scaleX(0.92)` (layout width tidak dianimasikan). Isian tetap berada di state halaman. |
| `success`, `0–0.3 dtk` | Hanya setelah server mengonfirmasi laporan tersimpan: tombol Kirim fade out dan overlay layar penuh fade in. |
| `success`, `0.2–0.6 dtk` | Lingkaran solid sukses membesar dengan spring ringan dan pantulan kecil. |
| `success`, `0.5–1.0 dtk` | Centang putih SVG inline digambar melalui animasi `pathLength: 0 → 1`. |
| `success`, `0.9–1.4 dtk` | Satu ring tipis memancar keluar, lalu memudar; animasi satu kali tanpa loop. |
| `success`, `1.0–1.6 dtk` | Judul “Laporan Terkirim” naik sekitar 8–12 px sambil fade in; keterangan waktu kirim menyusul dengan stagger sekitar 0,1 detik. |
| `success`, `1.5–1.8 dtk` | Tombol `Kembali ke Daftar Laporan` fade in. Setelah choreography selesai, fokus berpindah ke tombol ini. Tombol Kirim tetap nonaktif selama state `success`. |
| `error` | Tidak ada overlay sukses. Tombol Kirim kembali aktif untuk retry, melakukan shake horizontal kecil, lalu pesan error jelas dan aksi coba lagi ditampilkan. State form dan foto sukses tidak dihapus. |

- Durasi choreography sukses sekitar 1,8 detik; tiap elemen bergerak maksimal 0,6 detik. Tombol spinner dapat menunggu selama request karena durasinya mengikuti jaringan dan bukan bagian timer sukses. Performa akhir harus diperiksa pada HP fisik kelas menengah, bukan emulator saja.
- Gunakan shared transition variants: `easeOut` saat elemen masuk, kurva halus `easeInOut` saat keluar, dan spring lingkaran yang ringan. Animasikan hanya `transform`/`opacity`, dengan pengecualian `pathLength` pada centang SVG yang digambar; jangan animasikan width, height, blur, atau shadow berat.
- Tombol `Kembali ke Daftar Laporan` memiliki target sentuh minimal `48 × 48 px`; overlay juga kembali otomatis setelah 2,8 detik. Teks status memakai `role="status"` atau `aria-live="polite"`; fokus diarahkan ke tombol saat siap dipakai.
- Setelah submit terkonfirmasi, mulai invalidasi cache laporan, `my-areas-status`, dan seluruh daftar kewajiban termasuk cache query yang sedang tidak aktif. Saat tombol ditekan atau overlay ditutup otomatis, ganti route ke `/field/reports`; daftar meneruskan refetch hingga menampilkan kewajiban terbaru. Laporan yang baru dikirim dapat dibuka dari Riwayat.
- Dengan reduced motion, tampilkan checkmark serta teks langsung dengan fade sederhana dan lewati scale, spring, path drawing, pulse, serta shake. `MotionConfig reducedMotion="user"` menghormati preferensi perangkat. Feedback tidak memakai confetti, suara, atau haptic wajib.

### 3.9 Halaman: Detail Laporan & Riwayat Supervisor (`/field/reports/[reportId]`, `/field/history`)
- **Route Paths**: `/field/reports/[reportId]` (`src/app/(field)/field/reports/[reportId]/page.tsx`) dan `/field/history` (`src/app/(field)/field/history/page.tsx`).
- **Jejak Kebutuhan**: `US-13`, `US-16`, `US-29`, `AC-07.1`, `AC-16.1`, `AC-16.2`, `AC-29.1`, `BR-03`, `BR-13`, `BR-23`, `BR-24`, `BR-26`, `BR-27`.
- **Endpoint API**: `GET /api/v1/reports` dengan scope Supervisor dan `status=SUBMITTED`; `GET /api/v1/reports/:id`.
- **Komponen Penyusun (`src/components/field/history/` dan `src/components/field/report-detail/`)**:
  1. `FieldHistoryContent.tsx` — Riwayat seluruh laporan terkirim yang dibuat oleh akun Supervisor, termasuk dari penugasan yang sudah berakhir; terbaru lebih dahulu, paginasi dari API, tanpa filter/status draft. Backend mengunci `supervisorId` ke akun aktif.
  2. `FieldReportCard.tsx` — Kartu project/area/tanggal dengan label terlambat (`Diunggah terlambat`) dan direvisi bila API menyediakannya; menuju detail laporan.
  3. `FieldReportDetail.tsx` — Tampilan baca saja untuk keterangan, foto/caption, paraf, waktu submit, status terlambat, dan riwayat revisi Owner. Supervisor tidak dapat mengubah laporan setelah terkirim.
- **4 State**: Loading memakai skeleton daftar/detail; Empty pada Riwayat menyebut belum ada laporan terkirim dan pada detail terjadi bila resource tidak ditemukan sesuai respons API; Error menampilkan retry; Success menampilkan data server. Foto privat diminta lewat signed view URL.

### 3.10 Halaman: Pembayaran Freelance dan Agent (`/hr/freelance/payment`, `/hr/agent/payment`)
- **Jejak Kebutuhan**: `US-17`, `AC-17.1`, `BR-36`; **role**: Owner saja.
- Kedua route memakai halaman dan komponen yang sama, dengan jenis orang ditentukan route. Tampilkan daftar orang, status pembayaran, nominal, tanggal, jatuh tempo jika ada, dan riwayat catatan. Form orang berisi nama wajib dan nomor HP opsional; form catatan berisi status, nominal, tanggal, jatuh tempo opsional, dan bukti JPG/PNG opsional maks. 2 MB. Pembayaran tidak dikaitkan dengan project.
- **4 State**: Loading skeleton daftar; Empty dengan aksi tambah orang; Error dengan tombol coba lagi; Success menampilkan daftar/riwayat dan konfirmasi singkat setelah simpan.

### 3.11 Halaman: Drawing dan Dokumen Keluar Project
- **Route Paths**: `/projects/[projectId]/drawings` dan `/projects/[projectId]/document-out` (`US-18`, `US-19`, `AC-18.1`, `AC-19.1`, `BR-32`..`BR-34`).
- **Drawing**: Galeri dengan tab `In`/`Out` dan pratinjau gambar. Semua role internal yang berhak ke project dapat melihat; Owner dapat mengunggah atau mengarsipkan. File JPG/PNG/WebP dikompresi sebelum unggah, maks. 4 MB.
- **Document Out**: Daftar kategori `Quotation`, `BAST`, `Invoice`, menampilkan nama file asli dan tanggal unggah. Owner saja yang dapat melihat, mengunggah PDF/Word/Excel maks. 5 MB per file, atau menghapus permanen.
- **4 State**: Loading skeleton galeri/daftar; Empty menyebut kategori belum berisi file dan menampilkan aksi sesuai role; Error menyediakan coba lagi; Success menampilkan gambar/dokumen serta toast setelah unggah/arsip/hapus.

### 3.12 Halaman: Comms Project (`/projects/[projectId]/document-in/comms`)
- **Jejak Kebutuhan**: `US-20`, `AC-20.1`, `BR-35`; Owner saja.
- Tampilkan urutan catatan komunikasi dengan tanggal, arah Masuk/Keluar, subjek, catatan singkat, dan tautan lampiran opsional. Form menerima maksimal satu lampiran PDF/Word/Excel, maks. 5 MB. Sediakan filter tanggal sederhana dan form tambah/edit.
- **4 State**: Loading skeleton daftar; Empty dengan tombol `Tambah Catatan`; Error dengan aksi coba lagi; Success menampilkan catatan dan toast setelah simpan.

### 3.13 Halaman: PDF Bulanan dan Rentang Tanggal (Backlog `US-21`)
- **Route Paths**: `/projects/[projectId]/document-in/reports/daily` dan `/projects/[projectId]/document-in/reports/monthly` (`US-21`, `AC-21.1`, `AC-21.2`, `BR-37`, `BR-38`). Owner/Admin saja.
- **Daily range**: Pilih tanggal awal/akhir, maksimal 7 hari kalender; pratinjau jumlah area dan tanggal tanpa laporan sebelum unduh. PDF laporan lengkap dan label `Belum lapor` untuk tanggal kosong berlaku untuk export rentang tanggal (`BR-38`). Ini fitur terpisah dari export satu project/tanggal (`US-27`), yang diblokir backend sampai seluruh area wajib melapor dan tidak memiliki placeholder (`BR-30`).
- **Monthly**: Pilih satu bulan kalender. PDF menampilkan hanya hari wajib lapor, tepat waktu, terlambat, dan belum lapor per area. Jangan tampilkan persentase atau narasi tambahan.
- **4 State**: Loading saat data/periode disiapkan; Empty jika periode tidak memiliki data; Error untuk validasi periode atau gagal membuat PDF dengan aksi coba lagi; Success menampilkan ringkasan pilihan dan aksi unduh.

### 3.14 Halaman: Archive Project (`/archive`)
- **Jejak Kebutuhan**: `US-22`, `AC-22.1`, `BR-12`, `BR-39`. Owner/Admin dapat melihat; Owner dapat mengubah status.
- Kelompokkan project berdasarkan tahun tindakan: `completedAt` untuk Owner menandai selesai dan `archivedAt` untuk arsip manual. Admin hanya melihat. Owner dapat menandai selesai atau arsip manual dari detail project, dan memulihkan dari Archive dengan memilih `PERSIAPAN` atau `BERJALAN`. Project selesai/arsip tampil baca saja sampai dipulihkan.
- **4 State**: Loading skeleton list; Empty menjelaskan belum ada project arsip; Error dengan aksi coba lagi; Success menampilkan kelompok tahun, status, dan aksi sesuai role.

### 3.15 Project Switcher dan Konteks Project
- **Jejak Kebutuhan**: `US-23`, `AC-23.1`, `BR-40`.
- Project Switcher di sidebar Office membuka daftar project yang diizinkan role, lalu menuju `/projects/[projectId]`. Menu konteks project mengikuti role dan Supervisor hanya melihat project dengan area aktif; menu kelola tetap dibatasi sesuai matriks akses. Breadcrumb tidak ditampilkan.
- **4 State**: Loading daftar switcher; Empty jika tidak ada project yang dapat diakses; Error dengan aksi muat ulang; Success dengan pencarian/pilihan project.

---

## 4. Fitur UX Tambahan di Luar PRD (Keputusan Disetujui)

| # | Elemen / Fitur UX Usulan | Alasan | Keputusan User |
| :--- | :--- | :--- | :--- |
| 1 | **Dialog Ringkasan Pra-Export PDF** (`PdfExportPreviewDialog`) | Menampilkan ringkasan status dari backend; jika ada area belum lengkap, respons backend menunjukkan area tersebut dan PDF tidak dibuat. | **`Disetujui` — Diadopsi ke Spesifikasi UI** |
| 2 | **Chip Filter Cepat `"Tertunggak > 3 Hari"` di Dashboard** | Mempercepat Owner/Admin menemukan area kritis yang membutuhkan pembukaan kunci manual (`BR-22`). | **`Disetujui` — Diadopsi ke Spesifikasi UI** |


## 5. Addendum — Route Groups dan Shell Terpisah (25 November 2026)

> Addendum ini menggantikan pemakaian `ProjectRoleShell` dan path bersama yang tercantum di Bagian 2 serta spesifikasi halaman terkait. Design tokens, tampilan halaman, dan perilaku bisnis yang sudah disetujui tetap berlaku.

### 5.1 Route Groups Kanonis
| Route group / layout | Path publik | Role | Shell |
| :--- | :--- | :--- | :--- |
| `(auth)` | `/login` | Semua role internal | `AuthCardShell` |
| `(office)/office` | `/office/dashboard`, `/office/reports/**`, `/office/members`, `/office/projects/**`, `/office/archive`, `/office/hr/**` | `OWNER`, `ADMIN` | `OfficeAppShell` melalui `AuthBootstrap scope="office"` |
| `(field)/field` | `/field/home`, `/field/reports/**`, `/field/history`, `/field/projects/**` | `SUPERVISOR` | `FieldAppShell` melalui `AuthBootstrap scope="field"` dan BottomNav empat tab |

Dalam Next.js, `(office)` dan `(field)` adalah route groups dan tidak menjadi bagian URL. Folder anak `office/` dan `field/` adalah segmen yang membuat prefix publik eksplisit.

### 5.2 Route Project
| Tujuan | Route | Entry page | Komponen utama |
| :--- | :--- | :--- | :--- |
| Daftar Project Office | `/office/projects` | `src/app/(office)/office/projects/page.tsx` | `ProjectListContent` dan komponen Office Project |
| Detail dan pengelolaan Office | `/office/projects/[projectId]/**` | `src/app/(office)/office/projects/[projectId]/page.tsx` | `ProjectDetailContent`, Area/Assignment, dokumen dan Comms sesuai role |
| Daftar Project Supervisor | `/field/projects` | `src/app/(field)/field/projects/page.tsx` | `SupervisorProjectList` dengan hero dan empty state yang sudah direvisi |
| Detail, konteks, Drawing dan Comms Field | `/field/projects/[projectId]`, `/field/projects/[projectId]/drawings`, `/field/projects/[projectId]/comms/{in,out}` | `src/app/(field)/field/projects/[projectId]/**` | `SupervisorProjectDetail` dan komponen Drawing/Comms sesuai akses existing |

Komponen Supervisor yang saat ini tersimpan di `src/components/office/project/` dipindahkan secara struktur ke `src/components/field/project/` tanpa mengubah markup, CSS, warna, ukuran, aset, atau konten yang telah disetujui. Tipe data respons boleh berbagi definisi; route entry, hooks, dan query keys dibedakan per surface.

### 5.3 Navigasi, Proteksi, dan URL Lama
- Semua tautan sidebar Office menuju `/office/**`; tab Project pada FieldAppShell menuju `/field/projects`.
- `AuthBootstrap` mengarahkan role Field yang membuka route Office ke `/field/home`; role Office yang membuka route Field diarahkan ke `/office/dashboard`. Pemeriksaan autentikasi dan scope data tetap ditegakkan Backend.
- `/dashboard`, `/reports/**`, `/members`, `/archive`, dan `/hr/**` lama diarahkan ke path Office baru.
- Route Project lama `/projects/**` menggunakan redirect role-aware: Owner/Admin ke `/office/projects/**`; Supervisor ke `/field/projects/**`. Untuk anak route yang tidak tersedia pada Field, Supervisor kembali ke `/field/projects/:projectId`. Route Comms yang saat ini tersedia untuk role Field tetap dipertahankan.
- Tautan balik, redirect setelah login/logout, tab aktif, Project Switcher, filter `pathname`, dan cache/query keys diperbarui agar tidak merujuk ke namespace yang salah.

### 5.4 Site Manager dan Styling
`SITE_MANAGER` belum ditetapkan dalam PRD. Untuk sementara, perilaku current role mapping tetap mengikuti Field tanpa menambah akses; pemetaan permanennya menjadi open question. Perubahan route ini tidak mengubah design tokens, stylesheet global, atau styling komponen. Audit dan perbaikan styling dilakukan sebagai pekerjaan terpisah.

State loading/error/empty/success yang sudah didefinisikan tetap digunakan. Pemisahan route tidak menambah request baru atau mengubah bentuk query payload; data tetap mengikuti kontrak backend.

Traceability: `US-04`..`US-06`, `US-23`, `AC-04.1`, `AC-05.1`, `AC-06.1`, `AC-23.1`, `BR-03`, `BR-40`, `NFR-01`, `NFR-03`.

## 6. Addendum Paket A — Pengalaman Supervisor dan Site Manager (2026-12-01)

> Addendum ini menggantikan seluruh aturan UI lama tentang satu Field shell untuk semua role, kunci urutan laporan, status `Tertunggak`, dan keterangan sementara Site Manager pada Bagian 1–5. Perubahan ini hanya mengubah role non-HR; label dan perilaku HR tetap seperti sekarang.

### 6.1 Peta Route, Shell, dan Navigasi Role

| Route group | Path publik | Role | Shell dan navigasi |
|---|---|---|---|
| `(field-supervisor)` | `/field/**` | `SUPERVISOR` | `SupervisorAppShell`, mobile-first, lima tujuan: Beranda, Laporan Harian, Riwayat, Laporan Keuangan, Proyek |
| `(field-site-manager)` | `/site-manager/**` | `SITE_MANAGER` | `SiteManagerAppShell`, layout lapangan terpisah dan responsive; Beranda, Laporan, Riwayat, Proyek |
| `(office)` | `/office/**` | `OWNER`, `ADMIN` | `OfficeAppShell` existing; laporan harian, laporan Site Manager, laporan keuangan, project, HR |

Route groups hanya mengatur file. Role guard dan scope tetap ditegakkan BE. Jangan menggunakan `ProjectRoleShell` untuk Supervisor dan Site Manager. Component primitives generik (`Button`, `Dialog`, `AsyncStateView`, date/money formatters) boleh dipakai bersama, tetapi page composition, shell, navigation config, feature hooks, dan form per role tetap terpisah. Redirect role yang salah ke landing page role aktif. Owner/Admin tidak masuk shell Field.

### 6.2 Supervisor — Laporan Harian dan Revisi

| Path | Page/component utama | Endpoint | State & aksi |
|---|---|---|---|
| `/field/home` | `SupervisorHomePage`, `ActiveAssignmentCard`, `TodayReportStatus` | bootstrap + status area | Loading skeleton; empty bila belum ada area; error dengan retry; success menampilkan area/project aktif, tenggat WIB dan status hari ini |
| `/field/reports/new` | `SupervisorDailyReportPage`, `DailyReportForm`, `ReportPhotoSection` | draft, upload session, submit | Isi form existing tidak berubah. Submit langsung tercatat; tidak menunggu approval Site Manager. Tepat 17.00 WIB = tepat waktu; setelahnya = terlambat. Tidak ada pembukaan kunci/urutan tanggal. Double confirmation existing tetap dipertahankan |
| `/field/history` | `SupervisorReportHistoryPage`, `ReportHistoryList`, `ReportDetail` | list/detail | Tampilkan laporan sendiri, tepat waktu/terlambat; status/revision history; retry, empty, pagination sesuai pola yang ada |
| `/field/reports/[reportId]/revision` | `SupervisorRevisionEditor`, `RevisionRequestContext`, `RevisionDiffSummary` | revision request/detail, update | Hanya Supervisor mengedit isi laporan. Tampilkan alasan pengajuan dari Supervisor/Site Manager; confirmation ganda sebelum menyimpan; histori versi/audit terlihat |

Supervisor daily form tetap memakai schema existing; pembaruan FE terbatas pada penghapusan tampilan lock/tertunggak, status label menjadi `Terlambat`, pemuatan assignment satu-area dan CTA revisi sesuai izin.

### 6.3 Site Manager — Laporan Area Rutin dan Mendesak

| Path | Page/component utama | Endpoint | State & aksi |
|---|---|---|---|
| `/site-manager/home` | `SiteManagerHomePage`, `WeeklyReportQueue`, `ManagedAreaCard` | field bootstrap, routine status | Daftar hanya area Site Manager; tampilkan laporan Sabtu yang wajib dibuat per area, status draft/terkirim/terlambat; tanpa filter/search |
| `/site-manager/reports` | `SiteManagerReportPage`, `RoutineReportAreaList`, `UrgentReportCTA` | daftar kewajiban rutin + create urgent | Jika laporan rutin tersedia, tampilkan kartu satu-per-area langsung; tombol laporan mendesak selalu tersedia. Loading, empty, error/retry, success |
| `/site-manager/reports/new` | `SiteManagerReportForm`, `FlexibleTextEditor`, `BulletPointEditor`, `ReportPhotoSection` | upload sessions + create routine/urgent | Per area; laporan rutin satu kali per area untuk Sabtu bisnis, cutoff 18.00 WIB. Teks panjang bebas dan dapat berupa paragraf atau poin; setiap foto memiliki caption. Periode isi dipilih Site Manager. Tidak ada approval Owner; Owner dapat langsung membaca |
| `/site-manager/history` | `SiteManagerReportHistory`, `SiteManagerReportDetail` | list/detail | Riwayat laporan Site Manager dalam area kelolaan; tidak menyediakan pengeditan atas laporan yang terkirim kecuali mekanisme revisi yang nanti disepakati |

Komponen `SiteManagerReportForm` dipecah: `ReportKindSelector`, `AreaSelector`, `ReportRichTextField`, `ReportBulletListField`, `ReportPhotoCaptionList`, `ReportSubmitBar`. Editor menyimpan struktur teks/poin terurut dan caption foto; jangan mengandalkan HTML mentah. Simpan draf lokal seperlunya, tampilkan peringatan navigasi saat ada perubahan belum tersimpan. Foto memakai antrean upload yang ada dengan akses private.

### 6.4 Supervisor — Laporan Keuangan

| Path | Page/component utama | Endpoint | State & aksi |
|---|---|---|---|
| `/field/finance` | `SupervisorFinancePage`, `ExpenseWeekPicker`, `ExpenseCategoryDonut`, `ExpenseBreakdown`, `ExpenseHistoryList` | list + weekly summary | Minggu Senin–Minggu berdasarkan tanggal pengeluaran; chart gabungan dan bagian per kategori. Loading skeleton, empty state dengan CTA tambah, error/retry, success |
| `/field/finance/new` | `ExpenseEntryPage`, `ExpenseForm`, `ExpenseProofUpload` | upload session + create expense | Required: kategori, keterangan, tanggal, nominal, foto bukti; project/area aktif read-only dari bootstrap. Tidak ada form rekap mingguan, status transfer atau saldo. FE menolak nilai nominal tidak positif dan field kosong; server tetap validasi |
| `/field/finance/[expenseId]` | `ExpenseDetail`, `ExpenseRevisionStatus` | detail + revision request status | Supervisor hanya membaca transaksi miliknya. Edit hanya setelah Site Manager membuat request revisi; Supervisor melakukan perubahan dan menyimpan versi |

Kategori UI: Makan, Transportasi/Bensin, Penginapan, Material/Perlengkapan, Lainnya. Donut dan legenda memakai warna yang tetap, persentase dibulatkan untuk display; total nominal dan total transaksi tetap jadi sumber pembanding. Gunakan agregat backend, jangan mengunduh seluruh histori untuk menghitung chart di browser. Supervisor tidak melihat tombol export dan tidak dapat mengakses route export.

### 6.5 Office — Baca, Scope, dan Ekspor

- `/office/reports` menambahkan tab/jenis `Laporan Site Manager` dengan daftar, detail, filter yang relevan pada Office, badge terlambat, dan bukti foto/caption. Owner/Admin dapat melihat langsung tanpa menunggu persetujuan.
- `/office/finance` menyediakan filter project, area, supervisor, minggu/tanggal; ringkasan kategori dan detail pengeluaran read-only. Owner dapat lintas project; Admin/Site Manager hanya pada scope yang ditentukan backend. Tombol `Export Excel` mengirim filter yang sama ke backend.
- Detail transaksi mengizinkan Site Manager mengajukan revisi; form edit tetap hanya di Supervisor. Office tidak memiliki aksi edit atau hapus transaksi.
- Export menghasilkan `.xlsx`; jangan tawarkan PDF.

### 6.6 Konsistensi dan Kinerja UI

- Setiap page data server memiliki empat state loading/empty/error/success. Mutasi menonaktifkan submit selama request berjalan, mencegah double-submit, menjaga form input saat error, dan menggunakan toast berbahasa Indonesia.
- Data tabel/list memakai pagination server; gunakan filter hanya pada Office. Query keys dipisahkan per role dan domain untuk mencegah cache lintas akun; bersihkan cache saat logout/pergantian akun.
- Fetch hanya query yang diperlukan page aktif. Finance chart dan rincian minggu mengambil satu weekly summary/list dari API; jangan lakukan satu request per kategori. Gambar list memakai thumbnail dan detail memakai akses konten private saat dibuka.
- Semua waktu cutoff ditampilkan sebagai WIB. Semua nominal memakai IDR dengan angka tabular. Form mobile mempertahankan target sentuh 48px dan navigasi aman area.

Traceability: `US-32`..`US-37`, `AC-32.1`..`AC-37.2`, `AC-53.1`, `AC-56.1`, `BR-42`..`BR-56`, `NFR-01`, `NFR-03`, `NFR-04`, `NFR-08`.
